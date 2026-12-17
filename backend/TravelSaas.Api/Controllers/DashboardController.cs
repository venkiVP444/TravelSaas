using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Enums;
using TravelSaas.Api.DTOs;

namespace TravelSaas.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _context;

    public DashboardController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("stats")]
    public async Task<ActionResult<DashboardStatsDto>> GetStats()
    {
        var totalTrips = await _context.Trips.CountAsync(t => t.Status != TripStatus.Archived);
        var now = DateTime.UtcNow;
        var upcomingTrips = await _context.Trips.CountAsync(t =>
            (t.Status == TripStatus.Upcoming || t.Status == TripStatus.Active) &&
            t.StartDateTime > now);
        
        // Sum revenue from adult and child bookings
        var totalRevenue = await _context.Trips
            .Where(t => t.Status != TripStatus.Archived && t.Status != TripStatus.Canceled)
            .SumAsync(t => (t.BookedSeats * t.AdultPrice));

        var totalTravellers = await _context.Trips
            .Where(t => t.Status != TripStatus.Archived)
            .SumAsync(t => t.BookedSeats);

        var activeResources = await _context.Resources.CountAsync(r => r.Status == ResourceStatus.InTrip || r.Status == ResourceStatus.Available);
        var totalTeamMembers = await _context.Members.CountAsync();

        var activeTrips = await _context.Trips.CountAsync(t => t.Status == TripStatus.Active);
        var pendingBookings = await _context.BookingRequests.CountAsync(b => b.Status == BookingRequestStatus.Pending);
        var outstandingBalances = await _context.TripMembers
            .Where(m => m.BookingStatus != "Cancelled")
            .SumAsync(m => m.BalanceAmount);
        var confirmedBookingValue = await _context.TripMembers
            .Where(m => m.BookingStatus == "Confirmed")
            .SumAsync(m => m.TotalAmount);
        var actualCollected = await _context.Payments
            .Where(p => p.Status == PaymentStatus.Paid && p.PaymentType == "TravellerPayment")
            .SumAsync(p => p.Amount);
        var actualExpenses = await _context.TripExpenses
            .SumAsync(e => e.Amount);
        var actualProfit = actualCollected - actualExpenses;

        var recentLogs = await _context.ActivityLogs
            .OrderByDescending(l => l.Timestamp)
            .Take(10)
            .Select(l => new RecentActivityDto(l.Id, l.UserName, l.Action, l.EntityType, l.Description, l.Timestamp))
            .ToListAsync();

        return Ok(new DashboardStatsDto(
            totalTrips,
            upcomingTrips,
            totalRevenue,
            totalTravellers,
            activeResources,
            totalTeamMembers,
            recentLogs,
            activeTrips,
            pendingBookings,
            outstandingBalances,
            totalRevenue,
            confirmedBookingValue,
            actualCollected,
            actualExpenses,
            actualProfit
        ));
    }
}
