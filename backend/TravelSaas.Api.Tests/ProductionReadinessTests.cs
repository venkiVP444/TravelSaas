using System.Net;
using System.Net.Http.Json;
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
        builder.UseSetting("SeedDemoData", "false");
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
}
