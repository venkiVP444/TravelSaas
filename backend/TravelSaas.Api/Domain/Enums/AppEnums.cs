namespace TravelSaas.Api.Domain.Enums;

public enum TripStatus
{
    Draft,
    Upcoming,
    Active,
    Completed,
    Canceled,
    Archived
}

public enum OwnershipType
{
    Own,
    Partner
}

public enum ResourceStatus
{
    Available,
    InTrip,
    Maintenance,
    None
}

public enum MemberStatus
{
    Available,
    InTrip,
    OnLeave,
    OnCall,
    ExWorker
}

public enum PaymentStatus
{
    Pending,
    Partial,
    Paid,
    Refunded
}

public enum PaymentMode
{
    Online,
    Cash,
    UPI,
    BankTransfer,
    Card
}

public enum ScheduleStatus
{
    Scheduled,
    InProgress,
    Completed,
    Delayed
}

public enum BookingRequestStatus
{
    Pending,
    Confirmed,
    Rejected,
    Cancelled
}

public enum BookingPaymentStatus
{
    Pending,
    PaymentInitiated,
    PaymentSuccessful,
    PaymentFailed,
    PaymentCancelled,
    Confirmed,
    RefundPending,
    PartiallyRefunded,
    RefundFailed,
    Refunded,
    PaymentCapturedSeatUnavailable,
    PaymentCapturedTripClosed
}

public enum RoutePointType
{
    Pickup,
    Drop,
    Via
}

