using TravelSaas.Api.Domain.Enums;

namespace TravelSaas.Api.DTOs;

public record TripListDto(
    Guid Id,
    string TripCode,
    string Name,
    string? Category,
    string Location,
    string TripPeriod,
    string Days,
    string LastBookingDate,
    string TripStatus,
    int TotalSeats,
    int AvailableSeats,
    int BookedSeats,
    decimal AdultPrice,
    decimal ChildPrice,
    bool IsPublished,
    string? PublicSlug,
    bool IsUnlimitedSeats = false,
    bool AllowTokenPayment = false,
    decimal? TokenAmount = null,
    string? PrimaryColor = null
);

public record TripDetailDto(
    Guid Id,
    string TripCode,
    string Name,
    string? Description,
    string? ThumbnailUrl,
    string Category,
    string Origin,
    string Destination,
    string? Via,
    DateTime StartDateTime,
    DateTime EndDateTime,
    string Duration,
    int TotalSeats,
    int BookedSeats,
    int AvailableSeats,
    string FoodInfo,
    string PickupDrop,
    decimal AdultPrice,
    decimal AdultSpends,
    decimal AdultMargin,
    decimal ChildPrice,
    decimal ChildSpends,
    decimal ChildMargin,
    decimal TotalIncome,
    decimal TotalExpenses,
    decimal TotalProfit,
    string Status,
    bool IsPublished,
    string? PublicSlug,
    DateTime? PublishedAt,
    DateTime CreatedAt,
    string CustomFieldsJson,
    List<TripItineraryDayDto> Days,
    List<TripScheduleDto> Schedules,
    List<TripTravellerDto> Travellers,
    List<TripTeamMemberDto> TeamMembers,
    List<TripResourceDto> Resources,
    List<Guid> AssignedTeamMemberIds,
    List<Guid> AssignedResourceIds,
    DateTime? LastBookingDate = null,
    List<BookingRequestDto>? BookingRequests = null,
    List<TripExpenseDto>? Expenses = null,
    decimal ActualCollected = 0,
    decimal ActualExpenses = 0,
    decimal ActualProfit = 0,
    bool IsUnlimitedSeats = false,
    List<TripRoutePointDto>? RoutePoints = null,
    bool AllowTokenPayment = false,
    decimal? TokenAmount = null,
    string? PrimaryColor = null
);

public record TripRoutePointDto(
    Guid Id,
    string PointType,
    string Name,
    string? Address,
    string? PlaceId,
    double? Latitude,
    double? Longitude,
    int SortOrder
);

public record TripItineraryDayDto(
    Guid Id,
    int DayNumber,
    string Title,
    DateTime DayDate,
    List<TripScheduleDto> Schedules
);

public record TripScheduleDto(
    Guid Id,
    Guid? DayId,
    int DayNumber,
    DateTime DayDate,
    string TimeString,
    string Activity,
    string? Description,
    string? Origin,
    string? Destination,
    string ActivityType,
    string Status,
    string? AssignedPersonResource,
    string? Notes,
    string? Location,
    int SortOrder = 0
);

public record TripTravellerDto(
    Guid Id,
    string TravellerName,
    int Age,
    string Gender,
    string AgeGender,
    string Contact,
    string Type,
    string? PickupLocation,
    string? DropLocation,
    string PaymentStatus,
    decimal PaidAmount,
    decimal BalanceAmount,
    string FoodInfo,
    string CustomFieldsJson,
    string PricingTier = "Adult",
    string BookingStatus = "Confirmed",
    decimal TotalAmount = 0,
    string? Notes = null,
    Guid? BookingRequestId = null,
    string BookedBy = "You",
    DateTime? CreatedAt = null
);

public record TripTeamMemberDto(
    Guid Id,
    Guid MemberId,
    string MemberCode,
    string Name,
    string Contact,
    string Role,
    string AgeGender,
    string? LicenseNo,
    string WorkType,
    string FoodInfo
);

public record TripResourceDto(
    Guid Id,
    Guid ResourceId,
    string ResourceCode,
    string Name,
    string ResourceType,
    string Ownership,
    string? Notes,
    int DayNumber = 1,
    DateTime? AllocationDate = null,
    string? TimeString = null,
    string? PartnerName = null,
    string? ContactNo = null
);

public record CreateTripRequest(
    string? TripCode,
    string Name,
    string? Description,
    string? ThumbnailUrl,
    string? Category,
    string? Origin,
    string? Destination,
    string? Via,
    DateTime StartDateTime,
    DateTime EndDateTime,
    string? Duration,
    int TotalSeats,
    string? FoodInfo,
    string? PickupDrop,
    decimal AdultPrice,
    decimal AdultSpends,
    decimal AdultMargin,
    decimal ChildPrice,
    decimal ChildSpends,
    decimal ChildMargin,
    string? Status,
    string? CustomFieldsJson,
    List<Guid>? AssignedMemberIds,
    List<Guid>? AssignedResourceIds,
    List<CreateDayItemRequest>? Days,
    List<CreateScheduleItemRequest>? Schedules,
    DateTime? LastBookingDate = null,
    bool IsUnlimitedSeats = false,
    List<CreateRoutePointRequest>? RoutePoints = null,
    bool AllowTokenPayment = false,
    decimal? TokenAmount = null,
    string? PrimaryColor = null
);

public record CreateRoutePointRequest(
    Guid? Id,
    string PointType,
    string Name,
    string? Address,
    string? PlaceId,
    double? Latitude,
    double? Longitude,
    int SortOrder
);

public record CreateDayItemRequest(
    Guid? Id,
    int DayNumber,
    string? Title,
    DateTime? DayDate
);

