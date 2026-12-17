using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;

namespace TravelSaas.Api.Services.Storage;

public sealed class DatabaseBlobStorageService : IBlobStorageService
{
    private const long MaxImageSizeBytes = 2 * 1024 * 1024;
    private static readonly IReadOnlyDictionary<string, string> ImageTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".png"] = "image/png",
        [".webp"] = "image/webp"
    };
    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".avif", ".bmp", ".gif", ".heic", ".heif", ".ico", ".jpe", ".jfif",
        ".jif", ".jp2", ".jpx", ".svg", ".tif", ".tiff"
    };

    private readonly AppDbContext _db;
    private readonly LocalBlobStorageService _fallback;

    public DatabaseBlobStorageService(AppDbContext db, LocalBlobStorageService fallback)
    {
        _db = db;
        _fallback = fallback;
    }

    public async Task<(string fileUrl, string fileName)> SaveFileAsync(
        IFormFile file,
        string subFolder,
        Guid? tenantId = null)
    {
        ArgumentNullException.ThrowIfNull(file);
        var extension = Path.GetExtension(file.FileName);
        var contentType = (file.ContentType ?? string.Empty).Trim();
        var isImageUpload = ImageTypes.ContainsKey(extension) || ImageExtensions.Contains(extension) ||
            contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase);
        if (!isImageUpload)
        {
            return await _fallback.SaveFileAsync(file, subFolder, tenantId);
        }

        if (!ImageTypes.TryGetValue(extension, out var expectedType) ||
            !string.Equals(contentType, expectedType, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Only matching JPEG, PNG, and WebP image files are permitted.");
        }

        if (file.Length <= 0)
        {
            throw new ArgumentException("No file provided.", nameof(file));
        }

        if (file.Length > MaxImageSizeBytes)
        {
            throw new InvalidOperationException("Image size exceeds the 2MB limit.");
        }

        var data = new byte[checked((int)file.Length)];
        await using (var stream = file.OpenReadStream())
        {
            var read = 0;
            while (read < data.Length)
            {
                var count = await stream.ReadAsync(data.AsMemory(read));
                if (count == 0)
                {
                    throw new InvalidOperationException("The uploaded image ended unexpectedly.");
                }
                read += count;
            }
        }

        if (!HasValidImageSignature(data, contentType))
        {
            throw new InvalidOperationException("The uploaded file does not match its image content type.");
        }

        var safeFileName = Path.GetFileName(file.FileName);
        if (safeFileName.Length > 255)
        {
            safeFileName = safeFileName[^255..];
        }

        var storedFile = new StoredFile
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId ?? Guid.Empty,
            FileName = safeFileName,
            ContentType = contentType.ToLowerInvariant(),
            Data = data,
            SizeBytes = data.LongLength,
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.StoredFiles.Add(storedFile);
        await _db.SaveChangesAsync();

        return ($"/api/files/{storedFile.Id:D}", safeFileName);
    }

    public async Task<(Stream fileStream, string contentType, string fileName)?> GetFileAsync(
        string fileUrl,
        Guid tenantId)
    {
        if (!TryParseStoredFileId(fileUrl, out var id))
        {
            return await _fallback.GetFileAsync(fileUrl, tenantId);
        }

        var file = await _db.StoredFiles.AsNoTracking()
            .FirstOrDefaultAsync(f => f.Id == id && f.TenantId == tenantId);
        return file == null
            ? null
            : (new MemoryStream(file.Data, writable: false), file.ContentType, file.FileName);
    }

    public async Task<bool> DeleteFileAsync(string fileUrl, Guid tenantId)
    {
        if (!TryParseStoredFileId(fileUrl, out var id))
        {
            return await _fallback.DeleteFileAsync(fileUrl, tenantId);
        }

        var file = await _db.StoredFiles.FirstOrDefaultAsync(f => f.Id == id && f.TenantId == tenantId);
        if (file == null)
        {
            return false;
        }

        _db.StoredFiles.Remove(file);
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<bool> ExistsAsync(string fileUrl, Guid tenantId)
    {
        if (!TryParseStoredFileId(fileUrl, out var id))
        {
            return await _fallback.ExistsAsync(fileUrl, tenantId);
        }

        return await _db.StoredFiles.AnyAsync(f => f.Id == id && f.TenantId == tenantId);
    }

    public Task<string?> GetPresignedDownloadUrlAsync(string fileUrl, Guid tenantId, TimeSpan? expiresIn = null)
    {
        return Task.FromResult<string?>(null);
    }

    private static bool TryParseStoredFileId(string fileUrl, out Guid id)
    {
        id = Guid.Empty;
        const string prefix = "/api/files/";
        return fileUrl.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
            Guid.TryParse(fileUrl[prefix.Length..], out id);
    }

    private static bool HasValidImageSignature(ReadOnlySpan<byte> data, string contentType)
    {
        return contentType.ToLowerInvariant() switch
        {
            "image/jpeg" => data.Length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF,
            "image/png" => data.Length >= 8 &&
                data[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
            "image/webp" => data.Length >= 12 &&
                data[..4].SequenceEqual("RIFF"u8) &&
                data.Slice(8, 4).SequenceEqual("WEBP"u8),
            _ => false
        };
    }
}
