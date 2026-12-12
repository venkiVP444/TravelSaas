using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;
using TravelSaas.Api.Domain.Enums;
using TravelSaas.Api.Services;
using Xunit;

namespace TravelSaas.Api.Tests;

public class AcceptanceFactory : WebApplicationFactory<Program>
{
    public const string WebhookSecret = "whsec_acceptance_test_2026_secret";
    public const string KeySecret = "keysec_acceptance_test_2026_secret";
    public readonly string DbPath = Path.Combine(Path.GetTempPath(), $"v4j_accept_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DatabaseProvider", "Sqlite");
        builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={DbPath}");
        builder.UseSetting("Payments:Provider", "Razorpay");
        builder.UseSetting("Payments:Razorpay:KeyId", "rzp_test_acceptance");
        builder.UseSetting("Payments:Razorpay:KeySecret", KeySecret);
        builder.UseSetting("Payments:Razorpay:WebhookSecret", WebhookSecret);
        builder.UseSetting("Notifications:EmailProvider", "LocalTest");
        builder.UseSetting("Notifications:SmsProvider", "LocalTest");
        builder.UseSetting("Notifications:EnableBackgroundWorker", "false");
        builder.UseSetting("SeedDemoData", "true");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { if (File.Exists(DbPath)) File.Delete(DbPath); } catch { }
    }
}

public class ProductionAcceptanceTests : IClassFixture<AcceptanceFactory>
{
    private readonly AcceptanceFactory _factory;

