using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using TravelSaas.Api.Services.Storage;
using Xunit;

namespace TravelSaas.Api.Tests;

public class S3StorageServiceTests
{
    private static IConfiguration CreateConfig(Dictionary<string, string?> values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values).Build();

    private static IFormFile CreateFormFile(string name, string content, string contentType = "application/pdf")
    {
        var bytes = Encoding.UTF8.GetBytes(content);
        var stream = new MemoryStream(bytes);
        return new FormFile(stream, 0, bytes.Length, "file", name)
        {
            Headers = new HeaderDictionary(),
            ContentType = contentType
        };
    }

    [Fact]
    public void S3ServiceFailsFastWhenBucketIsMissing()
    {
        var config = CreateConfig(new Dictionary<string, string?>
        {
            ["Storage:S3:Bucket"] = ""
        });
        Assert.Throws<InvalidOperationException>(() =>
            new S3CompatibleBlobStorageService(config, NullLogger<S3CompatibleBlobStorageService>.Instance));
    }

    [Fact]
    public async Task S3ServiceCreatesRealClientAndGeneratesPresignedUrlWithTenantIsolation()
    {
        var config = CreateConfig(new Dictionary<string, string?>
        {
            ["Storage:S3:Bucket"] = "v4journey-private-test",
            ["Storage:S3:Region"] = "us-east-1",
            ["Storage:S3:ServiceUrl"] = "http://localhost:4566",
            ["Storage:S3:ForcePathStyle"] = "true",
            ["Storage:S3:AccessKey"] = "test",
            ["Storage:S3:SecretKey"] = "test"
        });

        using var service = new S3CompatibleBlobStorageService(config, NullLogger<S3CompatibleBlobStorageService>.Instance);
        var tenantA = Guid.NewGuid();
        var tenantB = Guid.NewGuid();
        var url = $"s3://v4journey-private-test/{tenantA:D}/receipts/test.pdf";

        // Same tenant gets a signed URL with X-Amz-Signature / AWSAccessKeyId
        var presigned = await service.GetPresignedDownloadUrlAsync(url, tenantA, TimeSpan.FromMinutes(10));
        Assert.NotNull(presigned);
        Assert.Contains("v4journey-private-test", presigned);
        Assert.Contains(tenantA.ToString("D"), presigned);
        Assert.Contains("X-Amz-Expires=600", presigned);

        // Cross-tenant presign request is strictly blocked
        var crossTenant = await service.GetPresignedDownloadUrlAsync(url, tenantB, TimeSpan.FromMinutes(10));
        Assert.Null(crossTenant);

        // Path traversal is strictly blocked
        var traversal = await service.GetPresignedDownloadUrlAsync($"s3://v4journey-private-test/{tenantA:D}/../{tenantB:D}/secret.pdf", tenantA);
        Assert.Null(traversal);
    }

    [Fact]
    public async Task S3ServiceRejectsDisallowedExtensionAndContentType()
    {
        var config = CreateConfig(new Dictionary<string, string?>
        {
            ["Storage:S3:Bucket"] = "v4journey-private-test",
            ["Storage:S3:ServiceUrl"] = "http://localhost:4566",
            ["Storage:S3:AccessKey"] = "test",
            ["Storage:S3:SecretKey"] = "test"
        });

        using var service = new S3CompatibleBlobStorageService(config, NullLogger<S3CompatibleBlobStorageService>.Instance);
        var badExtFile = CreateFormFile("malware.exe", "bad", "application/octet-stream");
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SaveFileAsync(badExtFile, "documents", Guid.NewGuid()));

        var badMimeFile = CreateFormFile("script.pdf", "bad", "text/html");
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SaveFileAsync(badMimeFile, "documents", Guid.NewGuid()));
    }
}
