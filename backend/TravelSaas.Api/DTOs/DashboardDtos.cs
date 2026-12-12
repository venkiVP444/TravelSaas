namespace TravelSaas.Api.DTOs;

public record DashboardStatsDto(
    int TotalTrips,
    int UpcomingTrips,
    decimal TotalRevenue,
    int TotalTravellers,
    int ActiveResources,
    int TotalTeamMembers,
    List<RecentActivityDto> RecentActivities,
    int ActiveTrips = 0,
    int PendingBookingRequests = 0,
    decimal OutstandingTravellerBalances = 0,
    decimal EstimatedRevenue = 0,
    decimal ConfirmedBookingValue = 0,
    decimal ActualCollected = 0,
    decimal ActualExpenses = 0,
    decimal ActualProfit = 0
);

public record RecentActivityDto(
    Guid Id,
    string UserName,
    string Action,
    string EntityType,
    string Description,
    DateTime Timestamp
);

