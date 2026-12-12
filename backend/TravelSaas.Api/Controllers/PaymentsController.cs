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

    public PaymentsController(AppDbContext context, ITenantService tenantService, IAuditLogService auditLog, IReceiptPdfProvider receiptPdf)
    {
        _context = context;
        _tenantService = tenantService;
        _auditLog = auditLog;
        _receiptPdf = receiptPdf;
    }

    [HttpGet]
    public async Task<ActionResult<List<PaymentDto>>> GetPayments([FromQuery] Guid? memberId, [FromQuery] Guid? tripId, [FromQuery] string? paymentType)
    {
        var query = _context.Payments.AsQueryable();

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

        var customer = payment.TravellerName ??
                       payment.MemberName ??
                       "V4Journey Customer";
        var description = payment.TripName ??
                          payment.TripCode ??
                          payment.PaymentType;
        var pdf = _receiptPdf.GenerateReceiptPdf(
            payment.ReceiptNumber ?? $"REC-{payment.Id:N}",
            customer,
            description,
            payment.Amount,
            payment.PaymentDate);
        var fileName = $"Receipt_{payment.ReceiptNumber ?? payment.Id.ToString("N")}.pdf";
        return File(pdf, "application/pdf", fileName);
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

