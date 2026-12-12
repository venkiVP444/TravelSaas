namespace TravelSaas.Api.DTOs;

public record PaymentDto(
    Guid Id,
    Guid? TripId,
    string? TripCode,
    string? TripName,
    Guid? MemberId,
    string? MemberName,
    decimal Amount,
    decimal Balance,
    string PaymentMode,
    string Status,
    DateTime PaymentDate,
    string? WorkingPeriod,
    string? DaysCount,
    string? ReceiptNumber,
    string? Notes,
    string PaymentType = "TeamPayout",
    Guid? TravellerId = null,
    string? TravellerName = null
);

public record CreatePaymentRequest(
    Guid? TripId,
    string? TripCode,
    string? TripName,
    Guid? MemberId,
    string? MemberName,
    decimal Amount,
    decimal Balance,
    string PaymentMode,
    string Status,
    DateTime PaymentDate,
    string? WorkingPeriod,
    string? DaysCount,
    string? Notes
);

public record VerifyRazorpayPaymentRequest(
    Guid BookingId,
    string RazorpayOrderId,
    string RazorpayPaymentId,
    string RazorpaySignature
);

public record InitiateRefundRequest(
    decimal? Amount,
    string? Reason,
    string? IdempotencyKey
);

public record ReconciliationSummaryDto(
    int TotalBookingPayments,
    int ConfirmedPayments,
    int PendingPayments,
    int FailedOrCancelledPayments,
    int RefundedOrPartialPayments,
    decimal TotalCapturedAmount,
    decimal TotalRefundedAmount,
    decimal NetSettledAmount,
    int WebhookEventsProcessed,
    int WebhookEventsDuplicate,
    int WebhookEventsFailed,
    int RefundsPending,
    int RefundsFailed,
    int UnreconciledSeatOrWindowIssues
);

public record SignedDocumentUrlDto(
    string DocumentType,
    Guid DocumentId,
    string Url,
    DateTimeOffset ExpiresAtUtc
);

