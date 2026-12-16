using System.Collections.Concurrent;
using System.Net;
using System.Net.Mail;
using System.Text;

namespace TravelSaas.Api.Services;

public interface IEmailNotificationProvider
{
    Task SendAsync(string recipient, string subject, string body, CancellationToken cancellationToken = default);
}

public interface ISmsNotificationProvider
{
    Task SendAsync(string phoneNumber, string message, CancellationToken cancellationToken = default);
}

public sealed record PdfDocumentData(
    string DocumentType,
    string DocumentNumber,
    string OrganizationName,
    string CustomerName,
    string? CustomerPhone,
    string? CustomerEmail,
    string TripCode,
    string TripName,
    string Description,
    string Currency,
    decimal Subtotal,
    decimal TaxAmount,
    decimal TotalAmount,
    decimal PaidAmount,
    decimal BalanceAmount,
    string StatusLabel,
    DateTime IssuedAtUtc,
    IReadOnlyList<string>? LineItems = null);

public interface IReceiptPdfProvider
{
    byte[] GenerateReceiptPdf(string receiptNumber, string customerName, string description, decimal amount, DateTime paymentDate);
    byte[] GenerateBrandedDocumentPdf(PdfDocumentData data);
}

public sealed class LocalTestEmailNotificationProvider : IEmailNotificationProvider
{
    public static ConcurrentQueue<(string Recipient, string Subject, DateTime SentAt)> SentMessages { get; } = new();

    private readonly ILogger<LocalTestEmailNotificationProvider> _logger;

    public LocalTestEmailNotificationProvider(ILogger<LocalTestEmailNotificationProvider> logger)
    {
        _logger = logger;
    }

    public Task SendAsync(string recipient, string subject, string body, CancellationToken cancellationToken = default)
    {
        SentMessages.Enqueue((NotificationDispatcher.MaskRecipient("Email", recipient), subject, DateTime.UtcNow));
        _logger.LogInformation("[LocalTestEmail] Captured email to {MaskedRecipient} | Subject: {Subject}",
            NotificationDispatcher.MaskRecipient("Email", recipient), subject);
        return Task.CompletedTask;
    }
}

public sealed class LocalTestSmsNotificationProvider : ISmsNotificationProvider
{
    public static ConcurrentQueue<(string Recipient, int Length, DateTime SentAt)> SentMessages { get; } = new();

    private readonly ILogger<LocalTestSmsNotificationProvider> _logger;

    public LocalTestSmsNotificationProvider(ILogger<LocalTestSmsNotificationProvider> logger)
    {
        _logger = logger;
    }

    public Task SendAsync(string phoneNumber, string message, CancellationToken cancellationToken = default)
    {
        SentMessages.Enqueue((NotificationDispatcher.MaskRecipient("SMS", phoneNumber), message?.Length ?? 0, DateTime.UtcNow));
        _logger.LogInformation("[LocalTestSms] Captured SMS to {MaskedRecipient} ({Length} chars)",
            NotificationDispatcher.MaskRecipient("SMS", phoneNumber), message?.Length ?? 0);
        return Task.CompletedTask;
    }
}

public sealed class SmtpEmailNotificationProvider : IEmailNotificationProvider
{
    private readonly IConfiguration _configuration;

    public SmtpEmailNotificationProvider(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public async Task SendAsync(string recipient, string subject, string body, CancellationToken cancellationToken = default)
    {
        var host = _configuration["Notifications:SMTP:Host"];
        var port = _configuration.GetValue<int?>("Notifications:SMTP:Port") ?? 587;
        var username = _configuration["Notifications:SMTP:Username"];
        var password = _configuration["Notifications:SMTP:Password"];
        var from = _configuration["Notifications:SMTP:From"] ?? username;
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(from))
        {
            throw new InvalidOperationException("SMTP is not configured.");
        }

        using var message = new MailMessage(from, recipient, subject, body)
        {
            IsBodyHtml = true
        };
        using var client = new SmtpClient(host, port)
        {
            EnableSsl = _configuration.GetValue<bool?>("Notifications:SMTP:EnableSsl") ?? true,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            UseDefaultCredentials = false
        };
        if (!string.IsNullOrWhiteSpace(username))
        {
            client.Credentials = new NetworkCredential(username, password);
        }
        await client.SendMailAsync(message, cancellationToken);
    }
}

