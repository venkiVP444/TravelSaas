using System.Net;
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

public class PaymentSandboxFactory : WebApplicationFactory<Program>
{
    public const string TestWebhookSecret = "whsec_test_v4journey_2026_secret";
    public const string TestKeyId = "rzp_test_v4journey";
    public const string TestKeySecret = "keysec_test_v4journey_2026_secret";
    public readonly string DbPath = Path.Combine(Path.GetTempPath(), $"v4j_paytest_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DatabaseProvider", "Sqlite");
        builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={DbPath}");
        builder.UseSetting("Payments:Provider", "Razorpay");
        builder.UseSetting("Payments:Razorpay:KeyId", TestKeyId);
        builder.UseSetting("Payments:Razorpay:KeySecret", TestKeySecret);
        builder.UseSetting("Payments:Razorpay:WebhookSecret", TestWebhookSecret);
        builder.UseSetting("Notifications:EmailProvider", "LocalTest");
        builder.UseSetting("Notifications:SmsProvider", "LocalTest");
        builder.UseSetting("SeedDemoData", "true");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try
        {
            if (File.Exists(DbPath)) File.Delete(DbPath);
        }
        catch { }
    }
}

public class PaymentWebhookRefundPdfTests : IClassFixture<PaymentSandboxFactory>
{
    private readonly PaymentSandboxFactory _factory;

    public PaymentWebhookRefundPdfTests(PaymentSandboxFactory factory)
    {
        _factory = factory;
    }

    private async Task<(Guid TenantId, Guid TripId, string TripSlug, Guid BookingId, Guid BookingPaymentId, string OrderId)> SeedPendingBookingAsync(
        decimal adultPrice = 2000m,
        int totalSeats = 10,
        int paxCount = 2)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var tenant = await db.Tenants.FirstAsync();

        var tripId = Guid.NewGuid();
        var slug = $"pay-test-{Guid.NewGuid():N}"[..20];
        var trip = new Trip
        {
            Id = tripId,
            TenantId = tenant.Id,
            TripCode = $"#PT{Random.Shared.Next(1000, 9999)}",
            Name = "Munnar Payment QA Trip",
            Category = "Family Trip",
            Origin = "Chennai",
            Destination = "Munnar",
            StartDateTime = DateTime.UtcNow.AddDays(10),
            EndDateTime = DateTime.UtcNow.AddDays(12),
            LastBookingDate = DateTime.UtcNow.AddDays(9),
            TotalSeats = totalSeats,
            BookedSeats = 0,
            AdultPrice = adultPrice,
            ChildPrice = adultPrice / 2m,
            Status = TripStatus.Upcoming,
            IsPublished = true,
            PublicSlug = slug
        };

        var bookingId = Guid.NewGuid();
        var total = adultPrice * paxCount;
        var booking = new BookingRequest
        {
            Id = bookingId,
            TenantId = tenant.Id,
            TripId = tripId,
            CustomerName = "Priya QA",
            Phone = "+919876543210",
            Email = "priya.qa@example.com",
            AdultCount = paxCount,
            ChildCount = 0,
            Status = BookingRequestStatus.Pending,
            PaymentStatus = BookingPaymentStatus.PaymentInitiated,
            PaymentProvider = "Razorpay",
            PaymentIdempotencyKey = Guid.NewGuid().ToString("N"),
            TotalAmount = total,
            PaidAmount = 0
        };
        for (int i = 0; i < paxCount; i++)
        {
            booking.Passengers.Add(new BookingRequestPassenger
            {
                TenantId = tenant.Id,
                BookingRequestId = bookingId,
                FullName = i == 0 ? "Priya QA" : $"Family Member {i}",
                DateOfBirth = DateTime.UtcNow.AddYears(-26 - i),
                FoodPreference = "Veg",
                PricingTier = "Adult"
            });
        }

        var orderId = $"order_{Guid.NewGuid():N}"[..18];
        var bookingPayment = new BookingPayment
        {
            Id = Guid.NewGuid(),
            TenantId = tenant.Id,
            BookingRequestId = bookingId,
            TripId = tripId,
            Provider = "Razorpay",
            Status = BookingPaymentStatus.PaymentInitiated,
            Amount = total,
            Currency = "INR",
            IdempotencyKey = booking.PaymentIdempotencyKey!,
            ExternalReference = orderId
        };

        booking.PaymentReference = orderId;

        db.Trips.Add(trip);
        db.BookingRequests.Add(booking);
        db.BookingPayments.Add(bookingPayment);
        await db.SaveChangesAsync();

