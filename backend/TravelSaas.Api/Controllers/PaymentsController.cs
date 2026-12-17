using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;
using TravelSaas.Api.Domain.Enums;
using TravelSaas.Api.DTOs;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class PaymentsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ITenantService _tenantService;
    private readonly IAuditLogService _auditLog;
    private readonly IReceiptPdfProvider _receiptPdf;
    private readonly ISignedDocumentUrlService _signedUrlService;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;

    public PaymentsController(
        AppDbContext context,
        ITenantService tenantService,
        IAuditLogService auditLog,
        IReceiptPdfProvider receiptPdf,
        ISignedDocumentUrlService signedUrlService,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration)
    {
        _context = context;
        _tenantService = tenantService;
        _auditLog = auditLog;
        _receiptPdf = receiptPdf;
        _signedUrlService = signedUrlService;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
    }

    [HttpGet]
    public async Task<ActionResult<List<PaymentDto>>> GetPayments([FromQuery] Guid? memberId, [FromQuery] Guid? tripId, [FromQuery] string? paymentType)
    {
        var archivedTripIds = await _context.Trips
            .Where(t => t.Status == TripStatus.Archived)
            .Select(t => t.Id)
            .ToListAsync();

        var query = _context.Payments
            .Where(p => !p.TripId.HasValue || !archivedTripIds.Contains(p.TripId.Value))
            .AsQueryable();

        if (memberId.HasValue)
        {
            query = query.Where(p => p.MemberId == memberId.Value);
        }

        if (tripId.HasValue)
        {
            query = query.Where(p => p.TripId == tripId.Value);
        }

        if (!string.IsNullOrWhiteSpace(paymentType) && !paymentType.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(p => p.PaymentType == paymentType);
        }

        var list = await query
            .OrderByDescending(p => p.PaymentDate)
            .Select(p => new PaymentDto(
                p.Id,
                p.TripId,
                p.TripCode,
                p.TripName,
                p.MemberId,
                p.MemberName,
                p.Amount,
                p.Balance,
                p.PaymentMode.ToString(),
                p.Status.ToString(),
                p.PaymentDate,
                p.WorkingPeriod,
                p.DaysCount,
                p.ReceiptNumber,
                p.Notes,
                p.PaymentType,
                p.TravellerId,
                p.TravellerName
            ))
            .ToListAsync();

        return Ok(list);
    }

    [HttpGet("{id}/receipt.pdf")]
    [Authorize(Policy = "AgencyRead")]
    public async Task<IActionResult> DownloadReceiptPdf(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var payment = await _context.Payments.FirstOrDefaultAsync(p =>
            p.Id == id && p.TenantId == tenantId);
        if (payment == null)
        {
            return NotFound(new { message = "Payment receipt not found." });
        }

        var tenant = await _context.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId);
        var customer = payment.TravellerName ??
                       payment.MemberName ??
                       "V4Journey Customer";
        var description = payment.TripName ??
                          payment.TripCode ??
                          payment.PaymentType;
        var docNumber = payment.ReceiptNumber ?? $"REC-{payment.Id:N}";
        var docType = payment.PaymentType.Equals("Refund", StringComparison.OrdinalIgnoreCase)
            ? "REFUND RECEIPT"
            : "PAYMENT RECEIPT";
        var pdf = _receiptPdf.GenerateBrandedDocumentPdf(new PdfDocumentData(
            DocumentType: docType,
            DocumentNumber: docNumber,
            OrganizationName: tenant?.Name ?? "V4Journey",
            CustomerName: customer,
            CustomerPhone: null,
            CustomerEmail: null,
            TripCode: payment.TripCode ?? "-",
            TripName: payment.TripName ?? description,
            Description: payment.Notes ?? description,
            Currency: "INR",
            Subtotal: payment.Amount,
            TaxAmount: 0,
            TotalAmount: payment.Amount,
            PaidAmount: payment.Status == PaymentStatus.Refunded ? 0 : Math.Max(0, payment.Amount - payment.Balance),
            BalanceAmount: payment.Balance,
            StatusLabel: payment.Status.ToString(),
            IssuedAtUtc: payment.PaymentDate));
        var fileName = _signedUrlService.SanitizeFileName($"Receipt_{docNumber}");
        return File(pdf, "application/pdf", fileName);
    }

    [HttpGet("{id}/document/{docType}.pdf")]
    [Authorize(Policy = "AgencyRead")]
    public async Task<IActionResult> DownloadBrandedDocument(Guid id, string docType)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        return await RenderDocumentPdfAsync(tenantId, id, docType);
    }

    [HttpPost("{id}/document/{docType}/signed-url")]
    [Authorize(Policy = "AgencyRead")]
    public async Task<ActionResult<SignedDocumentUrlDto>> CreateSignedDocumentUrl(Guid id, string docType, [FromQuery] int expiresMinutes = 15)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var exists = await _context.Payments.AnyAsync(p => p.Id == id && p.TenantId == tenantId) ||
                     await _context.BookingRequests.AnyAsync(b => b.Id == id && b.TenantId == tenantId);
        if (!exists)
        {
            return NotFound(new { message = "Document record not found in this organization." });
        }

        var clampedMinutes = Math.Clamp(expiresMinutes, 1, 60);
        var (sig, expiresAt) = _signedUrlService.CreateSignedToken(tenantId, docType, id, TimeSpan.FromMinutes(clampedMinutes));
        var url = $"/api/payments/{id}/document/{Uri.EscapeDataString(docType.ToLowerInvariant())}/download?tenantId={tenantId:D}&expires={expiresAt.ToUnixTimeSeconds()}&sig={sig}";
        return Ok(new SignedDocumentUrlDto(docType, id, url, expiresAt));
    }

    [HttpGet("{id}/document/{docType}/download")]
    [AllowAnonymous]
    public async Task<IActionResult> DownloadWithSignedUrl(
        Guid id,
        string docType,
        [FromQuery] Guid tenantId,
        [FromQuery] long expires,
        [FromQuery] string sig)
    {
        if (!_signedUrlService.ValidateToken(tenantId, docType, id, expires, sig))
        {
            return Unauthorized(new { message = "Invalid or expired document download signature." });
        }
        return await RenderDocumentPdfAsync(tenantId, id, docType);
    }

    private async Task<IActionResult> RenderDocumentPdfAsync(Guid tenantId, Guid id, string docType)
    {
        var normalizedType = (docType ?? "receipt").Trim().ToLowerInvariant();
        var tenant = await _context.Tenants.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId);
        var orgName = tenant?.Name ?? "V4Journey";

        if (normalizedType == "booking-confirmation" || normalizedType == "invoice")
        {
            var booking = await _context.BookingRequests.IgnoreQueryFilters()
                .Include(b => b.Passengers)
                .FirstOrDefaultAsync(b => b.Id == id && b.TenantId == tenantId);
            if (booking != null)
            {
                var trip = await _context.Trips.IgnoreQueryFilters()
                    .FirstOrDefaultAsync(t => t.Id == booking.TripId && t.TenantId == tenantId);
                var docNum = normalizedType == "invoice"
                    ? $"INV-{booking.Id.ToString("N")[..8].ToUpperInvariant()}"
                    : $"BCF-{booking.Id.ToString("N")[..8].ToUpperInvariant()}";
                var lineItems = booking.Passengers
                    .Select(p => $"{p.FullName} ({p.PricingTier}, {p.FoodPreference})")
                    .ToList();
                var pdf = _receiptPdf.GenerateBrandedDocumentPdf(new PdfDocumentData(
                    DocumentType: normalizedType == "invoice" ? "TAX INVOICE" : "BOOKING CONFIRMATION",
                    DocumentNumber: docNum,
                    OrganizationName: orgName,
                    CustomerName: booking.CustomerName,
                    CustomerPhone: booking.Phone,
                    CustomerEmail: booking.Email,
                    TripCode: trip?.TripCode ?? "-",
                    TripName: trip?.Name ?? "Trip Booking",
                    Description: $"{booking.AdultCount} Adult(s), {booking.ChildCount} Child(ren)",
                    Currency: "INR",
                    Subtotal: booking.TotalAmount,
                    TaxAmount: 0,
                    TotalAmount: booking.TotalAmount,
                    PaidAmount: booking.PaidAmount,
                    BalanceAmount: Math.Max(0, booking.TotalAmount - booking.PaidAmount),
                    StatusLabel: $"{booking.Status} / {booking.PaymentStatus}",
                    IssuedAtUtc: booking.CreatedAt,
                    LineItems: lineItems));
                return File(pdf, "application/pdf", _signedUrlService.SanitizeFileName(docNum));
            }
        }

        var payment = await _context.Payments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.Id == id && p.TenantId == tenantId);
        if (payment == null)
        {
            return NotFound(new { message = "Document record not found." });
        }

        var label = normalizedType switch
        {
            "invoice" => "TAX INVOICE",
            "refund-receipt" => "REFUND RECEIPT",
            "booking-confirmation" => "BOOKING CONFIRMATION",
            _ => "PAYMENT RECEIPT"
        };
        var docNumber = payment.ReceiptNumber ?? $"{normalizedType.ToUpperInvariant()}-{payment.Id.ToString("N")[..8]}";
        var pdfBytes = _receiptPdf.GenerateBrandedDocumentPdf(new PdfDocumentData(
            DocumentType: label,
            DocumentNumber: docNumber,
            OrganizationName: orgName,
            CustomerName: payment.TravellerName ?? payment.MemberName ?? "V4Journey Customer",
            CustomerPhone: null,
            CustomerEmail: null,
            TripCode: payment.TripCode ?? "-",
            TripName: payment.TripName ?? payment.PaymentType,
            Description: payment.Notes ?? payment.PaymentType,
            Currency: "INR",
            Subtotal: payment.Amount,
            TaxAmount: 0,
            TotalAmount: payment.Amount,
            PaidAmount: payment.Status == PaymentStatus.Refunded ? 0 : Math.Max(0, payment.Amount - payment.Balance),
            BalanceAmount: payment.Balance,
            StatusLabel: payment.Status.ToString(),
            IssuedAtUtc: payment.PaymentDate));
        return File(pdfBytes, "application/pdf", _signedUrlService.SanitizeFileName($"{normalizedType}_{docNumber}"));
    }

    [HttpPost("bookings/{bookingPaymentId:guid}/refund")]
    [Authorize(Policy = "AgencySettings")]
    public async Task<IActionResult> InitiateBookingRefund(Guid bookingPaymentId, [FromBody] InitiateRefundRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var payment = await _context.BookingPayments
            .FirstOrDefaultAsync(p => p.Id == bookingPaymentId && p.TenantId == tenantId);
        if (payment == null)
        {
            return NotFound(new { message = "Booking payment not found." });
        }
        if (payment.Status != BookingPaymentStatus.Confirmed &&
            payment.Status != BookingPaymentStatus.PartiallyRefunded &&
            payment.Status != BookingPaymentStatus.RefundFailed)
        {
            return BadRequest(new { message = $"Refund cannot be initiated for payment status '{payment.Status}'." });
        }

        var refundableBalance = Math.Max(0, payment.Amount - payment.RefundedAmount);
        var refundAmount = request.Amount.HasValue ? Math.Round(request.Amount.Value, 2, MidpointRounding.AwayFromZero) : refundableBalance;
        if (refundAmount <= 0 || refundAmount > refundableBalance)
        {
            return BadRequest(new { message = $"Refund amount must be between 0.01 and {refundableBalance:0.00}." });
        }

        var idempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey)
            ? $"refund:{payment.Id:N}:{refundAmount:0.00}"
            : request.IdempotencyKey.Trim();
        var existingRefund = await _context.BookingRefunds
            .FirstOrDefaultAsync(r => r.TenantId == tenantId && r.IdempotencyKey == idempotencyKey);
        if (existingRefund != null)
        {
            return Ok(existingRefund);
        }

        var keyId = _configuration["Payments:Razorpay:KeyId"];
        var keySecret = _configuration["Payments:Razorpay:KeySecret"];
        if (string.IsNullOrWhiteSpace(keyId) ||
            string.IsNullOrWhiteSpace(keySecret) ||
            string.IsNullOrWhiteSpace(payment.ProviderTransactionId))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new { message = "Razorpay credentials or provider transaction ID are not configured. Refund was not marked completed." });
        }

        var amountMinor = decimal.ToInt64(decimal.Round(refundAmount * 100, MidpointRounding.AwayFromZero));
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue(
                "Basic",
                Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes($"{keyId}:{keySecret}")));
        var bodyJson = System.Text.Json.JsonSerializer.Serialize(new
        {
            amount = amountMinor,
            notes = new { reason = request.Reason ?? "Operator-initiated refund", bookingId = payment.BookingRequestId.ToString() }
        });

        using var response = await client.PostAsync(
            $"https://api.razorpay.com/v1/payments/{Uri.EscapeDataString(payment.ProviderTransactionId)}/refund",
            new StringContent(bodyJson, System.Text.Encoding.UTF8, "application/json"));
        var responseBody = await response.Content.ReadAsStringAsync();

        var refundRecord = new BookingRefund
        {
            TenantId = tenantId,
            BookingPaymentId = payment.Id,
            BookingRequestId = payment.BookingRequestId,
            TripId = payment.TripId,
            Provider = "Razorpay",
            IdempotencyKey = idempotencyKey,
            Amount = refundAmount,
            Currency = payment.Currency,
            RefundType = refundAmount >= refundableBalance ? "Full" : "Partial",
            Reason = request.Reason,
            Status = response.IsSuccessStatusCode ? "Pending" : "Failed",
            FailureReason = response.IsSuccessStatusCode ? null : "Provider rejected refund initiation.",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        if (response.IsSuccessStatusCode)
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(responseBody);
                if (doc.RootElement.TryGetProperty("id", out var idEl))
                {
                    refundRecord.ProviderRefundId = idEl.GetString();
                }
            }
            catch { }
            payment.Status = BookingPaymentStatus.RefundPending;
            payment.UpdatedAt = DateTime.UtcNow;
        }

        _context.BookingRefunds.Add(refundRecord);
        await _context.SaveChangesAsync();
        await _auditLog.LogAsync("RefundInitiated", "BookingPayment", payment.Id,
            $"Initiated {refundRecord.RefundType} refund of {refundAmount:0.00} {payment.Currency} (status: {refundRecord.Status}).");

        if (!response.IsSuccessStatusCode)
        {
            return StatusCode(StatusCodes.Status502BadGateway, refundRecord);
        }
        return Ok(refundRecord);
    }

    [HttpGet("reconciliation")]
    [Authorize(Policy = "AgencyRead")]
    public async Task<ActionResult<ReconciliationSummaryDto>> GetReconciliationSummary()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var bookingPayments = await _context.BookingPayments.AsNoTracking().ToListAsync();
        var refunds = await _context.BookingRefunds.AsNoTracking().ToListAsync();
        var webhooks = await _context.PaymentWebhookEvents.AsNoTracking()
            .Where(w => w.TenantId == tenantId)
            .ToListAsync();

        var captured = bookingPayments
            .Where(p => p.Status is BookingPaymentStatus.Confirmed or BookingPaymentStatus.PartiallyRefunded or BookingPaymentStatus.Refunded or BookingPaymentStatus.RefundPending or BookingPaymentStatus.RefundFailed)
            .Sum(p => p.Amount);
        var refunded = bookingPayments.Sum(p => p.RefundedAmount);

        return Ok(new ReconciliationSummaryDto(
            TotalBookingPayments: bookingPayments.Count,
            ConfirmedPayments: bookingPayments.Count(p => p.Status == BookingPaymentStatus.Confirmed),
            PendingPayments: bookingPayments.Count(p => p.Status is BookingPaymentStatus.Pending or BookingPaymentStatus.PaymentInitiated),
            FailedOrCancelledPayments: bookingPayments.Count(p => p.Status is BookingPaymentStatus.PaymentFailed or BookingPaymentStatus.PaymentCancelled),
            RefundedOrPartialPayments: bookingPayments.Count(p => p.Status is BookingPaymentStatus.PartiallyRefunded or BookingPaymentStatus.Refunded),
            TotalCapturedAmount: captured,
            TotalRefundedAmount: refunded,
            NetSettledAmount: Math.Max(0, captured - refunded),
            WebhookEventsProcessed: webhooks.Count(w => w.Status == "Processed"),
            WebhookEventsDuplicate: webhooks.Sum(w => Math.Max(0, w.AttemptCount - 1)),
            WebhookEventsFailed: webhooks.Count(w => w.Status == "Failed"),
            RefundsPending: refunds.Count(r => r.Status == "Pending"),
            RefundsFailed: refunds.Count(r => r.Status == "Failed"),
            UnreconciledSeatOrWindowIssues: bookingPayments.Count(p => p.Status is BookingPaymentStatus.PaymentCapturedSeatUnavailable or BookingPaymentStatus.PaymentCapturedTripClosed)
        ));
    }

    [HttpGet("webhooks")]
    [Authorize(Policy = "AgencySettings")]
    public async Task<IActionResult> GetWebhookEvents()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var events = await _context.PaymentWebhookEvents.AsNoTracking()
            .Where(e => e.TenantId == tenantId)
            .OrderByDescending(e => e.ReceivedAt)
            .Take(100)
            .ToListAsync();
        return Ok(events);
    }

    [HttpGet("notifications")]
    [Authorize(Policy = "AgencySettings")]
    public async Task<IActionResult> GetNotificationLogs()
    {
        var logs = await _context.NotificationOutbox.AsNoTracking()
            .OrderByDescending(n => n.CreatedAt)
            .Take(100)
            .Select(n => new
            {
                n.Id,
                n.Channel,
                n.NotificationType,
                n.RecipientMasked,
                n.Subject,
                n.Status,
                n.AttemptCount,
                n.MaxAttempts,
                n.ProviderName,
                n.LastError,
                n.SentAt,
                n.CreatedAt
            })
            .ToListAsync();
        return Ok(logs);
    }

    [HttpPost]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<PaymentDto>> CreatePayment([FromBody] CreatePaymentRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        Enum.TryParse<PaymentMode>(request.PaymentMode, true, out var mode);
        Enum.TryParse<PaymentStatus>(request.Status, true, out var status);

        if (request.TripId.HasValue)
        {
            var tripExists = await _context.Trips.AnyAsync(t =>
                t.Id == request.TripId.Value && t.TenantId == tenantId);
            if (!tripExists)
            {
                return NotFound(new { message = "Trip not found in this organization." });
            }
        }

        if (request.MemberId.HasValue)
        {
            var memberExists = await _context.Members.AnyAsync(m =>
                m.Id == request.MemberId.Value && m.TenantId == tenantId);
            if (!memberExists)
            {
                return NotFound(new { message = "Team member not found in this organization." });
            }
        }

        if (request.Amount <= 0)
        {
            return BadRequest(new { message = "Payment amount must be greater than zero." });
        }

        var count = await _context.Payments.CountAsync() + 1;
        var receipt = $"REC-{DateTime.UtcNow.Year}{count:D4}";

        var payment = new Payment
        {
            TenantId = tenantId,
            TripId = request.TripId,
            TripCode = request.TripCode,
            TripName = request.TripName,
            MemberId = request.MemberId,
            MemberName = request.MemberName,
            Amount = request.Amount,
            Balance = request.Balance,
            PaymentMode = mode,
            Status = status,
            PaymentDate = request.PaymentDate != default ? request.PaymentDate : DateTime.UtcNow,
            WorkingPeriod = request.WorkingPeriod,
            DaysCount = request.DaysCount,
            ReceiptNumber = receipt,
            Notes = request.Notes
        };

        _context.Payments.Add(payment);
        await _context.SaveChangesAsync();
        await _auditLog.LogAsync(
            "Create",
            "Payment",
            payment.Id,
            $"Created {payment.PaymentType} payment {payment.ReceiptNumber} for amount {payment.Amount:0.00}");

        return Ok(new PaymentDto(
            payment.Id,
            payment.TripId,
            payment.TripCode,
            payment.TripName,
            payment.MemberId,
            payment.MemberName,
            payment.Amount,
            payment.Balance,
            payment.PaymentMode.ToString(),
            payment.Status.ToString(),
            payment.PaymentDate,
            payment.WorkingPeriod,
            payment.DaysCount,
            payment.ReceiptNumber,
            payment.Notes
        ));
    }
}