public sealed class ResendEmailNotificationProvider : IEmailNotificationProvider
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;

    public ResendEmailNotificationProvider(IHttpClientFactory httpClientFactory, IConfiguration configuration)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
    }

    public async Task SendAsync(string recipient, string subject, string body, CancellationToken cancellationToken = default)
    {
        var apiKey = _configuration["Notifications:Resend:ApiKey"];
        var from = _configuration["Notifications:Resend:From"]
                   ?? _configuration["Notifications:SMTP:From"]
                   ?? "V4Journey <onboarding@resend.dev>";
        var replyTo = _configuration["Notifications:Resend:ReplyTo"];

        if (string.IsNullOrWhiteSpace(apiKey))
        {
            throw new InvalidOperationException("Resend API key (Notifications:Resend:ApiKey) is not configured.");
        }

        var client = _httpClientFactory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", apiKey);
        var payload = new Dictionary<string, object>
        {
            ["from"] = from,
            ["to"] = new[] { recipient },
            ["subject"] = subject,
            ["html"] = body
        };
        if (!string.IsNullOrWhiteSpace(replyTo))
        {
            payload["reply_to"] = replyTo.Trim();
        }
        request.Content = System.Net.Http.Json.JsonContent.Create(payload);

        using var response = await client.SendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var errorBody = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new InvalidOperationException($"Resend email API rejected the request ({(int)response.StatusCode}): {errorBody}");
        }
    }
}

public sealed class TwilioSmsNotificationProvider : ISmsNotificationProvider
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;

    public TwilioSmsNotificationProvider(IHttpClientFactory httpClientFactory, IConfiguration configuration)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
    }

    public async Task SendAsync(string phoneNumber, string message, CancellationToken cancellationToken = default)
    {
        var accountSid = _configuration["Notifications:Twilio:AccountSid"];
        var authToken = _configuration["Notifications:Twilio:AuthToken"];
        var from = _configuration["Notifications:Twilio:From"];
        if (string.IsNullOrWhiteSpace(accountSid) ||
            string.IsNullOrWhiteSpace(authToken) ||
            string.IsNullOrWhiteSpace(from))
        {
            throw new InvalidOperationException("Twilio SMS is not configured.");
        }

        var client = _httpClientFactory.CreateClient();
        var auth = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{accountSid}:{authToken}"));
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Basic", auth);
        var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["To"] = phoneNumber,
            ["From"] = from,
            ["Body"] = message
        });
        using var response = await client.PostAsync(
            $"https://api.twilio.com/2010-04-01/Accounts/{Uri.EscapeDataString(accountSid)}/Messages.json",
            content,
            cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException("SMS provider rejected the notification.");
        }
    }
}

public sealed class SimpleReceiptPdfProvider : IReceiptPdfProvider
{
    public byte[] GenerateReceiptPdf(string receiptNumber, string customerName, string description, decimal amount, DateTime paymentDate)
    {
        return GenerateBrandedDocumentPdf(new PdfDocumentData(
            DocumentType: "PAYMENT RECEIPT",
            DocumentNumber: receiptNumber,
            OrganizationName: "V4Journey",
            CustomerName: customerName,
            CustomerPhone: null,
            CustomerEmail: null,
            TripCode: "-",
            TripName: description,
            Description: description,
            Currency: "INR",
            Subtotal: amount,
            TaxAmount: 0,
            TotalAmount: amount,
            PaidAmount: amount,
            BalanceAmount: 0,
            StatusLabel: "Paid",
            IssuedAtUtc: paymentDate));
    }

