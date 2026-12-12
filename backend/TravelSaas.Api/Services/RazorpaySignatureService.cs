using System.Security.Cryptography;
using System.Text;

namespace TravelSaas.Api.Services;

public static class RazorpaySignatureService
{
    /// <summary>
    /// Verifies Razorpay webhook signature using HMAC-SHA256 over the raw UTF-8 request body
    /// with the configured Webhook Secret (header: X-Razorpay-Signature).
    /// </summary>
    public static bool VerifyWebhookSignature(string rawBody, string signatureHeader, string webhookSecret)
    {
        if (string.IsNullOrWhiteSpace(rawBody) ||
            string.IsNullOrWhiteSpace(signatureHeader) ||
            string.IsNullOrWhiteSpace(webhookSecret))
        {
            return false;
        }

        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(webhookSecret));
        var computedBytes = hmac.ComputeHash(Encoding.UTF8.GetBytes(rawBody));
        var computedHex = Convert.ToHexString(computedBytes).ToLowerInvariant();
        var providedHex = signatureHeader.Trim().ToLowerInvariant();

        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(computedHex),
            Encoding.UTF8.GetBytes(providedHex));
    }

    /// <summary>
    /// Verifies Razorpay Checkout callback signature using HMAC-SHA256 over "{orderId}|{paymentId}"
    /// with the Razorpay Key Secret.
    /// </summary>
    public static bool VerifyCheckoutSignature(string orderId, string paymentId, string signature, string keySecret)
    {
        if (string.IsNullOrWhiteSpace(orderId) ||
            string.IsNullOrWhiteSpace(paymentId) ||
            string.IsNullOrWhiteSpace(signature) ||
            string.IsNullOrWhiteSpace(keySecret))
        {
            return false;
        }

        var payload = $"{orderId.Trim()}|{paymentId.Trim()}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(keySecret));
        var computedBytes = hmac.ComputeHash(Encoding.UTF8.GetBytes(payload));
        var computedHex = Convert.ToHexString(computedBytes).ToLowerInvariant();
        var providedHex = signature.Trim().ToLowerInvariant();

        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(computedHex),
            Encoding.UTF8.GetBytes(providedHex));
    }

    public static string ComputeSha256Hex(string input)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input ?? string.Empty));
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    public static string ComputeWebhookSignature(string rawBody, string webhookSecret)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(webhookSecret));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(rawBody))).ToLowerInvariant();
    }

    public static string ComputeCheckoutSignature(string orderId, string paymentId, string keySecret)
    {
        var payload = $"{orderId.Trim()}|{paymentId.Trim()}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(keySecret));
        return Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }
}
