using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace TravelSaas.Api.Services;

public interface ISignedDocumentUrlService
{
    string CreateToken(Guid tenantId, string documentType, Guid documentId, TimeSpan? ttl = null, DateTimeOffset? expiresAtOut = null);
    (string token, DateTimeOffset expiresAt) CreateSignedToken(Guid tenantId, string documentType, Guid documentId, TimeSpan? ttl = null);
    bool ValidateToken(Guid tenantId, string documentType, Guid documentId, long expiresUnix, string signature);
    string SanitizeFileName(string rawName);
}

public sealed class SignedDocumentUrlService : ISignedDocumentUrlService
{
    private readonly string _signingKey;

    public SignedDocumentUrlService(IConfiguration configuration)
    {
        _signingKey = configuration["Storage:SigningSecret"]
            ?? configuration["Jwt:Secret"]
            ?? "V4Journey_Dev_Document_Signing_Key_2026_Min_32_Chars";
    }

    public string CreateToken(Guid tenantId, string documentType, Guid documentId, TimeSpan? ttl = null, DateTimeOffset? expiresAtOut = null)
    {
        var expiresAt = expiresAtOut ?? DateTimeOffset.UtcNow.Add(ttl ?? TimeSpan.FromMinutes(15));
        var expiresUnix = expiresAt.ToUnixTimeSeconds();
        return ComputeSignature(tenantId, documentType, documentId, expiresUnix);
    }

    public (string token, DateTimeOffset expiresAt) CreateSignedToken(Guid tenantId, string documentType, Guid documentId, TimeSpan? ttl = null)
    {
        var expiresAt = DateTimeOffset.UtcNow.Add(ttl ?? TimeSpan.FromMinutes(15));
        var expiresUnix = expiresAt.ToUnixTimeSeconds();
        var sig = ComputeSignature(tenantId, documentType, documentId, expiresUnix);
        return (sig, expiresAt);
    }

    public bool ValidateToken(Guid tenantId, string documentType, Guid documentId, long expiresUnix, string signature)
    {
        if (string.IsNullOrWhiteSpace(signature))
        {
            return false;
        }
        var nowUnix = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (expiresUnix < nowUnix)
        {
            return false;
        }

        var expected = ComputeSignature(tenantId, documentType, documentId, expiresUnix);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expected),
            Encoding.UTF8.GetBytes(signature.Trim().ToLowerInvariant()));
    }

    public string SanitizeFileName(string rawName)
    {
        var cleaned = Regex.Replace(rawName ?? "document", @"[^a-zA-Z0-9_\-\.]", "_");
        cleaned = Regex.Replace(cleaned, @"_+", "_").Trim('_', '.');
        if (string.IsNullOrWhiteSpace(cleaned))
        {
            cleaned = "document";
        }
        if (!cleaned.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            cleaned += ".pdf";
        }
        return cleaned;
    }

    private string ComputeSignature(Guid tenantId, string documentType, Guid documentId, long expiresUnix)
    {
        var message = $"{tenantId:N}:{documentType.Trim().ToLowerInvariant()}:{documentId:N}:{expiresUnix}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(_signingKey));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(message))).ToLowerInvariant();
    }
}
