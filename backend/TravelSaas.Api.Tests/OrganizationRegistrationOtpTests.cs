using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace TravelSaas.Api.Tests;

public class RegisterOtpFactory : WebApplicationFactory<Program>
{
    public readonly string DbPath = Path.Combine(Path.GetTempPath(), $"v4j_regotp_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DatabaseProvider", "Sqlite");
        builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={DbPath}");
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

public class OrganizationRegistrationOtpTests : IClassFixture<RegisterOtpFactory>
{
    private readonly RegisterOtpFactory _factory;

    public OrganizationRegistrationOtpTests(RegisterOtpFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task RegisterVerifyOtpCreatesIsolatedTenantAndIssuesJwt()
    {
        var client = _factory.CreateClient();
        var email = $"newagency-{Guid.NewGuid():N}@example.com";

        var regResp = await client.PostAsJsonAsync("/api/auth/register", new
        {
            organizationName = "Horizon OTP Tours",
            gstNumber = "33ABCDE1234F1Z5",
            email,
            contactNo = "+919876543210",
            companySize = "11-50",
            fullName = "Arun Owner",
            password = "StrongPassword@123"
        });
        Assert.Equal(HttpStatusCode.OK, regResp.StatusCode);
        var regJson = await regResp.Content.ReadFromJsonAsync<JsonElement>();
        var regId = regJson.GetProperty("registrationId").GetGuid();
        var otp = regJson.GetProperty("devOtpPreview").GetString()!;
        Assert.Equal(6, otp.Length);

        // Wrong OTP is rejected
        var badVerify = await client.PostAsJsonAsync("/api/auth/register/verify-otp", new
        {
            registrationId = regId,
            otpCode = otp == "000000" ? "111111" : "000000"
        });
        Assert.Equal(HttpStatusCode.BadRequest, badVerify.StatusCode);

        // Correct OTP creates tenant + owner user + returns JWT
        var okVerify = await client.PostAsJsonAsync("/api/auth/register/verify-otp", new
        {
            registrationId = regId,
            otpCode = otp
        });
        Assert.Equal(HttpStatusCode.OK, okVerify.StatusCode);
        var authJson = await okVerify.Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(string.IsNullOrWhiteSpace(authJson.GetProperty("token").GetString()));
        Assert.Equal("Owner", authJson.GetProperty("user").GetProperty("role").GetString());
        Assert.Equal("Horizon OTP Tours", authJson.GetProperty("tenant").GetProperty("name").GetString());

        // Re-verifying the same OTP is rejected (409 Conflict)
        var replayVerify = await client.PostAsJsonAsync("/api/auth/register/verify-otp", new
        {
            registrationId = regId,
            otpCode = otp
        });
        Assert.Equal(HttpStatusCode.Conflict, replayVerify.StatusCode);

        // Duplicate registration with existing active email is rejected (409 Conflict)
        var dupReg = await client.PostAsJsonAsync("/api/auth/register", new
        {
            organizationName = "Duplicate Tours",
            email,
            fullName = "Dup Owner",
            password = "StrongPassword@123"
        });
        Assert.Equal(HttpStatusCode.Conflict, dupReg.StatusCode);
    }
}