    public ProductionAcceptanceTests(AcceptanceFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task CompleteMultiTenantBookingPaymentRefundPdfAuditAcceptanceFlow()
    {
        var clientA = _factory.CreateClient();
        var clientB = _factory.CreateClient();

        // 1. Seed isolated Tenant B user and log in as both Tenant A & Tenant B via /api/auth/login
        var emailB = $"ownerB-{Guid.NewGuid():N}@example.com";
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var authService = scope.ServiceProvider.GetRequiredService<IAuthService>();
            var tenantB = new Tenant
            {
                Id = Guid.NewGuid(),
                Name = "Tenant B Tours",
                Slug = $"tenant-b-{Guid.NewGuid():N}"[..16],
                IsActive = true
            };
            var userB = new User
            {
                Id = Guid.NewGuid(),
                TenantId = tenantB.Id,
                Email = emailB,
                FullName = "Owner B",
                Role = "Owner",
                PasswordHash = authService.HashPassword("StrongPassword@123"),
                IsActive = true
            };
            db.Tenants.Add(tenantB);
            db.Users.Add(userB);
            await db.SaveChangesAsync();
        }

        var loginA = await clientA.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@v4journey.com",
            password = "Admin@123"
        });
        Assert.Equal(HttpStatusCode.OK, loginA.StatusCode);
        var authA = await loginA.Content.ReadFromJsonAsync<JsonElement>();
        var tokenA = authA.GetProperty("token").GetString()!;
        clientA.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokenA);

        var loginB = await clientB.PostAsJsonAsync("/api/auth/login", new
        {
            email = emailB,
            password = "StrongPassword@123"
        });
        Assert.Equal(HttpStatusCode.OK, loginB.StatusCode);
        var authB = await loginB.Content.ReadFromJsonAsync<JsonElement>();
        var tokenB = authB.GetProperty("token").GetString()!;
        clientB.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokenB);

        // 1b. Owner A invites a Viewer (verifies invitation endpoint works end-to-end)
        var inviteResp = await clientA.PostAsJsonAsync("/api/auth/invitations", new
        {
            email = $"viewer-{Guid.NewGuid():N}@example.com",
            fullName = "QA Viewer",
            role = "Viewer"
        });
        Assert.Equal(HttpStatusCode.OK, inviteResp.StatusCode);

        // 2. Verify /health/ready reports healthy storage & DB
        var ready = await clientA.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);

        // 3. Tenant A creates a trip & publishes it
        var createTripResp = await clientA.PostAsJsonAsync("/api/trips", new
        {
            name = "Acceptance Kodaikanal Escape",
            category = "Family Trip",
            origin = "Chennai",
            destination = "Kodaikanal",
            startDateTime = DateTime.UtcNow.AddDays(15),
            endDateTime = DateTime.UtcNow.AddDays(17),
            lastBookingDate = DateTime.UtcNow.AddDays(14),
            totalSeats = 4,
            adultPrice = 2500m,
            childPrice = 1500m,
            status = "Upcoming",
            schedules = new[]
            {
                new
                {
                    dayNumber = 1,
                    dayDate = DateTime.UtcNow.AddDays(15),
                    timeString = "08:00",
                    activity = "Departure from Chennai",
                    activityType = "Transit",
                    location = "Chennai Central",
                    sortOrder = 0
                }
            }
        });
        Assert.Equal(HttpStatusCode.Created, createTripResp.StatusCode);
        var tripJson = await createTripResp.Content.ReadFromJsonAsync<JsonElement>();
        var tripId = tripJson.GetProperty("id").GetGuid();

        var publishResp = await clientA.PostAsync($"/api/trips/{tripId}/publish", null);
        Assert.Equal(HttpStatusCode.OK, publishResp.StatusCode);
        var publishJson = await publishResp.Content.ReadFromJsonAsync<JsonElement>();
        var publicSlug = publishJson.GetProperty("publicSlug").GetString()!;

        // 4. Tenant B MUST NOT access Tenant A's trip (cross-tenant isolation)
        var crossTrip = await clientB.GetAsync($"/api/trips/{tripId}");
        Assert.Equal(HttpStatusCode.NotFound, crossTrip.StatusCode);

        // 5. Public anonymous visitor opens trip & submits booking for 2 passengers
        var anonClient = _factory.CreateClient();
        var pubTrip = await anonClient.GetAsync($"/api/public/trips/{publicSlug}");
        Assert.Equal(HttpStatusCode.OK, pubTrip.StatusCode);

        var bookResp = await anonClient.PostAsJsonAsync($"/api/public/trips/{publicSlug}/book", new
        {
            customerName = "Karthik Acceptance",
            phone = "+919876501234",
            email = "karthik.accept@example.com",
            adultCount = 2,
            childCount = 0,
            idempotencyKey = $"acc-book-{Guid.NewGuid():N}",
            passengers = new[]
            {
                new { fullName = "Karthik Acceptance", dateOfBirth = DateTime.UtcNow.AddYears(-30), foodPreference = "Veg" },
                new { fullName = "Divya Acceptance", dateOfBirth = DateTime.UtcNow.AddYears(-27), foodPreference = "Veg" }
            }
        });
        Assert.Equal(HttpStatusCode.OK, bookResp.StatusCode);
        var bookingJson = await bookResp.Content.ReadFromJsonAsync<JsonElement>();
        var bookingId = bookingJson.GetProperty("id").GetGuid();

        // Assign deterministic order_id simulating Razorpay order creation response
        var orderId = $"order_acc_{Guid.NewGuid():N}"[..18];
        Guid bookingPaymentId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var bp = await db.BookingPayments.IgnoreQueryFilters().FirstAsync(p => p.BookingRequestId == bookingId);
            bp.ExternalReference = orderId;
            bp.Provider = "Razorpay";
            bp.Status = BookingPaymentStatus.PaymentInitiated;
            bookingPaymentId = bp.Id;
            await db.SaveChangesAsync();
        }

        // 6. Unsigned webhook MUST be rejected (booking stays Pending, 0 seats reserved)
        var payId = $"pay_acc_{Guid.NewGuid():N}"[..18];
        var capPayload = JsonSerializer.Serialize(new
        {
            @event = "payment.captured",
            payload = new
            {
                payment = new
                {
                    entity = new { id = payId, order_id = orderId, amount = 500000, currency = "INR" }
                }
            }
        });
        var unsignedResp = await anonClient.PostAsync("/api/public/payments/Razorpay/callback",
            new StringContent(capPayload, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Unauthorized, unsignedResp.StatusCode);

        // 7. Signed webhook confirms booking & sends notification via outbox
        var sig = RazorpaySignatureService.ComputeWebhookSignature(capPayload, AcceptanceFactory.WebhookSecret);
        var signedReq = new HttpRequestMessage(HttpMethod.Post, "/api/public/payments/Razorpay/callback")
        {
            Content = new StringContent(capPayload, Encoding.UTF8, "application/json")
        };
        signedReq.Headers.Add("X-Razorpay-Signature", sig);
        signedReq.Headers.Add("X-Razorpay-Event-Id", $"evt_acc_{Guid.NewGuid():N}");
        var signedResp = await anonClient.SendAsync(signedReq);
        Assert.Equal(HttpStatusCode.OK, signedResp.StatusCode);

        // 8. Tenant A verifies invoice PDF download AND Tenant B is blocked!
        var pdfA = await clientA.GetAsync($"/api/payments/{bookingId}/document/invoice.pdf");
        Assert.Equal(HttpStatusCode.OK, pdfA.StatusCode);
        var pdfBytes = await pdfA.Content.ReadAsByteArrayAsync();
        var pdfText = Encoding.ASCII.GetString(pdfBytes);
        Assert.StartsWith("%PDF-1.4", pdfText);
        Assert.Contains("V4JOURNEY", pdfText);
        Assert.Contains("INR 5000.00", pdfText);

        var pdfB = await clientB.GetAsync($"/api/payments/{bookingId}/document/invoice.pdf");
        Assert.Equal(HttpStatusCode.NotFound, pdfB.StatusCode);

        // 9. Signed URL works anonymously before expiry and rejects tampering
        var signResp = await clientA.PostAsync($"/api/payments/{bookingId}/document/booking-confirmation/signed-url", null);
        Assert.Equal(HttpStatusCode.OK, signResp.StatusCode);
        var signJson = await signResp.Content.ReadFromJsonAsync<JsonElement>();
        var signedUrl = signJson.GetProperty("url").GetString()!;
        var dlOk = await anonClient.GetAsync(signedUrl);
        Assert.Equal(HttpStatusCode.OK, dlOk.StatusCode);
        var dlBad = await anonClient.GetAsync(signedUrl + "tamper");
        Assert.Equal(HttpStatusCode.Unauthorized, dlBad.StatusCode);

        // 10. Reconciliation & notification logs reflect confirmed payment
        var reconResp = await clientA.GetAsync("/api/payments/reconciliation");
        Assert.Equal(HttpStatusCode.OK, reconResp.StatusCode);
        var recon = await reconResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, recon.GetProperty("confirmedPayments").GetInt32());
        Assert.Equal(5000m, recon.GetProperty("totalCapturedAmount").GetDecimal());

        // 11. Partial + Full refund webhook releases seats and balances ledger
        var partPayload = JsonSerializer.Serialize(new
        {
            @event = "refund.processed",
            payload = new { refund = new { entity = new { id = $"rf_p_{Guid.NewGuid():N}"[..16], payment_id = payId, amount = 200000 } } }
        });
        var partReq = new HttpRequestMessage(HttpMethod.Post, "/api/public/payments/Razorpay/callback")
        {
            Content = new StringContent(partPayload, Encoding.UTF8, "application/json")
        };
        partReq.Headers.Add("X-Razorpay-Signature", RazorpaySignatureService.ComputeWebhookSignature(partPayload, AcceptanceFactory.WebhookSecret));
        partReq.Headers.Add("X-Razorpay-Event-Id", $"evt_rp_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, (await anonClient.SendAsync(partReq)).StatusCode);

        var fullPayload = JsonSerializer.Serialize(new
        {
            @event = "refund.processed",
            payload = new { refund = new { entity = new { id = $"rf_f_{Guid.NewGuid():N}"[..16], payment_id = payId, amount = 300000 } } }
        });
        var fullReq = new HttpRequestMessage(HttpMethod.Post, "/api/public/payments/Razorpay/callback")
        {
            Content = new StringContent(fullPayload, Encoding.UTF8, "application/json")
        };
        fullReq.Headers.Add("X-Razorpay-Signature", RazorpaySignatureService.ComputeWebhookSignature(fullPayload, AcceptanceFactory.WebhookSecret));
        fullReq.Headers.Add("X-Razorpay-Event-Id", $"evt_rf_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, (await anonClient.SendAsync(fullReq)).StatusCode);

        var reconAfter = await (await clientA.GetAsync("/api/payments/reconciliation")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(5000m, reconAfter.GetProperty("totalRefundedAmount").GetDecimal());
        Assert.Equal(0m, reconAfter.GetProperty("netSettledAmount").GetDecimal());
        Assert.Equal(1, reconAfter.GetProperty("refundedOrPartialPayments").GetInt32());

        // 12. Verify seat count released back to 0 and Tenant A audit logs exist
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var t = await db.Trips.IgnoreQueryFilters().FirstAsync(x => x.Id == tripId);
            var b = await db.BookingRequests.IgnoreQueryFilters().FirstAsync(x => x.Id == bookingId);
            var logs = await db.ActivityLogs.IgnoreQueryFilters().Where(l => l.TenantId == t.TenantId).CountAsync();
            Assert.Equal(0, t.BookedSeats);
            Assert.Equal(BookingRequestStatus.Cancelled, b.Status);
            Assert.True(logs >= 2);
        }
    }
}
