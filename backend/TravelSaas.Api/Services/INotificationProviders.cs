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

public interface IReceiptPdfProvider
{
    byte[] GenerateReceiptPdf(string receiptNumber, string customerName, string description, decimal amount, DateTime paymentDate);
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
        var text = $"Receipt {receiptNumber}\nCustomer: {customerName}\nDescription: {description}\nAmount: INR {amount:0.00}\nDate: {paymentDate:yyyy-MM-dd}";
        var escaped = text.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
        var stream = $"BT /F1 12 Tf 72 720 Td 14 TL ({escaped.Replace("\n", ") Tj T* (")}) Tj ET\n";
        var objects = new List<string>
        {
            "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
            "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj",
            "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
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
}
