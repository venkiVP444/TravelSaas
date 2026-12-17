using System.Text;
using System.Text.RegularExpressions;
using System.Data;
using Npgsql;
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
public class TripsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ITenantService _tenantService;

    public TripsController(AppDbContext context, ITenantService tenantService)
    {
        _context = context;
        _tenantService = tenantService;
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<TripListDto>>> GetTrips(
        [FromQuery] string? status,
        [FromQuery] string? tripId,
        [FromQuery] string? tripName,
        [FromQuery] string? route,
        [FromQuery] string? category,
        [FromQuery] string? search,
        [FromQuery] string? startDateOp = null,
        [FromQuery] DateTime? startDate = null,
        [FromQuery] string? lastBookingDateOp = null,
        [FromQuery] DateTime? lastBookingDate = null,
        [FromQuery] string? seatsOp = null,
        [FromQuery] int? seats = null,
        [FromQuery] string? amountOp = null,
        [FromQuery] decimal? amount = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] bool sortDesc = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var query = _context.Trips.Where(t => t.TenantId == tenantId);

        // Status filter
        if (!string.IsNullOrWhiteSpace(status) && status.ToLower() != "all")
        {
            if (Enum.TryParse<TripStatus>(status, true, out var parsedStatus))
            {
                query = query.Where(t => t.Status == parsedStatus);
            }
        }

        // Trip ID filter
        if (!string.IsNullOrWhiteSpace(tripId))
        {
            query = query.Where(t => t.TripCode.ToLower().Contains(tripId.ToLower()));
        }

        // Trip Name filter
        if (!string.IsNullOrWhiteSpace(tripName))
        {
            query = query.Where(t => t.Name.ToLower().Contains(tripName.ToLower()));
        }

        // Category filter
        if (!string.IsNullOrWhiteSpace(category) && category.ToLower() != "all")
        {
            query = query.Where(t => t.Category.ToLower() == category.ToLower());
        }

        // Route filter (Origin or Destination contains)
        if (!string.IsNullOrWhiteSpace(route))
        {
            var r = route.Trim().ToLower();
            query = query.Where(t => t.Origin.ToLower().Contains(r) || t.Destination.ToLower().Contains(r));
        }

        // Trip Period (StartDateTime) filter
        if (startDate.HasValue)
        {
            var dStart = DateTime.SpecifyKind(startDate.Value.Date, DateTimeKind.Utc);
            var dEnd = dStart.AddDays(1);
            query = (startDateOp?.ToLower()) switch
            {
                "before" => query.Where(t => t.StartDateTime < dStart),
                "after" => query.Where(t => t.StartDateTime >= dEnd),
                _ => query.Where(t => t.StartDateTime >= dStart && t.StartDateTime < dEnd)
            };
        }

        // Last Booking Date filter
        if (lastBookingDate.HasValue)
        {
            var lbStart = DateTime.SpecifyKind(lastBookingDate.Value.Date, DateTimeKind.Utc);
            var lbEnd = lbStart.AddDays(1);
            query = (lastBookingDateOp?.ToLower()) switch
            {
                "before" => query.Where(t => (t.LastBookingDate ?? t.StartDateTime.AddDays(-1)) < lbStart),
                "after" => query.Where(t => (t.LastBookingDate ?? t.StartDateTime.AddDays(-1)) >= lbEnd),
                _ => query.Where(t => (t.LastBookingDate ?? t.StartDateTime.AddDays(-1)) >= lbStart && (t.LastBookingDate ?? t.StartDateTime.AddDays(-1)) < lbEnd)
            };
        }

        // Seats filter
        if (seats.HasValue)
        {
            var sVal = seats.Value;
            query = (seatsOp?.ToLower()) switch
            {
                "lt" => query.Where(t => t.TotalSeats < sVal),
                "eq" => query.Where(t => t.TotalSeats == sVal),
                _ => query.Where(t => t.TotalSeats > sVal)
            };
        }

        // Amount (AdultPrice) filter
        if (amount.HasValue)
        {
            var aVal = amount.Value;
            query = (amountOp?.ToLower()) switch
            {
                "lt" => query.Where(t => t.AdultPrice < aVal),
                "eq" => query.Where(t => t.AdultPrice == aVal),
                _ => query.Where(t => t.AdultPrice > aVal)
            };
        }

        // Universal Search
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.ToLower();
            query = query.Where(t =>
                t.Name.ToLower().Contains(s) ||
                t.TripCode.ToLower().Contains(s) ||
                t.Origin.ToLower().Contains(s) ||
                t.Destination.ToLower().Contains(s) ||
                t.Category.ToLower().Contains(s)
            );
        }

        var totalCount = await query.CountAsync();

        IOrderedQueryable<Trip> orderedQuery = (sortBy?.ToLower()) switch
        {
            "tripcode" => sortDesc ? query.OrderByDescending(t => t.TripCode) : query.OrderBy(t => t.TripCode),
            "name" => sortDesc ? query.OrderByDescending(t => t.Name) : query.OrderBy(t => t.Name),
            "category" => sortDesc ? query.OrderByDescending(t => t.Category) : query.OrderBy(t => t.Category),
            "startdate" => sortDesc ? query.OrderByDescending(t => t.StartDateTime) : query.OrderBy(t => t.StartDateTime),
            "enddate" => sortDesc ? query.OrderByDescending(t => t.EndDateTime) : query.OrderBy(t => t.EndDateTime),
            "lastbookingdate" => sortDesc
                ? query.OrderByDescending(t => t.LastBookingDate ?? t.StartDateTime.AddDays(-1))
                : query.OrderBy(t => t.LastBookingDate ?? t.StartDateTime.AddDays(-1)),
            "status" => sortDesc ? query.OrderByDescending(t => t.Status) : query.OrderBy(t => t.Status),
            "totalseats" => sortDesc ? query.OrderByDescending(t => t.TotalSeats) : query.OrderBy(t => t.TotalSeats),
            "adultprice" => sortDesc ? query.OrderByDescending(t => t.AdultPrice) : query.OrderBy(t => t.AdultPrice),
            "createdat" => sortDesc ? query.OrderByDescending(t => t.CreatedAt) : query.OrderBy(t => t.CreatedAt),
            _ => query
                .OrderBy(t =>
                    t.Status == TripStatus.Upcoming ? 0 :
                    t.Status == TripStatus.Active ? 1 :
                    t.Status == TripStatus.Draft ? 2 :
                    t.Status == TripStatus.Completed ? 3 :
                    t.Status == TripStatus.Canceled ? 4 : 5)
                .ThenBy(t => t.StartDateTime)
        };

        var items = await orderedQuery
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(t => new TripListDto(
                t.Id,
                t.TripCode,
                t.Name,
                t.Category,
                $"{t.Origin} - {t.Destination}",
                $"{t.StartDateTime:dd MMM yyyy} - {t.EndDateTime:dd MMM yyyy}",
                t.Duration,
                (t.LastBookingDate ?? t.StartDateTime.AddDays(-1)).ToString("dd MMM yyyy"),
                t.Status.ToString(),
                t.TotalSeats,
                Math.Max(0, t.TotalSeats - t.BookedSeats),
                t.BookedSeats,
                t.AdultPrice,
                t.ChildPrice,
                t.IsPublished,
                t.PublicSlug,
                t.IsUnlimitedSeats,
                t.AllowTokenPayment,
                t.TokenAmount
            ))
            .ToListAsync();

        var totalPages = (int)Math.Ceiling(totalCount / (double)pageSize);
        return Ok(new PagedResult<TripListDto>(items, totalCount, page, pageSize, totalPages));
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<TripDetailDto>> GetTripById(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips
            .Include(t => t.Days)
                .ThenInclude(d => d.Schedules)
            .Include(t => t.Schedules)
            .Include(t => t.Travellers)
            .Include(t => t.TeamAssignments)
                .ThenInclude(ta => ta.Member)
            .Include(t => t.ResourceAssignments)
                .ThenInclude(ra => ra.Resource)
                    .ThenInclude(r => r!.ResourceType)
            .Include(t => t.BookingRequests)
                .ThenInclude(b => b.Passengers)
            .Include(t => t.Expenses)
            .Include(t => t.RoutePoints)
            .FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);

        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var availableSeats = trip.IsUnlimitedSeats ? 999999 : Math.Max(0, trip.TotalSeats - trip.BookedSeats);
        var actualCollected = trip.Travellers.Where(tr => tr.BookingStatus != "Cancelled").Sum(tr => tr.PaidAmount);
        var actualExpenses = trip.Expenses.Sum(e => e.Amount);
        var actualProfit = actualCollected - actualExpenses;
        var totalIncome = actualCollected > 0 ? actualCollected : (trip.BookedSeats * trip.AdultPrice);
        var totalExpenses = actualExpenses > 0 ? actualExpenses : (trip.BookedSeats * trip.AdultSpends);
        var totalProfit = totalIncome - totalExpenses;

        // Build Itinerary Days with schedules
        var dayDtos = new List<TripItineraryDayDto>();
        if (trip.Days != null && trip.Days.Any())
        {
            dayDtos = trip.Days
                .OrderBy(d => d.DayNumber)
                .Select(d => new TripItineraryDayDto(
                    d.Id,
                    d.DayNumber,
                    d.Title,
                    d.DayDate,
                    d.Schedules.OrderBy(s => s.SortOrder).ThenBy(s => s.Id).Select(s => new TripScheduleDto(
                        s.Id,
                        s.DayId,
                        s.DayNumber,
                        s.DayDate,
                        s.TimeString,
                        s.Activity,
                        s.Description,
                        s.Origin,
                        s.Destination,
                        s.ActivityType,
                        s.Status.ToString(),
                        s.AssignedPersonResource,
                        s.Notes,
                        s.Location,
                        s.SortOrder
                    )).ToList()
                ))
                .ToList();
        }
        else if (trip.Schedules != null && trip.Schedules.Any())
        {
            // Backward-compatible grouping if days table wasn't previously populated
            var grouped = trip.Schedules
                .GroupBy(s => s.DayNumber)
                .OrderBy(g => g.Key);

            foreach (var g in grouped)
            {
                var first = g.First();
                dayDtos.Add(new TripItineraryDayDto(
                    Guid.NewGuid(),
                    g.Key,
                    $"Day {g.Key}",
                    first.DayDate,
                    g.OrderBy(s => s.SortOrder).ThenBy(s => s.Id).Select(s => new TripScheduleDto(
                        s.Id,
                        s.DayId,
                        s.DayNumber,
                        s.DayDate,
                        s.TimeString,
                        s.Activity,
                        s.Description,
                        s.Origin,
                        s.Destination,
                        s.ActivityType,
                        s.Status.ToString(),
                        s.AssignedPersonResource,
                        s.Notes,
                        s.Location,
                        s.SortOrder
                    )).ToList()
                ));
            }
        }

        var allSchedules = (trip.Schedules ?? Enumerable.Empty<TripItinerarySchedule>())
            .OrderBy(s => s.DayNumber)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .Select(s => new TripScheduleDto(
                s.Id,
                s.DayId,
                s.DayNumber,
                s.DayDate,
                s.TimeString,
                s.Activity,
                s.Description,
                s.Origin,
                s.Destination,
                s.ActivityType,
                s.Status.ToString(),
                s.AssignedPersonResource,
                s.Notes,
                s.Location,
                s.SortOrder
            ))
            .ToList();

        var existingBookingIds = trip.Travellers
            .Where(tr => tr.BookingRequestId.HasValue)
            .Select(tr => tr.BookingRequestId!.Value)
            .ToHashSet();

        var bookingCreatedAtById = trip.BookingRequests.ToDictionary(b => b.Id, b => b.CreatedAt);

        var travellerDtos = trip.Travellers
            .OrderBy(tr => tr.Type == "Main" ? 0 : 1)
            .Select(tr => new TripTravellerDto(
                tr.Id,
                tr.TravellerName,
                tr.Age,
                tr.Gender,
                tr.AgeGender,
                tr.Contact,
                tr.Type,
                tr.PickupLocation,
                tr.DropLocation,
                tr.PaymentStatus.ToString(),
                tr.PaidAmount,
                tr.BalanceAmount,
                tr.FoodInfo,
                tr.CustomFieldsJson ?? "{}",
                tr.PricingTier,
                tr.BookingStatus,
                tr.TotalAmount > 0 ? tr.TotalAmount : (tr.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice),
                tr.Notes,
                tr.BookingRequestId,
                tr.BookingRequestId.HasValue ? "Online" : (string.IsNullOrWhiteSpace(tr.BookedBy) ? "You" : tr.BookedBy),
                tr.CreatedAt != default
                    ? tr.CreatedAt
                    : (tr.BookingRequestId.HasValue && bookingCreatedAtById.TryGetValue(tr.BookingRequestId.Value, out var brAt) ? brAt : trip.CreatedAt)
            ))
            .ToList();

        // Include any legacy public booking requests created before TripMembers sync on submit
        foreach (var br in trip.BookingRequests.Where(b => !existingBookingIds.Contains(b.Id)))
        {
            var pickup = br.PickupAddress ?? br.PickupPlaceName ?? br.PickupLocation;
            var drop = br.DropAddress ?? br.DropPlaceName ?? br.DropLocation;
            if (br.Passengers.Any())
            {
                for (var i = 0; i < br.Passengers.Count; i++)
                {
                    var p = br.Passengers[i];
                    var age = Math.Max(0, DateTime.UtcNow.Year - p.DateOfBirth.Year - (DateTime.UtcNow.DayOfYear < p.DateOfBirth.DayOfYear ? 1 : 0));
                    var unitPrice = p.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice;
                    var isPaid = br.PaymentStatus == BookingPaymentStatus.Confirmed;
                    travellerDtos.Add(new TripTravellerDto(
                        p.Id,
                        p.FullName,
                        age,
                        "Unspecified",
                        $"{age} / Unspecified",
                        br.Phone,
                        i == 0 ? "Main" : "Sub",
                        pickup,
                        drop,
                        br.PaymentStatus.ToString(),
                        isPaid ? unitPrice : 0,
                        isPaid ? 0 : unitPrice,
                        p.FoodPreference,
                        "{}",
                        p.PricingTier,
                        br.Status.ToString(),
                        unitPrice,
                        br.Notes,
                        br.Id,
                        "Online",
                        br.CreatedAt
                    ));
                }
            }
            else
            {
                var isPaid = br.PaymentStatus == BookingPaymentStatus.Confirmed;
                for (var i = 0; i < br.AdultCount; i++)
                {
                    travellerDtos.Add(new TripTravellerDto(
                        Guid.NewGuid(),
                        i == 0 ? br.CustomerName : $"{br.CustomerName} (Adult {i + 1})",
                        30,
                        "Unspecified",
                        "30 / Unspecified",
                        br.Phone,
                        i == 0 ? "Main" : "Sub",
                        pickup,
                        drop,
                        br.PaymentStatus.ToString(),
                        isPaid ? trip.AdultPrice : 0,
                        isPaid ? 0 : trip.AdultPrice,
                        br.FoodPreference,
                        "{}",
                        "Adult",
                        br.Status.ToString(),
                        trip.AdultPrice,
                        br.Notes,
                        br.Id,
                        "Online",
                        br.CreatedAt
                    ));
                }
                for (var i = 0; i < br.ChildCount; i++)
                {
                    travellerDtos.Add(new TripTravellerDto(
                        Guid.NewGuid(),
                        $"{br.CustomerName} (Child {i + 1})",
                        10,
                        "Unspecified",
                        "10 / Unspecified",
                        br.Phone,
                        "Sub",
                        pickup,
                        drop,
                        br.PaymentStatus.ToString(),
                        isPaid ? trip.ChildPrice : 0,
                        isPaid ? 0 : trip.ChildPrice,
                        br.FoodPreference,
                        "{}",
                        "Child",
                        br.Status.ToString(),
                        trip.ChildPrice,
                        br.Notes,
                        br.Id,
                        "Online",
                        br.CreatedAt
                    ));
                }
            }
        }

        var teamDtos = trip.TeamAssignments
            .Where(ta => ta.Member != null)
            .Select(ta => new TripTeamMemberDto(
                ta.Id,
                ta.MemberId,
                ta.Member!.MemberCode,
                ta.Member.FullName,
                ta.Member.MobileNo,
                ta.AssignedRole,
                $"{ta.Member.Age} / {ta.Member.Gender}",
                ta.Member.LicenseNo,
                ta.Member.WorkType,
                ta.Member.FoodInfo
            ))
            .ToList();

        var resourceDtos = trip.ResourceAssignments
            .Where(ra => ra.Resource != null)
            .OrderBy(ra => ra.DayNumber)
            .Select(ra => new TripResourceDto(
                ra.Id,
                ra.ResourceId,
                ra.Resource!.Code,
                ra.Resource.Name,
                ra.Resource.ResourceType?.DisplayName ?? "Resource",
                ra.Resource.Ownership.ToString(),
                ra.Notes,
                ra.DayNumber,
                ra.AllocationDate,
                ra.TimeString,
                ra.Resource.PartnerName,
                ra.Resource.ContactNo
            ))
            .ToList();

        var bookingRequestDtos = trip.BookingRequests
            .OrderByDescending(b => b.CreatedAt)
            .Select(b =>
            {
                var paxDtos = b.Passengers.Select(p =>
                {
                    var age = Math.Max(0, DateTime.UtcNow.Year - p.DateOfBirth.Year - (DateTime.UtcNow.DayOfYear < p.DateOfBirth.DayOfYear ? 1 : 0));
                    return new BookingPassengerDto(p.Id, p.FullName, p.DateOfBirth, p.FoodPreference, p.PricingTier, age);
                }).ToList();
                var vegCount = paxDtos.Any() ? paxDtos.Count(p => p.FoodPreference == "Veg") : (b.FoodPreference == "Veg" ? (b.AdultCount + b.ChildCount) : 0);
                var nonVegCount = paxDtos.Any() ? paxDtos.Count(p => p.FoodPreference != "Veg") : (b.FoodPreference != "Veg" ? (b.AdultCount + b.ChildCount) : 0);
                return new BookingRequestDto(
                    b.Id,
                    b.TripId,
                    b.CustomerName,
                    b.Phone,
                    b.Email,
                    b.AdultCount,
                    b.ChildCount,
                    b.AdultCount + b.ChildCount,
                    b.PickupLocation,
                    b.FoodPreference,
                    b.Notes,
                    b.Status.ToString(),
                    b.CreatedAt,
                    b.ReviewedAt,
                    vegCount,
                    nonVegCount,
                    b.PickupPlaceId,
                    b.PickupPlaceName,
                    b.PickupAddress,
                    b.PickupLat,
                    b.PickupLng,
                    b.DropLocation,
                    b.DropPlaceId,
                    b.DropPlaceName,
                    b.DropAddress,
                    b.DropLat,
                    b.DropLng,
                    paxDtos
                );
            })
            .ToList();

        var expenseDtos = trip.Expenses
            .OrderByDescending(e => e.ExpenseDate)
            .Select(e => new TripExpenseDto(
                e.Id,
                e.TripId,
                e.Category,
                e.Title,
                e.Amount,
                e.ExpenseDate,
                e.VendorOrPayee,
                e.Notes
            ))
            .ToList();

        var assignedMemberIds = trip.TeamAssignments.Select(ta => ta.MemberId).ToList();
        var assignedResourceIds = trip.ResourceAssignments.Select(ra => ra.ResourceId).ToList();
        var routePointDtos = trip.RoutePoints
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Name)
            .Select(p => new TripRoutePointDto(
                p.Id,
                p.PointType.ToString(),
                p.Name,
                p.Address,
                p.PlaceId,
                p.Latitude,
                p.Longitude,
                p.SortOrder
            ))
            .ToList();

        var detail = new TripDetailDto(
            trip.Id,
            trip.TripCode,
            trip.Name,
            trip.Description,
            trip.ThumbnailUrl,
            trip.Category,
            trip.Origin,
            trip.Destination,
            trip.Via,
            trip.StartDateTime,
            trip.EndDateTime,
            trip.Duration,
            trip.TotalSeats,
            trip.BookedSeats,
            availableSeats,
            trip.FoodInfo,
            trip.PickupDrop,
            trip.AdultPrice,
            trip.AdultSpends,
            trip.AdultMargin,
            trip.ChildPrice,
            trip.ChildSpends,
            trip.ChildMargin,
            totalIncome,
            totalExpenses,
            totalProfit,
            trip.Status.ToString(),
            trip.IsPublished,
            trip.PublicSlug,
            trip.PublishedAt,
            trip.CreatedAt,
            trip.CustomFieldsJson ?? "{}",
            dayDtos,
            allSchedules,
            travellerDtos,
            teamDtos,
            resourceDtos,
            assignedMemberIds,
            assignedResourceIds,
            trip.LastBookingDate,
            bookingRequestDtos,
            expenseDtos,
            actualCollected,
            actualExpenses,
            actualProfit,
            trip.IsUnlimitedSeats,
            routePointDtos,
            trip.AllowTokenPayment,
            trip.TokenAmount
        );

        return Ok(detail);
    }

    [HttpPost]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripDetailDto>> CreateTrip([FromBody] CreateTripRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Trip Name is required." });
        }

        if (request.EndDateTime < request.StartDateTime)
        {
            return BadRequest(new { message = "End Date cannot be earlier than Start Date." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();

        // Generate Trip Code if omitted, or check for duplicate if provided
        var tripCode = request.TripCode?.Trim();
        if (string.IsNullOrWhiteSpace(tripCode))
        {
            var count = await _context.Trips.CountAsync(t => t.TenantId == tenantId) + 1;
            do
            {
                tripCode = $"#{count:D4}";
                count++;
            } while (await _context.Trips.AnyAsync(t => t.TenantId == tenantId && t.TripCode == tripCode));
        }
        else if (await _context.Trips.AnyAsync(t => t.TenantId == tenantId && t.TripCode == tripCode))
        {
            return Conflict(new { message = $"A trip with code '{tripCode}' already exists." });
        }

        if (request.EndDateTime <= request.StartDateTime)
        {
            return BadRequest(new { message = "End Date & Time must be after Start Date & Time." });
        }

        if (request.LastBookingDate.HasValue && request.LastBookingDate.Value.ToLocalTime().Date >= request.StartDateTime.ToLocalTime().Date)
        {
            return BadRequest(new { message = "Last Booking Date must be strictly before the Trip Start Date." });
        }

        if (request.Days != null)
        {
            var minDay = request.StartDateTime.Date.AddDays(-1);
            var maxDay = request.EndDateTime.Date.AddDays(1);
            if (request.Days.Any(d => d.DayDate.HasValue && (d.DayDate.Value.Date < minDay || d.DayDate.Value.Date > maxDay)))
            {
                return BadRequest(new { message = "Itinerary day dates must fall within the trip Start Date and End Date." });
            }
        }

        // Determine Trip Status: Preserves explicit 'Draft' or user-selected lifecycle status!
        var status = TripStatus.Draft;
        if (!string.IsNullOrWhiteSpace(request.Status) && Enum.TryParse<TripStatus>(request.Status, true, out var parsedStatus))
        {
            status = parsedStatus;
        }

        var trip = new Trip
        {
            TenantId = tenantId,
            TripCode = tripCode,
            Name = request.Name.Trim(),
            Description = request.Description,
            ThumbnailUrl = request.ThumbnailUrl,
            Category = request.Category ?? "Family Trip",
            Origin = request.Origin?.Trim() ?? string.Empty,
            Destination = request.Destination?.Trim() ?? string.Empty,
            Via = request.Via,
            StartDateTime = request.StartDateTime,
            EndDateTime = request.EndDateTime,
            LastBookingDate = request.LastBookingDate,
            Duration = request.Duration ?? string.Empty,
            TotalSeats = request.IsUnlimitedSeats ? 0 : request.TotalSeats,
            IsUnlimitedSeats = request.IsUnlimitedSeats,
            BookedSeats = 0,
            FoodInfo = request.FoodInfo ?? "With Food and Snacks",
            PickupDrop = request.PickupDrop ?? "Available with extra charges",
            AdultPrice = request.AdultPrice,
            AdultSpends = request.AdultSpends,
            AdultMargin = request.AdultMargin > 0 ? request.AdultMargin : (request.AdultPrice - request.AdultSpends),
            ChildPrice = request.ChildPrice,
            ChildSpends = request.ChildSpends,
            ChildMargin = request.ChildMargin > 0 ? request.ChildMargin : (request.ChildPrice - request.ChildSpends),
            AllowTokenPayment = request.AllowTokenPayment && (request.TokenAmount ?? 0) > 0,
            TokenAmount = request.AllowTokenPayment ? request.TokenAmount : null,
            Status = status,
            CustomFieldsJson = request.CustomFieldsJson ?? "{}",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        if (request.RoutePoints != null)
        {
            foreach (var routePoint in request.RoutePoints.Where(p => !string.IsNullOrWhiteSpace(p.Name)).DistinctBy(p => $"{p.PointType}:{p.Name.Trim()}"))
            {
                if (!Enum.TryParse<RoutePointType>(routePoint.PointType, true, out var pointType))
                {
                    continue;
                }
                _context.TripRoutePoints.Add(new TripRoutePoint
                {
                    TenantId = tenantId,
                    TripId = trip.Id,
                    PointType = pointType,
                    Name = routePoint.Name.Trim(),
                    Address = routePoint.Address?.Trim(),
                    PlaceId = routePoint.PlaceId?.Trim(),
                    Latitude = routePoint.Latitude,
                    Longitude = routePoint.Longitude,
                    SortOrder = Math.Max(0, routePoint.SortOrder)
                });
            }
        }

        // Populate Days and Schedules
        if (request.Days != null && request.Days.Any())
        {
            foreach (var d in request.Days)
            {
                var dayEntity = new TripItineraryDay
                {
                    Id = Guid.NewGuid(),
                    TenantId = tenantId,
                    TripId = trip.Id,
                    DayNumber = d.DayNumber,
                    Title = string.IsNullOrWhiteSpace(d.Title) ? $"Day {d.DayNumber}" : d.Title,
                    DayDate = (d.DayDate.HasValue && d.DayDate.Value != default) ? d.DayDate.Value : request.StartDateTime.AddDays(d.DayNumber - 1)
                };
                trip.Days.Add(dayEntity);
            }
        }

        if (request.Schedules != null && request.Schedules.Any())
        {
            int schedIdx = 0;
            foreach (var s in request.Schedules)
            {
                var schedStatus = ScheduleStatus.Scheduled;
                if (!string.IsNullOrWhiteSpace(s.Status) && Enum.TryParse<ScheduleStatus>(s.Status, true, out var parsedSchedStatus))
                {
                    schedStatus = parsedSchedStatus;
                }

                // Associate with Day if possible
                Guid? targetDayId = s.DayId;
                if (!targetDayId.HasValue && trip.Days.Any())
                {
                    var matchingDay = trip.Days.FirstOrDefault(d => d.DayNumber == s.DayNumber);
                    if (matchingDay != null)
                    {
                        targetDayId = matchingDay.Id;
                    }
                }

                var sched = new TripItinerarySchedule
                {
                    Id = s.Id ?? Guid.NewGuid(),
                    TenantId = tenantId,
                    TripId = trip.Id,
                    DayId = targetDayId,
                    DayNumber = s.DayNumber,
                    DayDate = (s.DayDate.HasValue && s.DayDate.Value != default) ? s.DayDate.Value : trip.StartDateTime.AddDays(Math.Max(0, s.DayNumber - 1)),
                    TimeString = !string.IsNullOrWhiteSpace(s.TimeString) ? s.TimeString.Trim() : (!string.IsNullOrWhiteSpace(s.Time) ? s.Time.Trim() : "10:00 AM"),
                    Activity = !string.IsNullOrWhiteSpace(s.Activity) ? s.Activity.Trim() : (!string.IsNullOrWhiteSpace(s.ActivityTitle) ? s.ActivityTitle.Trim() : "Sightseeing"),
                    Description = s.Description,
                    Origin = s.Origin,
                    Destination = s.Destination,
                    ActivityType = s.ActivityType ?? "Sightseeing",
                    Status = schedStatus,
                    AssignedPersonResource = s.AssignedPersonResource,
                    Notes = s.Notes,
                    Location = s.Location,
                    SortOrder = s.SortOrder ?? schedIdx++
                };

                trip.Schedules.Add(sched);
            }
        }

        // Team Assignments
        if (request.AssignedMemberIds != null)
        {
            foreach (var mId in request.AssignedMemberIds.Distinct())
            {
                var member = await _context.Members.FirstOrDefaultAsync(m => m.Id == mId && m.TenantId == tenantId);
                if (member != null)
                {
                    _context.TripTeamAssignments.Add(new TripTeamAssignment
                    {
                        TenantId = tenantId,
                        TripId = trip.Id,
                        MemberId = member.Id,
                        AssignedRole = member.Role
                    });
                }
            }
        }

        // Resource Assignments
        if (request.AssignedResourceIds != null)
        {
            foreach (var rId in request.AssignedResourceIds.Distinct())
            {
                var resource = await _context.Resources.FirstOrDefaultAsync(r => r.Id == rId && r.TenantId == tenantId);
                if (resource != null)
                {
                    _context.TripResourceAssignments.Add(new TripResourceAssignment
                    {
                        TenantId = tenantId,
                        TripId = trip.Id,
                        ResourceId = resource.Id,
                        Notes = resource.Name
                    });
                }
            }
        }

        _context.Trips.Add(trip);

        // Audit Log
        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenantId,
            UserName = GetActorName(),
            Action = "Create",
            EntityType = "Trip",
            EntityId = trip.Id,
            Description = $"Created trip {trip.Name} ({trip.TripCode}) with status {trip.Status}",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();

        var detailRes = await GetTripById(trip.Id);
        var detail = (detailRes.Result as OkObjectResult)?.Value ?? detailRes.Value;
        return CreatedAtAction(nameof(GetTripById), new { id = trip.Id }, detail);
    }

    [HttpPut("{id}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> UpdateTrip(Guid id, [FromBody] CreateTripRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips
            .Include(t => t.Days)
            .Include(t => t.Schedules)
            .Include(t => t.TeamAssignments)
            .Include(t => t.ResourceAssignments)
            .Include(t => t.RoutePoints)
            .FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);

        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        if (trip.Status == TripStatus.Completed)
        {
            return BadRequest(new { message = "Completed trips are historical records and cannot be edited. Clone the trip to create a new draft." });
        }

        if (request.EndDateTime <= request.StartDateTime)
        {
            return BadRequest(new { message = "End Date & Time must be after Start Date & Time." });
        }

        if (request.LastBookingDate.HasValue && request.LastBookingDate.Value.ToLocalTime().Date >= request.StartDateTime.ToLocalTime().Date)
        {
            return BadRequest(new { message = "Last Booking Date must be strictly before the Trip Start Date." });
        }

        if (request.Days != null)
        {
            var minDay = request.StartDateTime.Date.AddDays(-1);
            var maxDay = request.EndDateTime.Date.AddDays(1);
            if (request.Days.Any(d => d.DayDate.HasValue && (d.DayDate.Value.Date < minDay || d.DayDate.Value.Date > maxDay)))
            {
                return BadRequest(new { message = "Itinerary day dates must fall within the trip Start Date and End Date." });
            }
        }

        var previousStartDate = trip.StartDateTime;
        var normalizedStart = EnsureUtc(request.StartDateTime);
        var normalizedEnd = EnsureUtc(request.EndDateTime);
        trip.Name = request.Name.Trim();
        trip.Description = request.Description;
        trip.ThumbnailUrl = request.ThumbnailUrl;
        trip.Category = request.Category ?? trip.Category;
        trip.Origin = request.Origin?.Trim() ?? trip.Origin;
        trip.Destination = request.Destination?.Trim() ?? trip.Destination;
        trip.Via = request.Via;
        trip.StartDateTime = normalizedStart;
        trip.EndDateTime = normalizedEnd;
        if (request.LastBookingDate.HasValue)
        {
            trip.LastBookingDate = EnsureUtc(request.LastBookingDate.Value);
        }
        trip.Duration = request.Duration ?? trip.Duration;
        trip.TotalSeats = request.IsUnlimitedSeats ? 0 : request.TotalSeats;
        trip.IsUnlimitedSeats = request.IsUnlimitedSeats;
        trip.FoodInfo = request.FoodInfo ?? trip.FoodInfo;
        trip.PickupDrop = request.PickupDrop ?? trip.PickupDrop;
        trip.AdultPrice = request.AdultPrice;
        trip.AdultSpends = request.AdultSpends;
        trip.AdultMargin = request.AdultMargin;
        trip.ChildPrice = request.ChildPrice;
        trip.ChildSpends = request.ChildSpends;
        trip.ChildMargin = request.ChildMargin;
        trip.AllowTokenPayment = request.AllowTokenPayment && (request.TokenAmount ?? 0) > 0;
        trip.TokenAmount = request.AllowTokenPayment ? request.TokenAmount : null;
        trip.UpdatedAt = DateTime.UtcNow;

        // Preserve current status unless explicitly changed in request
        if (!string.IsNullOrWhiteSpace(request.Status) && Enum.TryParse<TripStatus>(request.Status, true, out var parsedStatus))
        {
            trip.Status = parsedStatus;
        }

        if (request.Days == null)
        {
            var dateShift = request.StartDateTime.Date - previousStartDate.Date;
            if (dateShift != TimeSpan.Zero)
            {
                foreach (var day in trip.Days)
                {
                    day.DayDate = day.DayDate.Add(dateShift);
                }
                foreach (var schedule in trip.Schedules)
                {
                    schedule.DayDate = schedule.DayDate.Add(dateShift);
                }
            }
        }

        if (request.CustomFieldsJson != null)
        {
            trip.CustomFieldsJson = request.CustomFieldsJson;
        }

        if (request.RoutePoints != null)
        {
            _context.TripRoutePoints.RemoveRange(trip.RoutePoints);
            trip.RoutePoints.Clear();
            foreach (var routePoint in request.RoutePoints.Where(p => !string.IsNullOrWhiteSpace(p.Name)).DistinctBy(p => $"{p.PointType}:{p.Name.Trim()}"))
            {
                if (!Enum.TryParse<RoutePointType>(routePoint.PointType, true, out var pointType))
                {
                    continue;
                }
                _context.TripRoutePoints.Add(new TripRoutePoint
                {
                    TenantId = tenantId,
                    TripId = trip.Id,
                    PointType = pointType,
                    Name = routePoint.Name.Trim(),
                    Address = routePoint.Address?.Trim(),
                    PlaceId = routePoint.PlaceId?.Trim(),
                    Latitude = routePoint.Latitude,
                    Longitude = routePoint.Longitude,
                    SortOrder = Math.Max(0, routePoint.SortOrder)
                });
            }
        }

        // Delete old Schedules before Days so PostgreSQL cascade on DayId doesn't cause DbUpdateConcurrencyException
        if (request.Schedules != null && trip.Schedules.Count > 0)
        {
            _context.TripItinerarySchedules.RemoveRange(trip.Schedules.ToList());
            trip.Schedules.Clear();
            await _context.SaveChangesAsync();
        }

        // Update Days if supplied
        if (request.Days != null)
        {
            _context.TripItineraryDays.RemoveRange(trip.Days.ToList());
            trip.Days.Clear();
            foreach (var d in request.Days)
            {
                var newDay = new TripItineraryDay
                {
                    Id = Guid.NewGuid(),
                    TenantId = tenantId,
                    TripId = trip.Id,
                    DayNumber = d.DayNumber,
                    Title = string.IsNullOrWhiteSpace(d.Title) ? $"Day {d.DayNumber}" : d.Title,
                    DayDate = EnsureUtc((d.DayDate.HasValue && d.DayDate.Value != default) ? d.DayDate.Value : trip.StartDateTime.AddDays(d.DayNumber - 1))
                };
                _context.TripItineraryDays.Add(newDay);
                trip.Days.Add(newDay);
            }
        }

        // Update Schedules if supplied
        if (request.Schedules != null)
        {
            int schedIdx = 0;
            foreach (var s in request.Schedules)
            {
                var schedStatus = ScheduleStatus.Scheduled;
                if (!string.IsNullOrWhiteSpace(s.Status) && Enum.TryParse<ScheduleStatus>(s.Status, true, out var parsedSchedStatus))
                {
                    schedStatus = parsedSchedStatus;
                }

                Guid? dayId = trip.Days.FirstOrDefault(d => d.DayNumber == s.DayNumber)?.Id;

                _context.TripItinerarySchedules.Add(new TripItinerarySchedule
                {
                    Id = Guid.NewGuid(),
                    TenantId = tenantId,
                    TripId = trip.Id,
                    DayId = dayId,
                    DayNumber = s.DayNumber,
                    DayDate = EnsureUtc((s.DayDate.HasValue && s.DayDate.Value != default) ? s.DayDate.Value : trip.StartDateTime.AddDays(Math.Max(0, s.DayNumber - 1))),
                    TimeString = !string.IsNullOrWhiteSpace(s.TimeString) ? s.TimeString.Trim() : (!string.IsNullOrWhiteSpace(s.Time) ? s.Time.Trim() : "10:00 AM"),
                    Activity = !string.IsNullOrWhiteSpace(s.Activity) ? s.Activity.Trim() : (!string.IsNullOrWhiteSpace(s.ActivityTitle) ? s.ActivityTitle.Trim() : "Sightseeing"),
                    Description = s.Description,
                    Origin = s.Origin,
                    Destination = s.Destination,
                    ActivityType = s.ActivityType ?? "Sightseeing",
                    Status = schedStatus,
                    AssignedPersonResource = s.AssignedPersonResource,
                    Notes = s.Notes,
                    Location = s.Location,
                    SortOrder = s.SortOrder ?? schedIdx++
                });
            }
        }

        // Update Team Assignments if supplied
        if (request.AssignedMemberIds != null)
        {
            _context.TripTeamAssignments.RemoveRange(trip.TeamAssignments);
            trip.TeamAssignments.Clear();
            foreach (var mId in request.AssignedMemberIds.Distinct())
            {
                var member = await _context.Members.FirstOrDefaultAsync(m => m.Id == mId && m.TenantId == tenantId);
                if (member != null)
                {
                    _context.TripTeamAssignments.Add(new TripTeamAssignment
                    {
                        TenantId = tenantId,
                        TripId = trip.Id,
                        MemberId = member.Id,
                        AssignedRole = member.Role
                    });
                }
            }
        }

        // Update Resource Assignments if supplied
        if (request.AssignedResourceIds != null)
        {
            _context.TripResourceAssignments.RemoveRange(trip.ResourceAssignments);
            trip.ResourceAssignments.Clear();
            foreach (var rId in request.AssignedResourceIds.Distinct())
            {
                var res = await _context.Resources.FirstOrDefaultAsync(r => r.Id == rId && r.TenantId == tenantId);
                if (res != null)
                {
                    _context.TripResourceAssignments.Add(new TripResourceAssignment
                    {
                        TenantId = tenantId,
                        TripId = trip.Id,
                        ResourceId = res.Id,
                        Notes = res.Name
                    });
                }
            }
        }

        await _context.SaveChangesAsync();
        var detailRes = await GetTripById(trip.Id);
        var detail = (detailRes.Result as OkObjectResult)?.Value ?? detailRes.Value;
        return Ok(detail);
    }

    [HttpPost("{id}/publish")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> PublishTrip(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips
            .Include(t => t.Days)
            .Include(t => t.Schedules)
            .FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(trip.Name)) missing.Add("Trip Name");
        if (string.IsNullOrWhiteSpace(trip.Origin)) missing.Add("Origin");
        if (string.IsNullOrWhiteSpace(trip.Destination)) missing.Add("Destination");
        if (trip.EndDateTime <= trip.StartDateTime) missing.Add("Valid Start & End Dates");
        if (!trip.IsUnlimitedSeats && trip.TotalSeats <= 0) missing.Add("Total Seats (> 0)");
        if (trip.AdultPrice <= 0) missing.Add("Adult Selling Price (> 0)");
        if (!trip.Days.Any() && !trip.Schedules.Any()) missing.Add("At least 1 Itinerary Day or Schedule");

        if (trip.LastBookingDate.HasValue && trip.LastBookingDate.Value.ToLocalTime().Date >= trip.StartDateTime.ToLocalTime().Date)
        {
            missing.Add("Last Booking Date before Start Date");
        }

        if (missing.Any())
        {
            return BadRequest(new
            {
                message = $"Cannot publish incomplete trip. Missing/invalid: {string.Join(", ", missing)}.",
                missingFields = missing
            });
        }

        var baseSlug = trip.Name.ToLower()
            .Replace(" ", "-")
            .Replace("&", "and");
        baseSlug = Regex.Replace(baseSlug, @"[^a-z0-9\-]", "");
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == tenantId);
        var tenantSlug = Regex.Replace(
            (tenant?.Slug ?? tenantId.ToString("N")).ToLower(),
            @"[^a-z0-9\-]",
            "");
        var slugBase = $"{baseSlug}-{tenantSlug}-{trip.TripCode.Replace("#", "").ToLower()}";
        var slug = slugBase;
        var suffix = 2;
        while (await _context.Trips.IgnoreQueryFilters().AnyAsync(t => t.PublicSlug == slug && t.Id != trip.Id))
        {
            slug = $"{slugBase}-{suffix}";
            suffix++;
        }

        trip.IsPublished = true;
        trip.PublicSlug = slug;
        trip.PublishedAt = DateTime.UtcNow;
        trip.Status = TripStatus.Upcoming; // Published active package ready for booking

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenantId,
            UserName = GetActorName(),
            Action = "Publish",
            EntityType = "Trip",
            EntityId = trip.Id,
            Description = $"Published trip {trip.Name} with public slug {slug}",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Trip published successfully.",
            publicSlug = slug,
            publicUrl = $"/public/trips/{slug}"
        });
    }

    [HttpPost("{id}/unpublish")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> UnpublishTrip(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        trip.IsPublished = false;
        trip.Status = TripStatus.Draft;
        await _context.SaveChangesAsync();

        return Ok(new { message = "Trip unpublished successfully. Public URL disabled." });
    }

    [HttpPut("{id}/status")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> UpdateStatus(Guid id, [FromBody] UpdateTripStatusRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        if (Enum.TryParse<TripStatus>(request.Status, true, out var newStatus))
        {
            if (trip.Status == TripStatus.Active && newStatus == TripStatus.Canceled)
            {
                return BadRequest(new { message = "Active trips cannot be canceled once the journey has started." });
            }

            if (newStatus == TripStatus.Active)
            {
                var businessToday = DateTime.Now.Date;
                var tripStartDate = trip.StartDateTime.ToLocalTime().Date;
                if (businessToday < tripStartDate)
                {
                    return BadRequest(new { message = $"Trip cannot be started before its scheduled start date ({trip.StartDateTime.ToLocalTime():dd MMM yyyy})." });
                }
            }

            trip.Status = newStatus;
            trip.UpdatedAt = DateTime.UtcNow;

            if (newStatus == TripStatus.Completed || newStatus == TripStatus.Canceled || newStatus == TripStatus.Archived)
            {
                trip.IsPublished = false;
            }

            _context.ActivityLogs.Add(new ActivityLog
            {
                TenantId = tenantId,
                UserName = GetActorName(),
                Action = "StatusChange",
                EntityType = "Trip",
                EntityId = trip.Id,
                Description = $"Changed trip {trip.Name} status to {newStatus}",
                Timestamp = DateTime.UtcNow
            });

            await _context.SaveChangesAsync();
            return Ok(new { message = "Trip status updated successfully.", status = trip.Status.ToString() });
        }

        return BadRequest(new { message = "Invalid status. Valid statuses: Draft, Upcoming, Active, Completed, Canceled, Archived." });
    }

    [HttpPost("{id}/clone")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> CloneTrip(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var source = await _context.Trips
            .Include(t => t.Days)
            .Include(t => t.Schedules)
            .FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);

        if (source == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var existingCount = await _context.Trips.CountAsync(t => t.TenantId == tenantId);
        var newCode = $"TRP-{DateTime.UtcNow:yyyy}-{(existingCount + 1):D4}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}";

        var clone = new Trip
        {
            TenantId = tenantId,
            TripCode = newCode,
            Name = $"{source.Name} (Copy)",
            Description = source.Description,
            ThumbnailUrl = source.ThumbnailUrl,
            Category = source.Category,
            Origin = source.Origin,
            Destination = source.Destination,
            Via = source.Via,
            StartDateTime = source.StartDateTime,
            EndDateTime = source.EndDateTime,
            LastBookingDate = source.LastBookingDate,
            Duration = source.Duration,
            TotalSeats = source.TotalSeats,
            BookedSeats = 0,
            FoodInfo = source.FoodInfo,
            PickupDrop = source.PickupDrop,
            AdultPrice = source.AdultPrice,
            AdultSpends = source.AdultSpends,
            AdultMargin = source.AdultMargin,
            ChildPrice = source.ChildPrice,
            ChildSpends = source.ChildSpends,
            ChildMargin = source.ChildMargin,
            Status = TripStatus.Draft,
            IsPublished = false,
            PublicSlug = null,
            CustomFieldsJson = source.CustomFieldsJson,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        var dayIdMap = new Dictionary<Guid, Guid>();
        foreach (var d in source.Days.OrderBy(x => x.DayNumber))
        {
            var newDayId = Guid.NewGuid();
            dayIdMap[d.Id] = newDayId;
            clone.Days.Add(new TripItineraryDay
            {
                Id = newDayId,
                TenantId = tenantId,
                TripId = clone.Id,
                DayNumber = d.DayNumber,
                Title = d.Title,
                DayDate = d.DayDate
            });
        }

        foreach (var s in source.Schedules.OrderBy(x => x.DayNumber).ThenBy(x => x.SortOrder))
        {
            clone.Schedules.Add(new TripItinerarySchedule
            {
                Id = Guid.NewGuid(),
                TenantId = tenantId,
                TripId = clone.Id,
                DayId = s.DayId.HasValue && dayIdMap.TryGetValue(s.DayId.Value, out var mappedDayId) ? mappedDayId : null,
                DayNumber = s.DayNumber,
                DayDate = s.DayDate,
                TimeString = s.TimeString,
                Activity = s.Activity,
                Description = s.Description,
                ActivityType = s.ActivityType,
                Status = ScheduleStatus.Scheduled,
                Location = s.Location,
                Notes = s.Notes,
                SortOrder = s.SortOrder
            });
        }

        _context.Trips.Add(clone);
        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenantId,
            UserName = GetActorName(),
            Action = "Clone",
            EntityType = "Trip",
            EntityId = clone.Id,
            Description = $"Cloned trip {source.Name} into new draft {clone.Name}",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();
        return Ok(new { id = clone.Id, tripCode = clone.TripCode, name = clone.Name, status = clone.Status.ToString() });
    }

    // =========================================================================
    // ITINERARY DAY OPERATIONS (Add, Update, Delete, Reorder)
    // =========================================================================
    [HttpPost("{id}/days")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripItineraryDayDto>> AddItineraryDay(Guid id, [FromBody] CreateDayItemRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.Include(t => t.Days).FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var nextDayNum = trip.Days.Any() ? trip.Days.Max(d => d.DayNumber) + 1 : 1;
        var dayNum = request.DayNumber > 0 ? request.DayNumber : nextDayNum;

        var day = new TripItineraryDay
        {
            TenantId = tenantId,
            TripId = trip.Id,
            DayNumber = dayNum,
            Title = string.IsNullOrWhiteSpace(request.Title) ? $"Day {dayNum}" : request.Title.Trim(),
            DayDate = (request.DayDate.HasValue && request.DayDate.Value != default) ? request.DayDate.Value : trip.StartDateTime.AddDays(dayNum - 1)
        };

        _context.TripItineraryDays.Add(day);
        await _context.SaveChangesAsync();

        return Ok(new TripItineraryDayDto(day.Id, day.DayNumber, day.Title, day.DayDate, new List<TripScheduleDto>()));
    }

    [HttpDelete("{id}/days/{dayId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> DeleteItineraryDay(Guid id, Guid dayId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var day = await _context.TripItineraryDays
            .Include(d => d.Schedules)
            .FirstOrDefaultAsync(d => d.Id == dayId && d.TripId == id && d.TenantId == tenantId);

        if (day == null)
        {
            return NotFound(new { message = "Itinerary day not found." });
        }

        _context.TripItinerarySchedules.RemoveRange(day.Schedules);
        _context.TripItineraryDays.Remove(day);

        // Renumber remaining days sequentially
        var remainingDays = await _context.TripItineraryDays
            .Where(d => d.TripId == id && d.Id != dayId && d.TenantId == tenantId)
            .OrderBy(d => d.DayNumber)
            .ToListAsync();

        for (int i = 0; i < remainingDays.Count; i++)
        {
            remainingDays[i].DayNumber = i + 1;
        }

        await _context.SaveChangesAsync();
        return Ok(new { message = "Itinerary day and its schedules deleted successfully." });
    }

    // =========================================================================
    // INLINE SCHEDULE OPERATIONS (Add, Update, Delete)
    // =========================================================================
    [HttpPost("{id}/schedules")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripScheduleDto>> AddSchedule(Guid id, [FromBody] CreateScheduleItemRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.Include(t => t.Days).FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var activity = !string.IsNullOrWhiteSpace(request.Activity) ? request.Activity.Trim() : request.ActivityTitle?.Trim();
        if (string.IsNullOrWhiteSpace(activity))
        {
            return BadRequest(new { message = "Activity title is required." });
        }

        var schedStatus = ScheduleStatus.Scheduled;
        if (!string.IsNullOrWhiteSpace(request.Status) && Enum.TryParse<ScheduleStatus>(request.Status, true, out var parsedStatus))
        {
            schedStatus = parsedStatus;
        }

        Guid? dayId = request.DayId;
        if (!dayId.HasValue && trip.Days.Any())
        {
            var match = trip.Days.FirstOrDefault(d => d.DayNumber == request.DayNumber);
            if (match != null) dayId = match.Id;
        }

        var maxSort = await _context.TripItinerarySchedules
            .Where(s => s.TripId == trip.Id && s.DayNumber == request.DayNumber && s.TenantId == tenantId)
            .Select(s => (int?)s.SortOrder)
            .MaxAsync() ?? -1;

        var schedule = new TripItinerarySchedule
        {
            TenantId = tenantId,
            TripId = trip.Id,
            DayId = dayId,
            DayNumber = request.DayNumber,
            DayDate = (request.DayDate.HasValue && request.DayDate.Value != default) ? request.DayDate.Value : trip.StartDateTime.AddDays(Math.Max(0, request.DayNumber - 1)),
            TimeString = !string.IsNullOrWhiteSpace(request.TimeString) ? request.TimeString.Trim() : (!string.IsNullOrWhiteSpace(request.Time) ? request.Time.Trim() : "10:00 AM"),
            Activity = activity,
            Description = request.Description,
            Origin = request.Origin,
            Destination = request.Destination,
            ActivityType = request.ActivityType ?? "Sightseeing",
            Status = schedStatus,
            AssignedPersonResource = request.AssignedPersonResource,
            Notes = request.Notes,
            Location = request.Location,
            SortOrder = request.SortOrder ?? (maxSort + 1)
        };

        _context.TripItinerarySchedules.Add(schedule);
        await _context.SaveChangesAsync();

        return Ok(new TripScheduleDto(
            schedule.Id,
            schedule.DayId,
            schedule.DayNumber,
            schedule.DayDate,
            schedule.TimeString,
            schedule.Activity,
            schedule.Description,
            schedule.Origin,
            schedule.Destination,
            schedule.ActivityType,
            schedule.Status.ToString(),
            schedule.AssignedPersonResource,
            schedule.Notes,
            schedule.Location,
            schedule.SortOrder
        ));
    }

    [HttpPut("{id}/schedules/{scheduleId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripScheduleDto>> UpdateSchedule(Guid id, Guid scheduleId, [FromBody] CreateScheduleItemRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var schedule = await _context.TripItinerarySchedules.FirstOrDefaultAsync(s => s.Id == scheduleId && s.TripId == id && s.TenantId == tenantId);
        if (schedule == null)
        {
            return NotFound(new { message = "Schedule item not found." });
        }

        if (!string.IsNullOrWhiteSpace(request.TimeString)) schedule.TimeString = request.TimeString.Trim();
        if (!string.IsNullOrWhiteSpace(request.Activity)) schedule.Activity = request.Activity.Trim();
        schedule.Description = request.Description;
        schedule.Origin = request.Origin;
        schedule.Destination = request.Destination;
        if (!string.IsNullOrWhiteSpace(request.ActivityType)) schedule.ActivityType = request.ActivityType;
        if (!string.IsNullOrWhiteSpace(request.Status) && Enum.TryParse<ScheduleStatus>(request.Status, true, out var ps))
        {
            schedule.Status = ps;
        }
        schedule.AssignedPersonResource = request.AssignedPersonResource;
        schedule.Notes = request.Notes;
        schedule.Location = request.Location;
        if (request.SortOrder.HasValue)
        {
            schedule.SortOrder = request.SortOrder.Value;
        }

        await _context.SaveChangesAsync();

        return Ok(new TripScheduleDto(
            schedule.Id,
            schedule.DayId,
            schedule.DayNumber,
            schedule.DayDate,
            schedule.TimeString,
            schedule.Activity,
            schedule.Description,
            schedule.Origin,
            schedule.Destination,
            schedule.ActivityType,
            schedule.Status.ToString(),
            schedule.AssignedPersonResource,
            schedule.Notes,
            schedule.Location,
            schedule.SortOrder
        ));
    }

    [HttpPost("{id}/schedules/reorder")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> ReorderSchedules(Guid id, [FromBody] ReorderSchedulesRequest request)
    {
        if (request.Items == null || !request.Items.Any())
        {
            return BadRequest(new { message = "Schedule order items are required." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var tripExists = await _context.Trips.AnyAsync(t => t.Id == id && t.TenantId == tenantId);
        if (!tripExists)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var schedules = await _context.TripItinerarySchedules
            .Where(s => s.TripId == id && s.TenantId == tenantId)
            .ToListAsync();

        var orderMap = request.Items.ToDictionary(i => i.ScheduleId, i => i.SortOrder);
        foreach (var sched in schedules)
        {
            if (orderMap.TryGetValue(sched.Id, out var newOrder))
            {
                sched.SortOrder = newOrder;
            }
        }

        await _context.SaveChangesAsync();
        return Ok(new { message = "Schedules reordered successfully." });
    }

    [HttpDelete("{id}/schedules/{scheduleId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> DeleteSchedule(Guid id, Guid scheduleId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var schedule = await _context.TripItinerarySchedules.FirstOrDefaultAsync(s => s.Id == scheduleId && s.TripId == id && s.TenantId == tenantId);
        if (schedule == null)
        {
            return NotFound(new { message = "Schedule item not found." });
        }

        _context.TripItinerarySchedules.Remove(schedule);
        await _context.SaveChangesAsync();
        return Ok(new { message = "Schedule item removed successfully." });
    }

    // =========================================================================
    // TRAVELLER OPERATIONS (Add, Delete) - Structured Input & 400 Bad Request Fix!
    // =========================================================================
    [HttpPost("{id}/travellers")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripTravellerDto>> AddTraveller(Guid id, [FromBody] AddTravellerRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.TravellerName))
        {
            return BadRequest(new { message = "Traveller Name is required." });
        }

        if (!string.IsNullOrWhiteSpace(request.Contact))
        {
            var normalizedContact = request.Contact.Trim();
            if (!Regex.IsMatch(normalizedContact, @"^(\+[1-9]\d{6,14}|\d{10,15})$"))
            {
                return BadRequest(new { message = "Invalid contact phone format. Provide a valid E.164 or 10-15 digit phone number." });
            }
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        if (trip.Status != TripStatus.Upcoming)
        {
            return BadRequest(new { message = $"Travellers can only be added to Upcoming trips. Current status: {trip.Status}." });
        }

        await using var capacityTransaction = await _context.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            await capacityTransaction.RollbackAsync();
            return NotFound(new { message = "Trip not found." });
        }
        if (trip.Status != TripStatus.Upcoming)
        {
            await capacityTransaction.RollbackAsync();
            return BadRequest(new { message = $"Travellers can only be added to Upcoming trips. Current status: {trip.Status}." });
        }

        if (!trip.IsUnlimitedSeats && trip.BookedSeats >= trip.TotalSeats)
        {
            await capacityTransaction.RollbackAsync();
            return Conflict(new { message = "No seats are remaining. This traveller cannot be added." });
        }

        var age = request.Age.GetValueOrDefault(28);
        if (request.DateOfBirth.HasValue && request.DateOfBirth.Value != default)
        {
            var dob = request.DateOfBirth.Value.Date;
            var today = DateTime.UtcNow.Date;
            age = Math.Max(0, today.Year - dob.Year - (today.DayOfYear < dob.DayOfYear ? 1 : 0));
        }
        var gender = !string.IsNullOrWhiteSpace(request.Gender) ? request.Gender.Trim() : "Unspecified";
        var ageGender = $"{age} / {gender}";
        var pricingTier = string.IsNullOrWhiteSpace(request.PricingTier)
            ? (age < 12 ? "Child" : "Adult")
            : (string.Equals(request.PricingTier, "Child", StringComparison.OrdinalIgnoreCase) ? "Child" : "Adult");
        var unitPrice = pricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice;

        var paidAmount = Math.Min(unitPrice, Math.Max(0, request.PaidAmount.GetValueOrDefault(unitPrice)));
        var balanceAmount = Math.Max(0, unitPrice - paidAmount);

        var paymentStatus = PaymentStatus.Pending;
        if (balanceAmount <= 0 && unitPrice > 0) paymentStatus = PaymentStatus.Paid;
        else if (paidAmount > 0 && balanceAmount > 0) paymentStatus = PaymentStatus.Partial;

        var traveller = new TripMember
        {
            TenantId = tenantId,
            TripId = trip.Id,
            TravellerName = request.TravellerName.Trim(),
            DateOfBirth = request.DateOfBirth.HasValue ? DateTime.SpecifyKind(request.DateOfBirth.Value.Date, DateTimeKind.Utc) : null,
            Age = age,
            Gender = gender,
            AgeGender = ageGender,
            Contact = request.Contact?.Trim() ?? string.Empty,
            Type = request.Type ?? "Main",
            PickupLocation = request.PickupLocation?.Trim(),
            DropLocation = request.DropLocation?.Trim(),
            PaymentStatus = paymentStatus,
            PricingTier = pricingTier,
            BookingStatus = "Confirmed",
            TotalAmount = unitPrice,
            PaidAmount = paidAmount,
            BalanceAmount = balanceAmount,
            FoodInfo = request.FoodInfo ?? "Non-Veg",
            Notes = request.Notes?.Trim(),
            BookedBy = "You",
            CreatedAt = DateTime.UtcNow,
            CustomFieldsJson = request.CustomFieldsJson ?? "{}"
        };

        _context.TripMembers.Add(traveller);
        trip.BookedSeats += 1;

        if (paidAmount > 0)
        {
            Enum.TryParse<PaymentMode>(request.PaymentMode ?? "Online", true, out var pMode);
            var payCount = await _context.Payments.CountAsync() + 1;
            _context.Payments.Add(new Payment
            {
                TenantId = tenantId,
                TripId = trip.Id,
                TripCode = trip.TripCode,
                TripName = trip.Name,
                PaymentType = "TravellerPayment",
                TravellerId = traveller.Id,
                TravellerName = traveller.TravellerName,
                Amount = paidAmount,
                Balance = balanceAmount,
                PaymentMode = pMode,
                Status = paymentStatus,
                PaymentDate = DateTime.UtcNow,
                ReceiptNumber = $"TRV-{DateTime.UtcNow.Year}{payCount:D4}",
                Notes = "Initial booking payment"
            });
        }

        try
        {
            await _context.SaveChangesAsync();
            await capacityTransaction.CommitAsync();
        }
        catch (PostgresException ex) when (ex.SqlState == "40001")
        {
            await capacityTransaction.RollbackAsync();
            return Conflict(new { message = "Trip capacity changed concurrently. Please retry." });
        }

        return Ok(new TripTravellerDto(
            traveller.Id,
            traveller.TravellerName,
            traveller.Age,
            traveller.Gender,
            traveller.AgeGender,
            traveller.Contact,
            traveller.Type,
            traveller.PickupLocation,
            traveller.DropLocation,
            traveller.PaymentStatus.ToString(),
            traveller.PaidAmount,
            traveller.BalanceAmount,
            traveller.FoodInfo,
            traveller.CustomFieldsJson,
            traveller.PricingTier,
            traveller.BookingStatus,
            traveller.TotalAmount,
            traveller.Notes,
            traveller.BookingRequestId,
            traveller.BookedBy,
            traveller.CreatedAt
        ));
    }

    [HttpDelete("{id}/travellers/{travellerId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> DeleteTraveller(Guid id, Guid travellerId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var traveller = await _context.TripMembers.FirstOrDefaultAsync(m => m.Id == travellerId && m.TripId == id && m.TenantId == tenantId);
        if (traveller == null)
        {
            return NotFound(new { message = "Traveller not found." });
        }

        _context.TripMembers.Remove(traveller);
        trip.BookedSeats = Math.Max(0, trip.BookedSeats - 1);

        await _context.SaveChangesAsync();
        return Ok(new { message = "Traveller removed successfully." });
    }

    // =========================================================================
    // TRAVELLER PAYMENTS, BOOKING REVIEW, TEAM/RESOURCE SLOTS & EXPENSES
    // =========================================================================
    [HttpPost("{id}/travellers/{travellerId}/payments")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripTravellerDto>> RecordTravellerPayment(Guid id, Guid travellerId, [FromBody] RecordTravellerPaymentRequest request)
    {
        if (request.Amount <= 0)
        {
            return BadRequest(new { message = "Payment amount must be greater than zero." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null) return NotFound(new { message = "Trip not found." });

        var traveller = await _context.TripMembers.FirstOrDefaultAsync(m => m.Id == travellerId && m.TripId == id && m.TenantId == tenantId);
        if (traveller == null) return NotFound(new { message = "Traveller not found." });

        traveller.PaidAmount += request.Amount;
        var totalDue = traveller.TotalAmount > 0 ? traveller.TotalAmount : (traveller.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice);
        traveller.TotalAmount = totalDue;
        traveller.BalanceAmount = Math.Max(0, totalDue - traveller.PaidAmount);
        traveller.PaymentStatus = traveller.BalanceAmount <= 0 ? PaymentStatus.Paid : PaymentStatus.Partial;

        Enum.TryParse<PaymentMode>(request.PaymentMode, true, out var pMode);
        var payCount = await _context.Payments.CountAsync() + 1;
        _context.Payments.Add(new Payment
        {
            TenantId = tenantId,
            TripId = trip.Id,
            TripCode = trip.TripCode,
            TripName = trip.Name,
            PaymentType = "TravellerPayment",
            TravellerId = traveller.Id,
            TravellerName = traveller.TravellerName,
            Amount = request.Amount,
            Balance = traveller.BalanceAmount,
            PaymentMode = pMode,
            Status = traveller.PaymentStatus,
            PaymentDate = DateTime.UtcNow,
            ReceiptNumber = $"TRV-{DateTime.UtcNow.Year}{payCount:D4}",
            Notes = request.Notes?.Trim()
        });

        await _context.SaveChangesAsync();

        return Ok(new TripTravellerDto(
            traveller.Id, traveller.TravellerName, traveller.Age, traveller.Gender, traveller.AgeGender,
            traveller.Contact, traveller.Type, traveller.PickupLocation, traveller.DropLocation,
            traveller.PaymentStatus.ToString(), traveller.PaidAmount, traveller.BalanceAmount,
            traveller.FoodInfo, traveller.CustomFieldsJson, traveller.PricingTier, traveller.BookingStatus,
            traveller.TotalAmount, traveller.Notes
        ));
    }

    [HttpPost("{id}/bookings/{bookingId}/confirm")]
    public ActionResult ConfirmBookingRequest(Guid id, Guid bookingId)
    {
        return BadRequest(new { message = "Manual booking confirmation is disabled. Bookings are confirmed only after a verified successful payment." });
    }

    [HttpPost("{id}/bookings/{bookingId}/reject")]
    public ActionResult RejectBookingRequest(Guid id, Guid bookingId)
    {
        return BadRequest(new { message = "Manual booking rejection is disabled. Unsuccessful payments do not create confirmed bookings." });
    }

    // =========================================================================
    // TEAM & RESOURCE ASSIGNMENTS + CONFLICT CHECK
    // =========================================================================
    [HttpPost("{id}/team")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> AssignTeam(Guid id, [FromBody] TripTeamAssignment assignment)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var exists = await _context.TripTeamAssignments.AnyAsync(a => a.TripId == id && a.MemberId == assignment.MemberId && a.TenantId == tenantId);
        if (exists)
        {
            return Conflict(new { message = "This team member is already assigned to this trip." });
        }

        var member = await _context.Members.FirstOrDefaultAsync(m => m.Id == assignment.MemberId && m.TenantId == tenantId);
        if (member == null)
        {
            return NotFound(new { message = "Team member not found." });
        }
        if (member.Status == MemberStatus.ExWorker)
        {
            return Conflict(new { message = "Ex-worker members cannot be assigned to trips." });
        }

        await using var assignmentTransaction = await _context.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        member = await _context.Members.FirstOrDefaultAsync(m => m.Id == assignment.MemberId && m.TenantId == tenantId);
        if (trip == null || member == null)
        {
            await assignmentTransaction.RollbackAsync();
            return NotFound(new { message = "Trip or team member not found." });
        }

        var conflictingAssignment = await _context.TripTeamAssignments
            .Where(a => a.MemberId == assignment.MemberId && a.TripId != id && a.TenantId == tenantId)
            .Join(
                _context.Trips.Where(t =>
                    t.TenantId == tenantId &&
                    t.Status != TripStatus.Canceled &&
                    t.Status != TripStatus.Archived &&
                    t.Status != TripStatus.Completed),
                a => a.TripId,
                t => t.Id,
                (a, t) => t)
            .FirstOrDefaultAsync(t =>
                t.StartDateTime <= trip.EndDateTime &&
                t.EndDateTime >= trip.StartDateTime);
        if (conflictingAssignment != null)
        {
            return Conflict(new
            {
                message = $"This team member is already assigned to overlapping trip {conflictingAssignment.TripCode} ({conflictingAssignment.Name})."
            });
        }

        assignment.TenantId = trip.TenantId;
        assignment.TripId = trip.Id;

        _context.TripTeamAssignments.Add(assignment);
        try
        {
            await _context.SaveChangesAsync();
            await assignmentTransaction.CommitAsync();
        }
        catch (PostgresException ex) when (ex.SqlState == "40001")
        {
            await assignmentTransaction.RollbackAsync();
            return Conflict(new { message = "Team assignment changed concurrently. Please retry." });
        }
        return Ok(new
        {
            assignment.Id,
            assignment.TripId,
            assignment.MemberId,
            MemberName = member.FullName,
            assignment.AssignedRole,
            assignment.Notes
        });
    }

    [HttpDelete("{id}/team/{assignmentId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> UnassignTeam(Guid id, Guid assignmentId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var item = await _context.TripTeamAssignments.FirstOrDefaultAsync(a => a.Id == assignmentId && a.TripId == id && a.TenantId == tenantId);
        if (item == null) return NotFound(new { message = "Team assignment not found." });

        _context.TripTeamAssignments.Remove(item);
        await _context.SaveChangesAsync();
        return Ok(new { message = "Team member unassigned." });
    }

    [HttpGet("{id}/resources/conflict")]
    public async Task<ActionResult<ResourceConflictDto>> CheckResourceConflict(Guid id, [FromQuery] Guid resourceId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null) return NotFound(new { message = "Trip not found." });

        var overlappingTrip = await _context.TripResourceAssignments
            .Where(ra => ra.ResourceId == resourceId && ra.TripId != id && ra.TenantId == tenantId)
            .Join(_context.Trips.Where(t => t.TenantId == tenantId && t.Status != TripStatus.Canceled && t.Status != TripStatus.Archived && t.Status != TripStatus.Completed),
                ra => ra.TripId,
                t => t.Id,
                (ra, t) => t)
            .FirstOrDefaultAsync(t => t.StartDateTime <= trip.EndDateTime && t.EndDateTime >= trip.StartDateTime);

        if (overlappingTrip != null)
        {
            return Ok(new ResourceConflictDto(
                true,
                overlappingTrip.TripCode,
                overlappingTrip.Name,
                overlappingTrip.StartDateTime,
                overlappingTrip.EndDateTime,
                $"Conflict: Already assigned to {overlappingTrip.TripCode} ({overlappingTrip.Name}) from {overlappingTrip.StartDateTime:dd MMM} to {overlappingTrip.EndDateTime:dd MMM}."
            ));
        }

        return Ok(new ResourceConflictDto(false, null, null, null, null, null));
    }

    [HttpPost("{id}/resources")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> AssignResource(Guid id, [FromBody] AssignResourceSlotRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        var resource = await _context.Resources
            .FirstOrDefaultAsync(r => r.Id == request.ResourceId && r.TenantId == tenantId);
        if (resource == null)
        {
            return NotFound(new { message = "Resource not found in this organization." });
        }

        await using var allocationTransaction = await _context.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        resource = await _context.Resources
            .FirstOrDefaultAsync(r => r.Id == request.ResourceId && r.TenantId == tenantId);
        if (trip == null || resource == null)
        {
            await allocationTransaction.RollbackAsync();
            return NotFound(new { message = "Trip or resource not found in this organization." });
        }

        var conflictingTrip = await _context.TripResourceAssignments
            .Where(ra => ra.ResourceId == request.ResourceId && ra.TripId != id)
            .Join(
                _context.Trips.Where(t =>
                    t.TenantId == tenantId &&
                    t.Status != TripStatus.Canceled &&
                    t.Status != TripStatus.Archived &&
                    t.Status != TripStatus.Completed),
                ra => ra.TripId,
                t => t.Id,
                (ra, t) => t)
            .FirstOrDefaultAsync(t =>
                t.StartDateTime <= trip.EndDateTime &&
                t.EndDateTime >= trip.StartDateTime);
        if (conflictingTrip != null)
        {
            return Conflict(new
            {
                message = $"This resource is already assigned to {conflictingTrip.TripCode} ({conflictingTrip.Name}) during overlapping trip dates."
            });
        }

        var assignment = new TripResourceAssignment
        {
            TenantId = trip.TenantId,
            TripId = trip.Id,
            ResourceId = request.ResourceId,
            DayNumber = Math.Max(1, request.DayNumber),
            AllocationDate = request.AllocationDate ?? trip.StartDateTime.AddDays(Math.Max(0, request.DayNumber - 1)),
            TimeString = request.TimeString,
            Notes = request.Notes
        };

        _context.TripResourceAssignments.Add(assignment);

        var res = await _context.Resources.FirstOrDefaultAsync(r => r.Id == request.ResourceId && r.TenantId == tenantId);
        if (res != null)
        {
            res.CurrentTripId = trip.Id;
            res.CurrentTripName = trip.Name;
            res.Status = ResourceStatus.InTrip;
        }

        try
        {
            await _context.SaveChangesAsync();
            await allocationTransaction.CommitAsync();
        }
        catch (PostgresException ex) when (ex.SqlState == "40001")
        {
            await allocationTransaction.RollbackAsync();
            return Conflict(new { message = "Resource allocation changed concurrently. Please retry." });
        }
        return Ok(new
        {
            assignment.Id,
            assignment.TripId,
            assignment.ResourceId,
            ResourceName = res?.Name,
            assignment.DayNumber,
            assignment.Notes
        });
    }

    [HttpDelete("{id}/resources/{assignmentId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> UnassignResource(Guid id, Guid assignmentId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var item = await _context.TripResourceAssignments.FirstOrDefaultAsync(a => a.Id == assignmentId && a.TripId == id && a.TenantId == tenantId);
        if (item == null) return NotFound(new { message = "Resource assignment not found." });

        _context.TripResourceAssignments.Remove(item);

        var resource = await _context.Resources.FirstOrDefaultAsync(r =>
            r.Id == item.ResourceId && r.TenantId == tenantId);
        if (resource != null)
        {
            var hasAnotherActiveAssignment = await _context.TripResourceAssignments
                .Where(a => a.ResourceId == resource.Id && a.Id != item.Id && a.TenantId == tenantId)
                .Join(
                    _context.Trips.Where(t =>
                        t.TenantId == tenantId &&
                        t.Status != TripStatus.Canceled &&
                        t.Status != TripStatus.Archived &&
                        t.Status != TripStatus.Completed),
                    a => a.TripId,
                    t => t.Id,
                    (a, t) => t)
                .AnyAsync();
            if (!hasAnotherActiveAssignment)
            {
                resource.CurrentTripId = null;
                resource.CurrentTripName = null;
                resource.Status = ResourceStatus.Available;
            }
        }

        await _context.SaveChangesAsync();
        return Ok(new { message = "Resource allocation removed." });
    }

    // =========================================================================
    // TRIP OPERATIONAL EXPENSES
    // =========================================================================
    [HttpPost("{id}/expenses")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripExpenseDto>> AddExpense(Guid id, [FromBody] CreateTripExpenseRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || request.Amount <= 0)
        {
            return BadRequest(new { message = "Expense title and positive amount are required." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null) return NotFound(new { message = "Trip not found." });

        var expense = new TripExpense
        {
            TenantId = tenantId,
            TripId = trip.Id,
            Category = string.IsNullOrWhiteSpace(request.Category) ? "Other" : request.Category.Trim(),
            Title = request.Title.Trim(),
            Amount = request.Amount,
            ExpenseDate = request.ExpenseDate ?? DateTime.UtcNow,
            VendorOrPayee = request.VendorOrPayee?.Trim(),
            Notes = request.Notes?.Trim()
        };

        _context.TripExpenses.Add(expense);
        await _context.SaveChangesAsync();

        return Ok(new TripExpenseDto(
            expense.Id, expense.TripId, expense.Category, expense.Title,
            expense.Amount, expense.ExpenseDate, expense.VendorOrPayee, expense.Notes
        ));
    }

    [HttpPut("{id}/expenses/{expenseId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult<TripExpenseDto>> UpdateExpense(Guid id, Guid expenseId, [FromBody] CreateTripExpenseRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || request.Amount <= 0)
        {
            return BadRequest(new { message = "Expense title and positive amount are required." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var expense = await _context.TripExpenses
            .FirstOrDefaultAsync(e => e.Id == expenseId && e.TripId == id && e.TenantId == tenantId);
        if (expense == null) return NotFound(new { message = "Expense not found." });

        expense.Category = string.IsNullOrWhiteSpace(request.Category) ? "Other" : request.Category.Trim();
        expense.Title = request.Title.Trim();
        expense.Amount = request.Amount;
        expense.ExpenseDate = request.ExpenseDate ?? expense.ExpenseDate;
        expense.VendorOrPayee = request.VendorOrPayee?.Trim();
        expense.Notes = request.Notes?.Trim();
        await _context.SaveChangesAsync();

        return Ok(new TripExpenseDto(
            expense.Id, expense.TripId, expense.Category, expense.Title,
            expense.Amount, expense.ExpenseDate, expense.VendorOrPayee, expense.Notes
        ));
    }

    [HttpDelete("{id}/expenses/{expenseId}")]
    [Authorize(Policy = "AgencyWrite")]
    public async Task<ActionResult> DeleteExpense(Guid id, Guid expenseId)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var expense = await _context.TripExpenses.FirstOrDefaultAsync(e => e.Id == expenseId && e.TripId == id && e.TenantId == tenantId);
        if (expense == null) return NotFound(new { message = "Expense not found." });

        _context.TripExpenses.Remove(expense);
        await _context.SaveChangesAsync();
        return Ok(new { message = "Expense deleted." });
    }

    [HttpDelete("{id}")]
    [Authorize(Policy = "AgencyManage")]
    public async Task<ActionResult> DeleteTrip(Guid id)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trip = await _context.Trips.FirstOrDefaultAsync(t => t.Id == id && t.TenantId == tenantId);
        if (trip == null)
        {
            return NotFound(new { message = "Trip not found." });
        }

        trip.Status = TripStatus.Archived;
        await _context.SaveChangesAsync();
        return Ok(new { message = "Trip archived successfully." });
    }

    [HttpGet("export")]
    public async Task<IActionResult> ExportTripsCsv()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var trips = await _context.Trips
            .Where(t => t.TenantId == tenantId)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync();

        var sb = new StringBuilder();
        sb.AppendLine("Trip ID,Trip Name,Category,Origin,Destination,Start Date,End Date,Duration,Status,Total Seats,Booked Seats,Adult Price,Child Price");

        foreach (var t in trips)
        {
            var cells = new object?[]
            {
                t.TripCode,
                t.Name,
                t.Category,
                t.Origin,
                t.Destination,
                t.StartDateTime.ToString("yyyy-MM-dd"),
                t.EndDateTime.ToString("yyyy-MM-dd"),
                t.Duration,
                t.Status.ToString(),
                t.TotalSeats,
                t.BookedSeats,
                t.AdultPrice,
                t.ChildPrice
            };
            sb.AppendLine(string.Join(",", cells.Select(EscapeCsvCell)));
        }

        return File(Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", $"trips_export_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    private static string EscapeCsvCell(object? value)
    {
        var text = value?.ToString() ?? string.Empty;
        if (text.StartsWith("=", StringComparison.Ordinal) ||
            text.StartsWith("+", StringComparison.Ordinal) ||
            text.StartsWith("-", StringComparison.Ordinal) ||
            text.StartsWith("@", StringComparison.Ordinal))
        {
            text = "'" + text;
        }
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }

    private static DateTime EnsureUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Utc ? dt
        : dt.Kind == DateTimeKind.Local ? dt.ToUniversalTime()
        : DateTime.SpecifyKind(dt, DateTimeKind.Utc);

    private string GetActorName() =>
        User.FindFirst("FullName")?.Value
        ?? User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
        ?? "System";
}
