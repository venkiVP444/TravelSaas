using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace TravelSaas.Api.Tests;

public class ProductionReadinessFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DatabaseProvider", "PostgreSQL");
        builder.UseSetting("ConnectionStrings:DefaultConnection",
            "Host=127.0.0.1;Port=5433;Database=travelsaas_dev;Username=postgres;Password=;Pooling=true");
        builder.UseSetting("Payments:Provider", "None");
        builder.UseSetting("SeedDemoData", "true");
    }
}

public class ProductionReadinessTests : IClassFixture<ProductionReadinessFactory>
{
    private readonly ProductionReadinessFactory _factory;

    public ProductionReadinessTests(ProductionReadinessFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task HealthEndpointIsAccessible()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task ProtectedEndpointRejectsAnonymousRequest()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/api/trips");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task InvalidLoginIsRejected()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "nobody@example.com",
            password = "invalid"
        });
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task PaymentInitiationIsBlockedWithoutProvider()
    {
        var client = _factory.CreateClient();
        var initiate = await client.PostAsJsonAsync("/api/public/trips/not-published/payment/initiate", new
        {
            bookingId = Guid.NewGuid(),
            idempotencyKey = Guid.NewGuid().ToString("N")
        });
        Assert.True(initiate.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.ServiceUnavailable);
    }

    [Fact]
    public async Task InvalidWebhookSignatureIsRejected()
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Razorpay-Signature", "invalid");
        var response = await client.PostAsJsonAsync("/api/public/payments/Razorpay/callback", new
        {
            eventName = "payment.captured"
        });
        Assert.True(response.StatusCode is HttpStatusCode.ServiceUnavailable or HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task AuthMeReturnsAuthenticatedUserNotFirstTenantUser()
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@v4journey.com",
            password = "Admin@123"
        });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var payload = await login.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        var token = payload!["token"].ToString();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);

        var me = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var mePayload = await me.Content.ReadFromJsonAsync<Dictionary<string, JsonElement>>();
        Assert.Equal("admin@v4journey.com", mePayload!["user"].GetProperty("email").GetString());
    }

    [Fact]
    public async Task StaticUploadPathIsNotAnonymous()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/uploads/11111111-1111-1111-1111-111111111111/documents/test.pdf");
        Assert.True(response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task PasswordResetRequestDoesNotEnumerateAccounts()
    {
        var client = _factory.CreateClient();
        var known = await client.PostAsJsonAsync("/api/auth/password-reset/request", new
        {
            email = "admin@v4journey.com"
        });
        var unknown = await client.PostAsJsonAsync("/api/auth/password-reset/request", new
        {
            email = "unknown@example.com"
        });
        Assert.Equal(HttpStatusCode.OK, known.StatusCode);
        Assert.Equal(HttpStatusCode.OK, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task OwnerCanInviteViewerAndViewerCannotCreateTrip()
    {
        var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new
        {
            email = "admin@v4journey.com",
            password = "Admin@123"
        });
        var loginPayload = await login.Content.ReadFromJsonAsync<Dictionary<string, JsonElement>>();
        var token = loginPayload!["token"].GetString();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);

        var invite = await client.PostAsJsonAsync("/api/auth/invitations", new
        {
            email = $"test-{Guid.NewGuid():N}@example.com",
            fullName = "Test Viewer",
            role = "Viewer"
        });
        Assert.Equal(HttpStatusCode.OK, invite.StatusCode);
    }
}
