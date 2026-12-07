using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.DTOs;

namespace TravelSaas.Api.Controllers;

[AllowAnonymous]
[ApiController]
[Route("api/public/trips")]
public class PublicTripsController : ControllerBase
{
    private readonly AppDbContext _context;

    public PublicTripsController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("{slug}")]
    public async Task<ActionResult<PublicTripDto>> GetPublicTrip(string slug)
    {
        // Public queries bypass tenant filter to find trip by unique slug across published trips
        var trip = await _context.Trips.IgnoreQueryFilters()
            .Include(t => t.Schedules)
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);

        if (trip == null)
        {
            return NotFound(new { message = "This trip is currently not publicly available or has been unpublished." });
        }

        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == trip.TenantId);

        var publicItinerary = trip.Schedules
            .OrderBy(s => s.DayNumber)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .Select(s => new PublicTripScheduleDto(s.DayNumber, s.DayDate, s.TimeString, s.Activity, s.Location, s.ActivityType))
            .ToList();

        var availableSeats = Math.Max(0, trip.TotalSeats - trip.BookedSeats);
        var (isBookingOpen, cutoffReason) = EvaluateBookingWindow(trip, availableSeats);

        // Security: NEVER return internal financial margins, expenses, profit, internal team members, or private customer records!
        var publicDto = new PublicTripDto(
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
            availableSeats,
            trip.FoodInfo,
            trip.PickupDrop,
            trip.AdultPrice,
            trip.ChildPrice,
            tenant?.Name ?? "V4Journey",
            tenant?.LogoUrl,
            publicItinerary,
            trip.LastBookingDate,
            trip.Status.ToString(),
            isBookingOpen,
            cutoffReason
        );

        return Ok(publicDto);
    }

    [HttpPost("{slug}/book")]
    public async Task<ActionResult<BookingRequestDto>> SubmitBooking(string slug, [FromBody] CreatePublicBookingRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.CustomerName) || string.IsNullOrWhiteSpace(request.Phone))
        {
            return BadRequest(new { message = "Contact name and phone number are required." });
        }

        var normalizedPhone = request.Phone.Trim();
        if (!System.Text.RegularExpressions.Regex.IsMatch(normalizedPhone, @"^(\+[1-9]\d{6,14}|\d{10,15})$"))
        {
            return BadRequest(new { message = "Invalid phone number format. Provide a valid E.164 or 10-15 digit phone number." });
        }

        var passengersList = request.Passengers ?? new List<BookingPassengerInput>();
        var passengerEntities = new List<Domain.Entities.BookingRequestPassenger>();
        int adultCount = Math.Max(0, request.AdultCount);
        int childCount = Math.Max(0, request.ChildCount);

        if (passengersList.Any())
        {
            var today = DateTime.UtcNow.Date;
            adultCount = 0;
            childCount = 0;

            foreach (var p in passengersList)
            {
                if (string.IsNullOrWhiteSpace(p.FullName))
                {
                    return BadRequest(new { message = "Every passenger must have a full name." });
                }
                if (p.DateOfBirth == default || p.DateOfBirth.Date > today)
                {
                    return BadRequest(new { message = $"Invalid Date of Birth for {p.FullName}. Date of Birth cannot be in the future." });
                }

                var prefNorm = (p.FoodPreference ?? "").Trim().ToLower();
                var foodPref = (prefNorm == "veg" || prefNorm == "vegetarian") ? "Veg" : "Non-Veg";
                var age = Math.Max(0, today.Year - p.DateOfBirth.Year - (today.DayOfYear < p.DateOfBirth.DayOfYear ? 1 : 0));
                var tier = age < 12 ? "Child" : "Adult";
                if (tier == "Child") childCount++;
                else adultCount++;

                passengerEntities.Add(new Domain.Entities.BookingRequestPassenger
                {
                    FullName = p.FullName.Trim(),
                    DateOfBirth = DateTime.SpecifyKind(p.DateOfBirth.Date, DateTimeKind.Utc),
                    FoodPreference = foodPref,
                    PricingTier = tier
                });
            }
        }

        var totalRequested = passengerEntities.Any() ? passengerEntities.Count : (adultCount + childCount);
        if (totalRequested <= 0)
        {
            return BadRequest(new { message = "At least 1 passenger is required." });
        }

        var trip = await _context.Trips.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);

        if (trip == null)
        {
            return NotFound(new { message = "This trip is not publicly available." });
        }

        var availableSeats = Math.Max(0, trip.TotalSeats - trip.BookedSeats);
        var (isBookingOpen, cutoffReason) = EvaluateBookingWindow(trip, availableSeats);
        if (!isBookingOpen)
        {
            return BadRequest(new { message = cutoffReason ?? "Bookings are currently closed for this trip." });
        }

        if (totalRequested > availableSeats)
        {
            return BadRequest(new { message = $"Only {availableSeats} seat(s) remaining. Cannot request {totalRequested} seats." });
        }

        var originCity = (trip.Origin ?? string.Empty).Split(',')[0].Trim();
        if (!string.IsNullOrWhiteSpace(originCity))
        {
            var pickupCombined = $"{request.PickupPlaceName} {request.PickupAddress} {request.PickupLocation}".Trim();
            if (!string.IsNullOrWhiteSpace(pickupCombined) && !pickupCombined.Contains(originCity, StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { message = $"Pickup location must be inside {originCity}. Outside locations are not allowed." });
            }

            var dropCombined = $"{request.DropPlaceName} {request.DropAddress} {request.DropLocation}".Trim();
            if (!string.IsNullOrWhiteSpace(dropCombined) && !dropCombined.Contains(originCity, StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { message = $"Drop location must be inside {originCity}. Outside locations are not allowed." });
            }
        }

        var vegCount = passengerEntities.Any() ? passengerEntities.Count(p => p.FoodPreference == "Veg") : (request.FoodPreference == "Veg" ? totalRequested : 0);
        var nonVegCount = passengerEntities.Any() ? passengerEntities.Count(p => p.FoodPreference != "Veg") : (request.FoodPreference != "Veg" ? totalRequested : 0);

        var booking = new Domain.Entities.BookingRequest
        {
            TenantId = trip.TenantId,
            TripId = trip.Id,
            CustomerName = request.CustomerName.Trim(),
            Phone = request.Phone.Trim(),
            Email = request.Email?.Trim(),
            AdultCount = adultCount,
            ChildCount = childCount,
            PickupLocation = request.PickupAddress?.Trim() ?? request.PickupPlaceName?.Trim() ?? request.PickupLocation?.Trim(),
            PickupPlaceId = request.PickupPlaceId?.Trim(),
            PickupPlaceName = request.PickupPlaceName?.Trim(),
            PickupAddress = request.PickupAddress?.Trim(),
            PickupLat = request.PickupLat,
            PickupLng = request.PickupLng,
            DropLocation = request.DropAddress?.Trim() ?? request.DropPlaceName?.Trim() ?? request.DropLocation?.Trim(),
            DropPlaceId = request.DropPlaceId?.Trim(),
            DropPlaceName = request.DropPlaceName?.Trim(),
            DropAddress = request.DropAddress?.Trim(),
            DropLat = request.DropLat,
            DropLng = request.DropLng,
            FoodPreference = vegCount > 0 && nonVegCount > 0 ? $"Mixed ({vegCount} Veg / {nonVegCount} Non-Veg)" : (vegCount > 0 ? "Veg" : "Non-Veg"),
            Notes = request.Notes?.Trim(),
            Status = Domain.Enums.BookingRequestStatus.Confirmed,
            CreatedAt = DateTime.UtcNow,
            ReviewedAt = DateTime.UtcNow
        };

        foreach (var pe in passengerEntities)
        {
            pe.TenantId = trip.TenantId;
            pe.BookingRequestId = booking.Id;
            booking.Passengers.Add(pe);
        }

        _context.BookingRequests.Add(booking);

        var pickupDisplay = booking.PickupAddress ?? booking.PickupPlaceName ?? booking.PickupLocation;
        var dropDisplay = booking.DropAddress ?? booking.DropPlaceName ?? booking.DropLocation;

        if (passengerEntities.Any())
        {
            for (int i = 0; i < passengerEntities.Count; i++)
            {
                var p = passengerEntities[i];
                var age = Math.Max(0, DateTime.UtcNow.Year - p.DateOfBirth.Year - (DateTime.UtcNow.DayOfYear < p.DateOfBirth.DayOfYear ? 1 : 0));
                var tier = string.IsNullOrWhiteSpace(p.PricingTier) ? (age < 12 ? "Child" : "Adult") : p.PricingTier;
                var price = tier == "Child" ? trip.ChildPrice : trip.AdultPrice;

                _context.TripMembers.Add(new Domain.Entities.TripMember
                {
                    TenantId = trip.TenantId,
                    TripId = trip.Id,
                    BookingRequestId = booking.Id,
                    TravellerName = p.FullName,
                    DateOfBirth = p.DateOfBirth,
                    Age = age,
                    Gender = "Unspecified",
                    AgeGender = $"{age} / Unspecified",
                    Contact = booking.Phone,
                    Type = i == 0 ? "Main" : "Sub",
                    PickupLocation = pickupDisplay,
                    DropLocation = dropDisplay,
                    PricingTier = tier,
                    BookingStatus = "Confirmed",
                    PaymentStatus = Domain.Enums.PaymentStatus.Pending,
                    TotalAmount = price,
                    PaidAmount = 0,
                    BalanceAmount = price,
                    FoodInfo = p.FoodPreference
                });
            }
        }
        else
        {
            for (int i = 0; i < totalRequested; i++)
            {
                var isChild = i >= adultCount;
                var tier = isChild ? "Child" : "Adult";
                var price = isChild ? trip.ChildPrice : trip.AdultPrice;
                var age = isChild ? 8 : 28;

                _context.TripMembers.Add(new Domain.Entities.TripMember
                {
                    TenantId = trip.TenantId,
                    TripId = trip.Id,
                    BookingRequestId = booking.Id,
                    TravellerName = i == 0 ? booking.CustomerName : $"{booking.CustomerName} (Guest {i + 1})",
                    Age = age,
                    Gender = "Unspecified",
                    AgeGender = $"{age} / Unspecified",
                    Contact = booking.Phone,
                    Type = i == 0 ? "Main" : "Sub",
                    PickupLocation = pickupDisplay,
                    DropLocation = dropDisplay,
                    PricingTier = tier,
                    BookingStatus = "Confirmed",
                    PaymentStatus = Domain.Enums.PaymentStatus.Pending,
                    TotalAmount = price,
                    PaidAmount = 0,
                    BalanceAmount = price,
                    FoodInfo = booking.FoodPreference
                });
            }
        }

        trip.BookedSeats += totalRequested;
        trip.UpdatedAt = DateTime.UtcNow;

        _context.ActivityLogs.Add(new Domain.Entities.ActivityLog
        {
            TenantId = trip.TenantId,
            UserName = booking.CustomerName,
            Action = "PublicBookingConfirmed",
            EntityType = "Trip",
            EntityId = trip.Id,
            Description = $"Public booking from {booking.CustomerName} ({totalRequested} seat(s)) auto-confirmed and added to travellers for {trip.Name}",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();

        var paxDtos = booking.Passengers.Select(p =>
        {
            var age = Math.Max(0, DateTime.UtcNow.Year - p.DateOfBirth.Year - (DateTime.UtcNow.DayOfYear < p.DateOfBirth.DayOfYear ? 1 : 0));
            return new BookingPassengerDto(p.Id, p.FullName, p.DateOfBirth, p.FoodPreference, p.PricingTier, age);
        }).ToList();

        return Ok(new BookingRequestDto(
            booking.Id,
            booking.TripId,
            booking.CustomerName,
            booking.Phone,
            booking.Email,
            booking.AdultCount,
            booking.ChildCount,
            booking.AdultCount + booking.ChildCount,
            booking.PickupLocation,
            booking.FoodPreference,
            booking.Notes,
            booking.Status.ToString(),
            booking.CreatedAt,
            booking.ReviewedAt,
            vegCount,
            nonVegCount,
            booking.PickupPlaceId,
            booking.PickupPlaceName,
            booking.PickupAddress,
            booking.PickupLat,
            booking.PickupLng,
            booking.DropLocation,
            booking.DropPlaceId,
            booking.DropPlaceName,
            booking.DropAddress,
            booking.DropLat,
            booking.DropLng,
            paxDtos
        ));
    }

    private static (bool IsOpen, string? Reason) EvaluateBookingWindow(Domain.Entities.Trip trip, int availableSeats)
    {
        if (trip.Status == Domain.Enums.TripStatus.Canceled)
            return (false, "This trip has been cancelled.");
        if (trip.Status == Domain.Enums.TripStatus.Completed || trip.Status == Domain.Enums.TripStatus.Archived)
            return (false, "This trip has already completed.");
        if (trip.Status == Domain.Enums.TripStatus.Active)
            return (false, "This trip has already started and is no longer accepting bookings.");
        if (trip.Status != Domain.Enums.TripStatus.Upcoming)
            return (false, "Bookings are not open yet.");
        if (availableSeats <= 0)
            return (false, "Sold out — no seats remaining.");
        if (trip.LastBookingDate.HasValue && DateTime.UtcNow > trip.LastBookingDate.Value.Date.AddDays(1).AddSeconds(-1))
            return (false, $"Booking closed on {trip.LastBookingDate.Value:dd MMM yyyy}.");
        return (true, null);
    }
}