        return (tenant.Id, tripId, slug, bookingId, bookingPayment.Id, orderId);
    }

    private async Task<HttpResponseMessage> PostSignedWebhookAsync(HttpClient client, string rawJson, string? eventId = null, string? overrideSignature = null)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/public/payments/Razorpay/callback")
        {
            Content = new StringContent(rawJson, Encoding.UTF8, "application/json")
        };
        var sig = overrideSignature ?? RazorpaySignatureService.ComputeWebhookSignature(rawJson, PaymentSandboxFactory.TestWebhookSecret);
        req.Headers.Add("X-Razorpay-Signature", sig);
        if (!string.IsNullOrWhiteSpace(eventId))
        {
            req.Headers.Add("X-Razorpay-Event-Id", eventId);
        }
        return await client.SendAsync(req);
    }

    [Fact]
    public void RazorpaySignatureHelpersValidateAndRejectTampering()
    {
        var raw = "{\"event\":\"payment.captured\"}";
        var validWh = RazorpaySignatureService.ComputeWebhookSignature(raw, PaymentSandboxFactory.TestWebhookSecret);
        Assert.True(RazorpaySignatureService.VerifyWebhookSignature(raw, validWh, PaymentSandboxFactory.TestWebhookSecret));
        Assert.False(RazorpaySignatureService.VerifyWebhookSignature(raw + " ", validWh, PaymentSandboxFactory.TestWebhookSecret));
        Assert.False(RazorpaySignatureService.VerifyWebhookSignature(raw, "bad_sig", PaymentSandboxFactory.TestWebhookSecret));

        var validCheckout = RazorpaySignatureService.ComputeCheckoutSignature("order_123", "pay_456", PaymentSandboxFactory.TestKeySecret);
        Assert.True(RazorpaySignatureService.VerifyCheckoutSignature("order_123", "pay_456", validCheckout, PaymentSandboxFactory.TestKeySecret));
        Assert.False(RazorpaySignatureService.VerifyCheckoutSignature("order_123", "pay_999", validCheckout, PaymentSandboxFactory.TestKeySecret));
    }

    [Fact]
    public async Task WebhookRejectsMissingAndInvalidSignatures()
    {
        var client = _factory.CreateClient();
        var body = JsonSerializer.Serialize(new { @event = "payment.captured" });

        var missingResp = await client.PostAsync("/api/public/payments/Razorpay/callback",
            new StringContent(body, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Unauthorized, missingResp.StatusCode);

        var invalidResp = await PostSignedWebhookAsync(client, body, overrideSignature: "deadbeef");
        Assert.Equal(HttpStatusCode.Unauthorized, invalidResp.StatusCode);
    }

    [Fact]
    public async Task FullPaymentWebhookDuplicateProtectionPartialAndFullRefundLifecycle()
    {
        var seeded = await SeedPendingBookingAsync(adultPrice: 1500m, totalSeats: 10, paxCount: 2);
        var client = _factory.CreateClient();
        var paymentId = $"pay_{Guid.NewGuid():N}"[..18];

        var capturedPayload = JsonSerializer.Serialize(new
        {
            @event = "payment.captured",
            payload = new
            {
                payment = new
                {
                    entity = new
                    {
                        id = paymentId,
                        order_id = seeded.OrderId,
                        amount = 300000, // INR 3000.00 in paise
                        currency = "INR"
                    }
                }
            }
        });

        var capEventId = $"evt_cap_{Guid.NewGuid():N}";
        var capResp1 = await PostSignedWebhookAsync(client, capturedPayload, eventId: capEventId);
        Assert.Equal(HttpStatusCode.OK, capResp1.StatusCode);

        // Duplicate webhook event with same Event-Id
        var capResp2 = await PostSignedWebhookAsync(client, capturedPayload, eventId: capEventId);
        Assert.Equal(HttpStatusCode.OK, capResp2.StatusCode);
        var dupText = await capResp2.Content.ReadAsStringAsync();
        Assert.Contains("duplicate", dupText, StringComparison.OrdinalIgnoreCase);

        // Verify confirmed booking, seats reserved, ledger entry, and notifications sent
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var trip = await db.Trips.IgnoreQueryFilters().FirstAsync(t => t.Id == seeded.TripId);
            var booking = await db.BookingRequests.IgnoreQueryFilters().FirstAsync(b => b.Id == seeded.BookingId);
            var bp = await db.BookingPayments.IgnoreQueryFilters().FirstAsync(p => p.Id == seeded.BookingPaymentId);
            var members = await db.TripMembers.IgnoreQueryFilters().Where(m => m.BookingRequestId == seeded.BookingId).ToListAsync();
            var ledgers = await db.Payments.IgnoreQueryFilters().Where(p => p.TripId == seeded.TripId && p.PaymentType == "TravellerPayment").ToListAsync();
            var notifications = await db.NotificationOutbox.IgnoreQueryFilters().Where(n => n.IdempotencyKey.Contains(seeded.BookingId.ToString("N"))).ToListAsync();

            Assert.Equal(BookingRequestStatus.Confirmed, booking.Status);
            Assert.Equal(BookingPaymentStatus.Confirmed, bp.Status);
            Assert.Equal(3000m, booking.PaidAmount);
            Assert.Equal(2, trip.BookedSeats);
            Assert.Equal(2, members.Count);
            Assert.Single(ledgers); // No duplicate ledger from duplicate webhook!
            Assert.True(notifications.Count >= 1);
            Assert.All(notifications, n => Assert.Equal("Sent", n.Status));
        }

        // Duplicate payment callback with DIFFERENT Event-Id still stays idempotent
        var capResp3 = await PostSignedWebhookAsync(client, capturedPayload, eventId: $"evt_cap2_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, capResp3.StatusCode);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var trip = await db.Trips.IgnoreQueryFilters().FirstAsync(t => t.Id == seeded.TripId);
            var ledgers = await db.Payments.IgnoreQueryFilters().Where(p => p.TripId == seeded.TripId && p.PaymentType == "TravellerPayment").ToListAsync();
            Assert.Equal(2, trip.BookedSeats);
            Assert.Single(ledgers);
        }

        // Partial refund: INR 1000.00
        var partialRefundId = $"rfnd_p_{Guid.NewGuid():N}"[..16];
        var partialPayload = JsonSerializer.Serialize(new
        {
            @event = "refund.processed",
            payload = new
            {
                refund = new
                {
                    entity = new
                    {
                        id = partialRefundId,
                        payment_id = paymentId,
                        amount = 100000
                    }
                }
            }
        });
        var pr1 = await PostSignedWebhookAsync(client, partialPayload, eventId: $"evt_pr1_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, pr1.StatusCode);
        // Duplicate partial refund callback (different event id, same refund id)
        var pr2 = await PostSignedWebhookAsync(client, partialPayload, eventId: $"evt_pr2_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, pr2.StatusCode);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var bp = await db.BookingPayments.IgnoreQueryFilters().FirstAsync(p => p.Id == seeded.BookingPaymentId);
            var booking = await db.BookingRequests.IgnoreQueryFilters().FirstAsync(b => b.Id == seeded.BookingId);
            var refundLedgers = await db.Payments.IgnoreQueryFilters().Where(p => p.TripId == seeded.TripId && p.PaymentType == "Refund").ToListAsync();

            Assert.Equal(BookingPaymentStatus.PartiallyRefunded, bp.Status);
            Assert.Equal(1000m, bp.RefundedAmount);
            Assert.Equal(2000m, booking.PaidAmount);
            Assert.Single(refundLedgers); // Duplicate refund did NOT double-subtract!
        }

        // Remaining refund: INR 2000.00 -> Full refund, seats released, booking cancelled
        var fullRefundId = $"rfnd_f_{Guid.NewGuid():N}"[..16];
        var fullPayload = JsonSerializer.Serialize(new
        {
            @event = "refund.processed",
            payload = new
            {
                refund = new
                {
                    entity = new
                    {
                        id = fullRefundId,
                        payment_id = paymentId,
                        amount = 200000
                    }
                }
            }
        });
        var fr = await PostSignedWebhookAsync(client, fullPayload, eventId: $"evt_fr_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, fr.StatusCode);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var trip = await db.Trips.IgnoreQueryFilters().FirstAsync(t => t.Id == seeded.TripId);
            var bp = await db.BookingPayments.IgnoreQueryFilters().FirstAsync(p => p.Id == seeded.BookingPaymentId);
            var booking = await db.BookingRequests.IgnoreQueryFilters().FirstAsync(b => b.Id == seeded.BookingId);
            var members = await db.TripMembers.IgnoreQueryFilters().Where(m => m.BookingRequestId == seeded.BookingId).ToListAsync();

            Assert.Equal(BookingPaymentStatus.Refunded, bp.Status);
            Assert.Equal(3000m, bp.RefundedAmount);
            Assert.Equal(BookingRequestStatus.Cancelled, booking.Status);
            Assert.Equal(0m, booking.PaidAmount);
            Assert.Equal(0, trip.BookedSeats);
            Assert.All(members, m => Assert.Equal(PaymentStatus.Refunded, m.PaymentStatus));
        }
    }

    [Fact]
    public async Task FailedPaymentDoesNotConfirmBookingOrReserveSeats()
    {
        var seeded = await SeedPendingBookingAsync(adultPrice: 1200m, totalSeats: 5, paxCount: 1);
        var client = _factory.CreateClient();
        var failedPayload = JsonSerializer.Serialize(new
        {
            @event = "payment.failed",
            payload = new
            {
                payment = new
                {
                    entity = new
                    {
                        id = $"pay_fail_{Guid.NewGuid():N}"[..16],
                        order_id = seeded.OrderId
                    }
                }
            }
        });

        var resp = await PostSignedWebhookAsync(client, failedPayload, eventId: $"evt_fail_{Guid.NewGuid():N}");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var trip = await db.Trips.IgnoreQueryFilters().FirstAsync(t => t.Id == seeded.TripId);
        var booking = await db.BookingRequests.IgnoreQueryFilters().FirstAsync(b => b.Id == seeded.BookingId);
        Assert.Equal(BookingRequestStatus.Pending, booking.Status);
        Assert.Equal(BookingPaymentStatus.PaymentFailed, booking.PaymentStatus);
        Assert.Equal(0, trip.BookedSeats);
    }

    [Fact]
    public async Task CheckoutVerifyEndpointRejectsInvalidSignatureAndAcceptsValidSignature()
    {
        var seeded = await SeedPendingBookingAsync(adultPrice: 1000m, totalSeats: 5, paxCount: 1);
        var client = _factory.CreateClient();
        var payId = $"pay_chk_{Guid.NewGuid():N}"[..16];

        var badResp = await client.PostAsJsonAsync($"/api/public/trips/{seeded.TripSlug}/payment/verify", new
        {
            bookingId = seeded.BookingId,
            razorpayOrderId = seeded.OrderId,
            razorpayPaymentId = payId,
            razorpaySignature = "invalid_signature"
        });
        Assert.Equal(HttpStatusCode.Unauthorized, badResp.StatusCode);

        var validSig = RazorpaySignatureService.ComputeCheckoutSignature(seeded.OrderId, payId, PaymentSandboxFactory.TestKeySecret);
        var okResp = await client.PostAsJsonAsync($"/api/public/trips/{seeded.TripSlug}/payment/verify", new
        {
            bookingId = seeded.BookingId,
            razorpayOrderId = seeded.OrderId,
            razorpayPaymentId = payId,
            razorpaySignature = validSig
        });
        Assert.Equal(HttpStatusCode.OK, okResp.StatusCode);
        var text = await okResp.Content.ReadAsStringAsync();
        Assert.Contains("Confirmed", text);
    }

    [Fact]
    public void BrandedPdfAndSignedUrlsWorkEndToEnd()
    {
        var pdfProvider = _factory.Services.GetRequiredService<IReceiptPdfProvider>();
        var signer = _factory.Services.GetRequiredService<ISignedDocumentUrlService>();

        var bytes = pdfProvider.GenerateBrandedDocumentPdf(new PdfDocumentData(
            DocumentType: "BOOKING CONFIRMATION",
            DocumentNumber: "BCF-TEST0001",
            OrganizationName: "V4Journey QA",
            CustomerName: "Arun Kumar",
            CustomerPhone: "+919999988888",
            CustomerEmail: "arun@example.com",
            TripCode: "#0099",
            TripName: "Ooty Weekend Escape",
            Description: "2 Adults",
            Currency: "INR",
            Subtotal: 5000m,
            TaxAmount: 250m,
            TotalAmount: 5250m,
            PaidAmount: 5250m,
            BalanceAmount: 0m,
            StatusLabel: "Confirmed / Paid",
            IssuedAtUtc: DateTime.UtcNow,
            LineItems: new[] { "Arun Kumar (Adult, Veg)", "Meena Kumar (Adult, Veg)" }));

        var pdfText = Encoding.ASCII.GetString(bytes);
        Assert.StartsWith("%PDF-1.4", pdfText);
        Assert.Contains("V4JOURNEY QA", pdfText);
        Assert.Contains("BCF-TEST0001", pdfText);
        Assert.Contains("INR 5250.00", pdfText);
        Assert.Contains("%%EOF", pdfText);

        var tenantId = Guid.NewGuid();
        var docId = Guid.NewGuid();
        var (sig, expires) = signer.CreateSignedToken(tenantId, "invoice", docId, TimeSpan.FromMinutes(10));
        Assert.True(signer.ValidateToken(tenantId, "invoice", docId, expires.ToUnixTimeSeconds(), sig));
        Assert.False(signer.ValidateToken(Guid.NewGuid(), "invoice", docId, expires.ToUnixTimeSeconds(), sig));
        Assert.False(signer.ValidateToken(tenantId, "invoice", docId, DateTimeOffset.UtcNow.AddMinutes(-1).ToUnixTimeSeconds(), sig));
        Assert.Equal("Invoice_001.pdf", signer.SanitizeFileName("../../Invoice:001"));
    }

    [Fact]
    public void NotificationMaskingHidesPii()
    {
        Assert.Equal("p***a@example.com", NotificationDispatcher.MaskRecipient("Email", "priya@example.com"));
        Assert.Equal("*********3210", NotificationDispatcher.MaskRecipient("SMS", "+919876543210"));
    }
}
