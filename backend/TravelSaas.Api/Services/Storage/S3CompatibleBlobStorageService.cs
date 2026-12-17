using System.Net;
using System.Text.RegularExpressions;
using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;

namespace TravelSaas.Api.Services.Storage;

/// <summary>
/// Production-ready S3-compatible object storage using AWS SDK for .NET (AWSSDK.S3).
/// Supports AWS S3, MinIO, LocalStack, Cloudflare R2, and DigitalOcean Spaces.
/// Never falls back to simulated uploads — fails fast if required bucket configuration is missing.
/// </summary>
public class S3CompatibleBlobStorageService : IBlobStorageService, IDisposable
{
    private readonly IConfiguration _config;
    private readonly ILogger<S3CompatibleBlobStorageService> _logger;
    private readonly IAmazonS3 _s3Client;
    private readonly bool _ownsClient;
    private readonly string _bucketName;
    private readonly string[] _allowedExtensions = { ".jpg", ".jpeg", ".png", ".webp", ".pdf", ".docx", ".xlsx", ".csv" };
    private readonly string[] _allowedContentTypes =
    {
        "image/jpeg",
        "image/png",
        "image/webp",
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "text/csv",
        "application/octet-stream"
    };
    private const long MaxFileSize = 15 * 1024 * 1024; // 15MB

    public S3CompatibleBlobStorageService(IConfiguration config, ILogger<S3CompatibleBlobStorageService> logger)
        : this(config, logger, null)
    {
    }

    public S3CompatibleBlobStorageService(IConfiguration config, ILogger<S3CompatibleBlobStorageService> logger, IAmazonS3? injectedClient)
    {
        _config = config;
        _logger = logger;
        _bucketName = (_config["Storage:S3:Bucket"] ?? string.Empty).Trim();

        if (string.IsNullOrWhiteSpace(_bucketName))
        {
            throw new InvalidOperationException("Storage:S3:Bucket must be configured when Storage:Provider is set to 'S3'.");
        }

        if (injectedClient != null)
        {
            _s3Client = injectedClient;
            _ownsClient = false;
            return;
        }

        var region = (_config["Storage:S3:Region"] ?? "us-east-1").Trim();
        var serviceUrl = (_config["Storage:S3:ServiceUrl"] ?? _config["Storage:S3:Endpoint"])?.Trim();
        var forcePathStyle = _config.GetValue<bool?>("Storage:S3:ForcePathStyle") ?? !string.IsNullOrWhiteSpace(serviceUrl);
        var accessKey = _config["Storage:S3:AccessKey"];
        var secretKey = _config["Storage:S3:SecretKey"];

        var s3Config = new AmazonS3Config
        {
            ForcePathStyle = forcePathStyle,
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED
        };

        if (!string.IsNullOrWhiteSpace(serviceUrl))
        {
            s3Config.ServiceURL = serviceUrl;
            s3Config.AuthenticationRegion = region;
        }
        else
        {
            s3Config.RegionEndpoint = RegionEndpoint.GetBySystemName(region);
        }

        if (!string.IsNullOrWhiteSpace(accessKey) && !string.IsNullOrWhiteSpace(secretKey))
        {
            var creds = new BasicAWSCredentials(accessKey, secretKey);
            _s3Client = new AmazonS3Client(creds, s3Config);
        }
        else
        {
            // Uses IAM role / environment / shared credentials chain
            _s3Client = new AmazonS3Client(s3Config);
        }
        _ownsClient = true;
    }

    public async Task<(string fileUrl, string fileName)> SaveFileAsync(IFormFile file, string subFolder, Guid? tenantId = null)
    {
        if (file == null || file.Length == 0)
        {
            throw new ArgumentException("No file provided.");
        }

        if (file.Length > MaxFileSize)
        {
            throw new InvalidOperationException($"File size exceeds {MaxFileSize / (1024 * 1024)}MB limit.");
        }

        var safeOriginalName = SanitizeDisplayName(file.FileName);
        var ext = Path.GetExtension(safeOriginalName).ToLowerInvariant();
        if (!_allowedExtensions.Contains(ext))
        {
            throw new InvalidOperationException($"File extension '{ext}' is not permitted.");
        }

        var contentType = string.IsNullOrWhiteSpace(file.ContentType) ? GetMimeType(ext) : file.ContentType.Trim().ToLowerInvariant();
        if (!_allowedContentTypes.Contains(contentType))
        {
            throw new InvalidOperationException($"Content type '{contentType}' is not permitted.");
        }

        var sanitizedSubFolder = Regex.Replace(subFolder ?? "general", @"[^a-zA-Z0-9_-]", "");
        if (string.IsNullOrWhiteSpace(sanitizedSubFolder))
        {
            sanitizedSubFolder = "general";
        }

        var tenantSegment = tenantId.HasValue ? tenantId.Value.ToString("D") : "common";
        var uniqueFileName = $"{Guid.NewGuid():N}{ext}";
        var objectKey = $"{tenantSegment}/{sanitizedSubFolder}/{uniqueFileName}";

        await using var stream = file.OpenReadStream();
        var putRequest = new PutObjectRequest
        {
            BucketName = _bucketName,
            Key = objectKey,
            InputStream = stream,
            ContentType = contentType,
            AutoCloseStream = false,
            DisablePayloadSigning = true
        };
        if (string.IsNullOrWhiteSpace(_config["Storage:S3:ServiceUrl"]) && string.IsNullOrWhiteSpace(_config["Storage:S3:Endpoint"]))
        {
            putRequest.CannedACL = S3CannedACL.Private;
        }
        putRequest.Metadata.Add("x-amz-meta-tenant-id", tenantSegment);
        putRequest.Metadata.Add("x-amz-meta-original-name", safeOriginalName);

        await _s3Client.PutObjectAsync(putRequest);
        _logger.LogInformation("Uploaded private object {ObjectKey} to S3 bucket {Bucket}", objectKey, _bucketName);

        return ($"/uploads/{tenantSegment}/{sanitizedSubFolder}/{uniqueFileName}", safeOriginalName);
    }