    public byte[] GenerateBrandedDocumentPdf(PdfDocumentData data)
    {
        var lines = new List<string>
        {
            $"{SanitizeAscii(data.OrganizationName).ToUpperInvariant()}  |  {SanitizeAscii(data.DocumentType)}",
            "----------------------------------------------------------------",
            $"Document No : {SanitizeAscii(data.DocumentNumber)}",
            $"Issued (UTC): {data.IssuedAtUtc:yyyy-MM-dd HH:mm} UTC",
            $"Status      : {SanitizeAscii(data.StatusLabel)}",
            "----------------------------------------------------------------",
            $"Customer    : {SanitizeAscii(data.CustomerName)}"
        };

        if (!string.IsNullOrWhiteSpace(data.CustomerPhone))
            lines.Add($"Phone       : {SanitizeAscii(data.CustomerPhone)}");
        if (!string.IsNullOrWhiteSpace(data.CustomerEmail))
            lines.Add($"Email       : {SanitizeAscii(data.CustomerEmail)}");

        lines.Add("----------------------------------------------------------------");
        lines.Add($"Trip Code   : {SanitizeAscii(data.TripCode)}");
        lines.Add($"Trip Name   : {SanitizeAscii(data.TripName)}");
        if (!string.IsNullOrWhiteSpace(data.Description) && data.Description != data.TripName)
            lines.Add($"Description : {SanitizeAscii(data.Description)}");

        if (data.LineItems != null && data.LineItems.Count > 0)
        {
            lines.Add("----------------------------------------------------------------");
            lines.Add("Travellers / Line Items:");
            foreach (var item in data.LineItems.Take(24))
            {
                lines.Add($"  - {SanitizeAscii(item)}");
            }
        }

        var currency = string.IsNullOrWhiteSpace(data.Currency) ? "INR" : data.Currency.Trim().ToUpperInvariant();
        lines.Add("----------------------------------------------------------------");
        lines.Add($"Subtotal    : {currency} {data.Subtotal:0.00}");
        if (data.TaxAmount > 0)
            lines.Add($"Tax         : {currency} {data.TaxAmount:0.00}");
        lines.Add($"Total       : {currency} {data.TotalAmount:0.00}");
        lines.Add($"Paid        : {currency} {data.PaidAmount:0.00}");
        lines.Add($"Balance     : {currency} {data.BalanceAmount:0.00}");
        lines.Add("----------------------------------------------------------------");
        lines.Add("This is a system-generated document issued by " + SanitizeAscii(data.OrganizationName) + ".");

        var contentBuilder = new StringBuilder();
        contentBuilder.Append("BT\n/F1 10 Tf\n54 748 Td\n15 TL\n");
        foreach (var line in lines)
        {
            contentBuilder.Append('(').Append(EscapePdfString(line)).Append(") Tj T*\n");
        }
        contentBuilder.Append("ET\n");
        var stream = contentBuilder.ToString();

        var objects = new List<string>
        {
            "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
            "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
            "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj",
            $"5 0 obj << /Length {Encoding.ASCII.GetByteCount(stream)} >> stream\n{stream}endstream\nendobj"
        };

        var output = new StringBuilder();
        output.Append("%PDF-1.4\n");
        var offsets = new List<int> { 0 };
        foreach (var obj in objects)
        {
            offsets.Add(output.Length);
            output.Append(obj).Append('\n');
        }
        var xrefOffset = output.Length;
        output.Append($"xref\n0 {objects.Count + 1}\n");
        output.Append("0000000000 65535 f \n");
        for (var i = 1; i < offsets.Count; i++)
        {
            output.Append($"{offsets[i]:0000000000} 00000 n \n");
        }
        output.Append($"trailer << /Size {objects.Count + 1} /Root 1 0 R >>\n");
        output.Append($"startxref\n{xrefOffset}\n%%EOF");
        return Encoding.ASCII.GetBytes(output.ToString());
    }

    private static string SanitizeAscii(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        var sb = new StringBuilder(value.Length);
        foreach (var ch in value)
        {
            if (ch >= 32 && ch <= 126) sb.Append(ch);
            else if (ch == '₹') sb.Append("INR ");
            else if (ch == '\r' || ch == '\n') sb.Append(' ');
        }
        return sb.ToString();
    }

    private static string EscapePdfString(string input)
    {
        return input.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
    }
}