public record CreateScheduleItemRequest(
    Guid? Id,
    Guid? DayId,
    int DayNumber,
    DateTime? DayDate,
    string? TimeString,
    string? Time,
    string? Activity,
    string? ActivityTitle,
    string? Description,
    string? Origin,
    string? Destination,
    string? ActivityType,
    string? Status,
    string? AssignedPersonResource,
    string? Notes,
    string? Location,
    int? SortOrder = null
);

public record ScheduleOrderItem(Guid ScheduleId, int SortOrder);

public record ReorderSchedulesRequest(List<ScheduleOrderItem> Items);

public record AddTravellerRequest(
    string TravellerName,
    int? Age,
    string? Gender,
    string? Contact,
    string? Type,
    string? PickupLocation,
    string? DropLocation,
    string? PaymentStatus,
    decimal? PaidAmount,
    decimal? BalanceAmount,
    string? FoodInfo,
    string? CustomFieldsJson,
    string? PricingTier = "Adult",
    string? Notes = null,
    string? PaymentMode = "Online",
    DateTime? DateOfBirth = null
);

public record BookingPassengerInput(
    string FullName,
    DateTime DateOfBirth,
    string FoodPreference
);

public record BookingPassengerDto(
    Guid Id,
    string FullName,
    DateTime DateOfBirth,
    string FoodPreference,
    string PricingTier,
    int Age
);

public record BookingRequestDto(
    Guid Id,
    Guid TripId,
    string CustomerName,
    string Phone,
    string? Email,
    int AdultCount,
    int ChildCount,
    int TotalRequestedSeats,
    string? PickupLocation,
    string FoodPreference,
    string? Notes,
    string Status,
    DateTime CreatedAt,
    DateTime? ReviewedAt,
    int VegCount = 0,
    int NonVegCount = 0,
    string? PickupPlaceId = null,
    string? PickupPlaceName = null,
    string? PickupAddress = null,
    double? PickupLat = null,
    double? PickupLng = null,
    string? DropLocation = null,
    string? DropPlaceId = null,
    string? DropPlaceName = null,
    string? DropAddress = null,
    double? DropLat = null,
    double? DropLng = null,
    List<BookingPassengerDto>? Passengers = null,
    string PaymentStatus = "Pending",
    decimal TotalAmount = 0,
    decimal PaidAmount = 0,
    string? PaymentReference = null
);

public record CreatePublicBookingRequest(
    string CustomerName,
    string Phone,
    string? Email,
    int AdultCount,
    int ChildCount,
    string? PickupLocation,
    string? FoodPreference,
    string? Notes,
    List<BookingPassengerInput>? Passengers = null,
    string? PickupPlaceId = null,
    string? PickupPlaceName = null,
    string? PickupAddress = null,
    double? PickupLat = null,
    double? PickupLng = null,
    string? DropLocation = null,
    string? DropPlaceId = null,
    string? DropPlaceName = null,
    string? DropAddress = null,
    double? DropLat = null,
    double? DropLng = null,
    string? IdempotencyKey = null
);

public record InitiatePublicPaymentRequest(
    Guid BookingId,
    string? IdempotencyKey = null,
    string? PaymentType = "Full"
);

public record InitiatePublicPaymentResponse(
    Guid BookingId,
    Guid PaymentId,
    string Status,
    string Provider,
    string? CheckoutUrl,
    string? ExternalReference,
    decimal Amount,
    string Currency,
    string? Message,
    string? KeyId = null
);

public record AssignResourceSlotRequest(
    Guid ResourceId,
    int DayNumber = 1,
    DateTime? AllocationDate = null,
    string? TimeString = null,
    string? Notes = null
);

public record ResourceConflictDto(
    bool HasConflict,
    string? ConflictingTripCode,
    string? ConflictingTripName,
    DateTime? StartDate,
    DateTime? EndDate,
    string? Message
);

public record TripExpenseDto(
    Guid Id,
    Guid TripId,
    string Category,
    string Title,
    decimal Amount,
    DateTime ExpenseDate,
    string? VendorOrPayee,
    string? Notes
);

public record CreateTripExpenseRequest(
    string Category,
    string Title,
    decimal Amount,
    DateTime? ExpenseDate,
    string? VendorOrPayee,
    string? Notes
);

public record RecordTravellerPaymentRequest(
    decimal Amount,
    string PaymentMode,
    string? Notes
);

public record UpdateTripStatusRequest(string Status);

// Strict Public Trip DTO: Excludes internal financials, private traveller data, and internal team details!
public record PublicTripDto(
    string TripCode,
    string Name,
    string? Description,
    string? ThumbnailUrl,
    string Category,
    string Origin,
    string Destination,
    string? Via,
    DateTime StartDateTime,
    DateTime EndDateTime,
    string Duration,
    int TotalSeats,
    int AvailableSeats,
    string FoodInfo,
    string PickupDrop,
    decimal AdultPrice,
    decimal ChildPrice,
    string CompanyName,
    string? CompanyLogo,
    List<PublicTripScheduleDto> Itinerary,
    DateTime? LastBookingDate = null,
    string Status = "Upcoming",
    bool IsBookingOpen = true,
    string? BookingCutoffReason = null,
    bool IsUnlimitedSeats = false,
    List<PublicRoutePointDto>? RoutePoints = null,
    bool AllowTokenPayment = false,
    decimal? TokenAmount = null,
    string? PrimaryColor = null
);

public record PublicRoutePointDto(
    string PointType,
    string Name,
    string? Address,
    string? PlaceId,
    double? Latitude,
    double? Longitude,
    int SortOrder
);

public record PublicTripScheduleDto(
    int DayNumber,
    DateTime DayDate,
    string TimeString,
    string Activity,
    string? Location,
    string ActivityType = "Sightseeing"
);
