using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;

namespace TravelSaas.Api.Services;

public interface INotificationDispatcher
{
    Task<NotificationOutbox> EnqueueAndDispatchAsync(
        Guid tenantId,
        string channel,
        string notificationType,
        string recipient,
        string subject,
        string body,
        string idempotencyKey,
        CancellationToken cancellationToken = default);

    Task<int> ProcessPendingAsync(int batchSize = 25, CancellationToken cancellationToken = default);
}

public sealed class NotificationDispatcher : INotificationDispatcher
{
    private readonly AppDbContext _context;
    private readonly IEmailNotificationProvider _emailProvider;
    private readonly ISmsNotificationProvider _smsProvider;
    private readonly IConfiguration _configuration;
    private readonly ILogger<NotificationDispatcher> _logger;

    public NotificationDispatcher(
        AppDbContext context,
        IEmailNotificationProvider emailProvider,
        ISmsNotificationProvider smsProvider,
        IConfiguration configuration,
        ILogger<NotificationDispatcher> logger)
    {
        _context = context;
        _emailProvider = emailProvider;
        _smsProvider = smsProvider;
        _configuration = configuration;
        _logger = logger;
    }

    public async Task<NotificationOutbox> EnqueueAndDispatchAsync(
        Guid tenantId,
        string channel,
        string notificationType,
        string recipient,
        string subject,
        string body,
        string idempotencyKey,
        CancellationToken cancellationToken = default)
    {
        var existing = await _context.NotificationOutbox.IgnoreQueryFilters()
            .FirstOrDefaultAsync(n => n.TenantId == tenantId && n.IdempotencyKey == idempotencyKey, cancellationToken);
        if (existing != null)
        {
            return existing;
        }

        var entry = new NotificationOutbox
        {
            TenantId = tenantId,
            Channel = channel,
            NotificationType = notificationType,
            Recipient = recipient.Trim(),
            RecipientMasked = MaskRecipient(channel, recipient),
            Subject = subject,
            Body = body,
            IdempotencyKey = idempotencyKey,
            Status = "Pending",
            AttemptCount = 0,
            MaxAttempts = 3,
            NextAttemptAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.NotificationOutbox.Add(entry);
        await _context.SaveChangesAsync(cancellationToken);

        await TryDispatchSingleAsync(entry, cancellationToken);
        return entry;
    }

    public async Task<int> ProcessPendingAsync(int batchSize = 25, CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var pending = await _context.NotificationOutbox.IgnoreQueryFilters()
            .Where(n => n.Status == "Pending" && n.AttemptCount < n.MaxAttempts && n.NextAttemptAt <= now)
            .OrderBy(n => n.NextAttemptAt)
            .Take(batchSize)
            .ToListAsync(cancellationToken);

        var processed = 0;
        foreach (var item in pending)
        {
            await TryDispatchSingleAsync(item, cancellationToken);
            processed++;
        }
        return processed;
    }

    private async Task TryDispatchSingleAsync(NotificationOutbox entry, CancellationToken cancellationToken)
    {
        entry.AttemptCount += 1;
        entry.UpdatedAt = DateTime.UtcNow;

        try
        {
            if (entry.Channel.Equals("Email", StringComparison.OrdinalIgnoreCase))
            {
                await _emailProvider.SendAsync(entry.Recipient, entry.Subject, entry.Body, cancellationToken);
                entry.ProviderName = _configuration["Notifications:EmailProvider"] ?? "SMTP";
            }
            else if (entry.Channel.Equals("SMS", StringComparison.OrdinalIgnoreCase))
            {
                await _smsProvider.SendAsync(entry.Recipient, entry.Body, cancellationToken);
                entry.ProviderName = _configuration["Notifications:SmsProvider"] ?? "Twilio";
            }
            else
            {
                entry.Status = "Skipped";
                entry.LastError = $"Unsupported channel '{entry.Channel}'.";
                await _context.SaveChangesAsync(cancellationToken);
                return;
            }

            entry.Status = "Sent";
            entry.SentAt = DateTime.UtcNow;
            entry.LastError = null;
            _logger.LogInformation("Notification {NotificationId} ({Type}/{Channel}) sent to {MaskedRecipient}",
                entry.Id, entry.NotificationType, entry.Channel, entry.RecipientMasked);
        }
        catch (Exception ex)
        {
            // PII-safe logging: never log full recipient, body, or secret credentials
            entry.LastError = ex.Message.Length > 240 ? ex.Message[..240] : ex.Message;
            if (entry.AttemptCount >= entry.MaxAttempts)
            {
                entry.Status = "Failed";
            }
            else
            {
                entry.Status = "Pending";
                var backoffMinutes = Math.Pow(2, entry.AttemptCount);
                entry.NextAttemptAt = DateTime.UtcNow.AddMinutes(backoffMinutes);
            }
            _logger.LogWarning("Notification {NotificationId} ({Type}/{Channel}) attempt {Attempt}/{Max} failed: {Reason}",
                entry.Id, entry.NotificationType, entry.Channel, entry.AttemptCount, entry.MaxAttempts, entry.LastError);
        }

        await _context.SaveChangesAsync(cancellationToken);
    }

    public static string MaskRecipient(string channel, string recipient)
    {
        if (string.IsNullOrWhiteSpace(recipient)) return "***";
        var trimmed = recipient.Trim();
        if (channel.Equals("Email", StringComparison.OrdinalIgnoreCase) && trimmed.Contains('@'))
        {
            var parts = trimmed.Split('@', 2);
            var local = parts[0];
            var maskedLocal = local.Length <= 2 ? $"{local[0]}*" : $"{local[0]}***{local[^1]}";
            return $"{maskedLocal}@{parts[1]}";
        }
        if (trimmed.Length <= 4) return "****";
        return $"{new string('*', trimmed.Length - 4)}{trimmed[^4..]}";
    }
}