    public async Task<(Stream fileStream, string contentType, string fileName)?> GetFileAsync(string fileUrl, Guid tenantId)
    {
        var objectKey = ResolveTenantScopedObjectKey(fileUrl, tenantId);
        if (objectKey == null)
        {
            _logger.LogWarning("Unauthorized S3 access attempt to {FileUrl} by tenant {TenantId}", fileUrl, tenantId);
            return null;
        }

        try
        {
            var response = await _s3Client.GetObjectAsync(new GetObjectRequest
            {
                BucketName = _bucketName,
                Key = objectKey
            });
            var contentType = string.IsNullOrWhiteSpace(response.Headers.ContentType)
                ? GetMimeType(Path.GetExtension(objectKey))
                : response.Headers.ContentType;
            var fileName = Path.GetFileName(objectKey);
            return (response.ResponseStream, contentType, fileName);
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task<bool> DeleteFileAsync(string fileUrl, Guid tenantId)
    {
        var objectKey = ResolveTenantScopedObjectKey(fileUrl, tenantId, allowCommon: false);
        if (objectKey == null)
        {
            _logger.LogWarning("Unauthorized S3 delete attempt to {FileUrl} by tenant {TenantId}", fileUrl, tenantId);
            return false;
        }

        try
        {
            await _s3Client.DeleteObjectAsync(new DeleteObjectRequest
            {
                BucketName = _bucketName,
                Key = objectKey
            });
            return true;
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return false;
        }
    }

    public async Task<bool> ExistsAsync(string fileUrl, Guid tenantId)
    {
        var objectKey = ResolveTenantScopedObjectKey(fileUrl, tenantId);
        if (objectKey == null)
        {
            return false;
        }

        try
        {
            await _s3Client.GetObjectMetadataAsync(new GetObjectMetadataRequest
            {
                BucketName = _bucketName,
                Key = objectKey
            });
            return true;
        }
        catch (AmazonS3Exception ex) when (ex.StatusCode == HttpStatusCode.NotFound)
        {
            return false;
        }
    }

    public Task<string?> GetPresignedDownloadUrlAsync(string fileUrl, Guid tenantId, TimeSpan? expiresIn = null)
    {
        var objectKey = ResolveTenantScopedObjectKey(fileUrl, tenantId);
        if (objectKey == null)
        {
            _logger.LogWarning("Unauthorized S3 presign attempt to {FileUrl} by tenant {TenantId}", fileUrl, tenantId);
            return Task.FromResult<string?>(null);
        }

        var ttl = expiresIn ?? TimeSpan.FromMinutes(15);
        var clampedMinutes = Math.Clamp(ttl.TotalMinutes, 1, 60);
        var url = _s3Client.GetPreSignedURL(new GetPreSignedUrlRequest
        {
            BucketName = _bucketName,
            Key = objectKey,
            Verb = HttpVerb.GET,
            Expires = DateTime.UtcNow.AddMinutes(clampedMinutes)
        });
        return Task.FromResult<string?>(url);
    }

    private string? ResolveTenantScopedObjectKey(string fileUrl, Guid tenantId, bool allowCommon = true)
    {
        if (string.IsNullOrWhiteSpace(fileUrl))
        {
            return null;
        }

        var key = fileUrl.Trim();
        var s3Prefix = $"s3://{_bucketName}/";
        if (key.StartsWith(s3Prefix, StringComparison.OrdinalIgnoreCase))
        {
            key = key[s3Prefix.Length..];
        }
        else if (Uri.TryCreate(key, UriKind.Absolute, out var uri))
        {
            key = uri.AbsolutePath.TrimStart('/');
            if (key.StartsWith($"{_bucketName}/", StringComparison.OrdinalIgnoreCase))
            {
                key = key[(_bucketName.Length + 1)..];
            }
        }
        else
        {
            key = key.TrimStart('/');
            if (key.StartsWith("uploads/", StringComparison.OrdinalIgnoreCase))
            {
                key = key["uploads/".Length..];
            }
        }

        if (key.Contains("..") || key.Contains('\\'))
        {
            return null;
        }

        var tenantPrefix = $"{tenantId:D}/";
        if (key.StartsWith(tenantPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return key;
        }
        if (allowCommon && key.StartsWith("common/", StringComparison.OrdinalIgnoreCase))
        {
            return key;
        }

        return null;
    }

    private static string SanitizeDisplayName(string rawName)
    {
        var baseName = Path.GetFileName(rawName ?? "file");
        var cleaned = Regex.Replace(baseName, @"[^a-zA-Z0-9_\-\.]", "_");
        return string.IsNullOrWhiteSpace(cleaned) ? "file" : cleaned;
    }

    private static string GetMimeType(string extension) => extension.ToLowerInvariant() switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".pdf" => "application/pdf",
        ".docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".csv" => "text/csv",
        _ => "application/octet-stream"
    };

    public void Dispose()
    {
        if (_ownsClient)
        {
            _s3Client.Dispose();
        }
    }
}
