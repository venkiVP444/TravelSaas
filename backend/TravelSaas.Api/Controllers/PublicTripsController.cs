using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.DTOs;
using TravelSaas.Api.Domain.Entities;
using TravelSaas.Api.Domain.Enums;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Controllers;

[AllowAnonymous]
[ApiController]
[Route("api/public/trips")]
public class PublicTripsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly IFileStorageService _fileStorage;
    private readonly INotificationDispatcher _notifications;
    private readonly ILogger<PublicTripsController> _logger;

    public PublicTripsController(
        AppDbContext context,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        IFileStorageService fileStorage,
        INotificationDispatcher notifications,
        ILogger<PublicTripsController> logger)
    {
        _context = context;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _fileStorage = fileStorage;
        _notifications = notifications;
        _logger = logger;
    }

    [HttpGet("/api/public/files/{tenantId:guid}/{folder}/{fileName}")]
    [AllowAnonymous]
    public async Task<IActionResult> GetPublicAsset(
        Guid tenantId,
        string folder,
        string fileName)
    {
        if (!string.Equals(folder, "thumbnails", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(folder, "logos", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(folder, "general", StringComparison.OrdinalIgnoreCase))
        {
            return NotFound();
        }

        var tenantExists = await _context.Tenants.IgnoreQueryFilters()
            .AnyAsync(t => t.Id == tenantId && t.IsActive);
        if (!tenantExists)
        {
            return NotFound();
        }

        var fileUrl = $"/uploads/{tenantId}/{folder}/{fileName}";
        var fileData = await _fileStorage.GetFileAsync(fileUrl, tenantId);
        if (fileData == null)
        {
            return NotFound();
        }
        return File(fileData.Value.fileStream, fileData.Value.contentType, fileData.Value.fileName);
    }

    [HttpGet("/api/public/agencies/{agencySlug}")]
    [AllowAnonymous]
    public async Task<ActionResult> GetPublicAgencyCatalog(string agencySlug)
    {
        var normalized = (agencySlug ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return NotFound(new { message = "Agency not found." });
        }

        var tenant = await _context.Tenants.AsNoTracking()
            .FirstOrDefaultAsync(t => t.Slug.ToLower() == normalized && t.IsActive && t.Status != "Suspended");
        if (tenant == null)
        {
            return NotFound(new { message = "Agency storefront not found or unavailable." });
        }

        string displayName = tenant.Name;
        string primaryColor = "#ff4500";
        string? businessEmail = null;
        string? contactPhone = null;
        string? website = null;
        string? description = null;
        if (!string.IsNullOrWhiteSpace(tenant.ProfileJson))
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(tenant.ProfileJson);
                var root = doc.RootElement;
                if (root.TryGetProperty("displayName", out var dn) && !string.IsNullOrWhiteSpace(dn.GetString()))
                    displayName = dn.GetString()!;
                if (root.TryGetProperty("primaryColor", out var pc) && !string.IsNullOrWhiteSpace(pc.GetString()))
                    primaryColor = pc.GetString()!;
                if (root.TryGetProperty("businessEmail", out var be) && !string.IsNullOrWhiteSpace(be.GetString()))
                    businessEmail = be.GetString();
                if (root.TryGetProperty("contactPhone", out var cp) && !string.IsNullOrWhiteSpace(cp.GetString()))
                    contactPhone = cp.GetString();
                if (root.TryGetProperty("website", out var ws) && !string.IsNullOrWhiteSpace(ws.GetString()))
                    website = ws.GetString();
                if (root.TryGetProperty("description", out var desc) && !string.IsNullOrWhiteSpace(desc.GetString()))
                    description = desc.GetString();
            }
            catch { }
        }

        var catalogNow = DateTime.UtcNow;
        var trips = await _context.Trips.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(t =>
                t.TenantId == tenant.Id &&
                t.IsPublished &&
                t.Status == TripStatus.Upcoming &&
                t.StartDateTime > catalogNow)
            .OrderBy(t => t.StartDateTime)
            .Select(t => new
            {
                t.TripCode,
                t.Name,
                t.PublicSlug,
                t.ThumbnailUrl,
                t.Category,
                t.Origin,
                t.Destination,
                t.Via,
                t.StartDateTime,
                t.EndDateTime,
                t.Duration,
                t.AdultPrice,
                t.ChildPrice,
                t.TotalSeats,
                t.BookedSeats,
                t.IsUnlimitedSeats,
                AvailableSeats = t.IsUnlimitedSeats ? 999999 : Math.Max(0, t.TotalSeats - t.BookedSeats),
                t.AllowTokenPayment,
                t.TokenAmount,
                Status = t.Status.ToString(),
                t.LastBookingDate
            })
            .ToListAsync();

        return Ok(new
        {
            agency = new
            {
                name = displayName,
                slug = tenant.Slug,
                logoUrl = tenant.LogoUrl,
                primaryColor,
                businessEmail,
                contactPhone,
                website,
                description
            },
            trips
        });
    }

    [HttpGet("{slug}")]
    public async Task<ActionResult<PublicTripDto>> GetPublicTrip(string slug)
    {
        // Public queries bypass tenant filter to find trip by unique slug across published trips
        var trip = await _context.Trips.IgnoreQueryFilters()
            .Include(t => t.Schedules)
            .Include(t => t.RoutePoints)
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);

        if (trip == null)
        {
            return NotFound(new { message = "This trip is currently not publicly available or has been unpublished." });
        }

        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == trip.TenantId);
        string? primaryColor = null;
        if (!string.IsNullOrWhiteSpace(tenant?.ProfileJson))
        {
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(tenant.ProfileJson);
                if (doc.RootElement.TryGetProperty("primaryColor", out var pc))
                    primaryColor = pc.GetString();
            }
            catch { }
        }

        var publicItinerary = trip.Schedules
            .OrderBy(s => s.DayNumber)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .Select(s => new PublicTripScheduleDto(s.DayNumber, s.DayDate, s.TimeString, s.Activity, s.Location, s.ActivityType))
            .ToList();

        var availableSeats = trip.IsUnlimitedSeats ? 999999 : Math.Max(0, trip.TotalSeats - trip.BookedSeats);
        var (isBookingOpen, cutoffReason) = EvaluateBookingWindow(trip, availableSeats);
        var routePoints = trip.RoutePoints
            .OrderBy(p => p.SortOrder)
            .ThenBy(p => p.Name)
            .Select(p => new PublicRoutePointDto(
                p.PointType.ToString(),
                p.Name,
                p.Address,
                p.PlaceId,
                p.Latitude,
                p.Longitude,
                p.SortOrder
            ))
            .ToList();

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
            cutoffReason,
            trip.IsUnlimitedSeats,
            routePoints,
            trip.AllowTokenPayment,
            trip.TokenAmount,
            primaryColor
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
            .Include(t => t.RoutePoints)
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);

        if (trip == null)
        {
            return NotFound(new { message = "This trip is not publicly available." });
        }

        var availableSeats = trip.IsUnlimitedSeats ? 999999 : Math.Max(0, trip.TotalSeats - trip.BookedSeats);
        var (isBookingOpen, cutoffReason) = EvaluateBookingWindow(trip, availableSeats);
        if (!isBookingOpen)
        {
            return BadRequest(new { message = cutoffReason ?? "Bookings are currently closed for this trip." });
        }

        if (!trip.IsUnlimitedSeats && totalRequested > availableSeats)
        {
            return BadRequest(new { message = $"Only {availableSeats} seat(s) remaining. Cannot request {totalRequested} seats." });
        }

        var pickupPoints = trip.RoutePoints.Where(p => p.PointType == Domain.Enums.RoutePointType.Pickup).ToList();
        var dropPoints = trip.RoutePoints.Where(p => p.PointType == Domain.Enums.RoutePointType.Drop).ToList();

        if (pickupPoints.Any() && !string.IsNullOrWhiteSpace(request.PickupPlaceId ?? request.PickupPlaceName))
        {
            var selectedPickup = request.PickupPlaceId?.Trim();
            var selectedPickupName = request.PickupPlaceName?.Trim();
            var validPickup = pickupPoints.Any(p =>
                (!string.IsNullOrWhiteSpace(selectedPickup) && p.PlaceId == selectedPickup) ||
                (!string.IsNullOrWhiteSpace(selectedPickupName) && p.Name.Equals(selectedPickupName, StringComparison.OrdinalIgnoreCase)));
            if (!validPickup)
            {
                return BadRequest(new { message = "The selected pickup location is not configured for this trip." });
            }
        }

        if (pickupPoints.Any() && string.IsNullOrWhiteSpace(request.PickupPlaceId ?? request.PickupPlaceName))
        {
            return BadRequest(new { message = "Please select a valid pickup location for this trip." });
        }

        if (dropPoints.Any() && !string.IsNullOrWhiteSpace(request.DropPlaceId ?? request.DropPlaceName))
        {
            var selectedDrop = request.DropPlaceId?.Trim();
            var selectedDropName = request.DropPlaceName?.Trim();
            var validDrop = dropPoints.Any(p =>
                (!string.IsNullOrWhiteSpace(selectedDrop) && p.PlaceId == selectedDrop) ||
                (!string.IsNullOrWhiteSpace(selectedDropName) && p.Name.Equals(selectedDropName, StringComparison.OrdinalIgnoreCase)));
            if (!validDrop)
            {
                return BadRequest(new { message = "The selected drop location is not configured for this trip." });
            }
        }

        if (dropPoints.Any() && string.IsNullOrWhiteSpace(request.DropPlaceId ?? request.DropPlaceName))
        {
            return BadRequest(new { message = "Please select a valid drop location for this trip." });
        }

        var vegCount = passengerEntities.Any() ? passengerEntities.Count(p => p.FoodPreference == "Veg") : (request.FoodPreference == "Veg" ? totalRequested : 0);
        var nonVegCount = passengerEntities.Any() ? passengerEntities.Count(p => p.FoodPreference != "Veg") : (request.FoodPreference != "Veg" ? totalRequested : 0);

        var idempotencyKey = string.IsNullOrWhiteSpace(request.IdempotencyKey)
            ? Guid.NewGuid().ToString("N")
            : request.IdempotencyKey.Trim();

        var existingBooking = await _context.BookingRequests
            .IgnoreQueryFilters()
            .Include(b => b.Passengers)
            .FirstOrDefaultAsync(b =>
                b.TenantId == trip.TenantId &&
                b.TripId == trip.Id &&
                b.PaymentIdempotencyKey == idempotencyKey);
        if (existingBooking != null)
        {
            return await BuildBookingResponse(existingBooking, vegCount, nonVegCount);
        }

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
            Status = Domain.Enums.BookingRequestStatus.Pending,
            PaymentStatus = Domain.Enums.BookingPaymentStatus.Pending,
            PaymentIdempotencyKey = idempotencyKey,
            TotalAmount = passengerEntities.Count > 0
                ? passengerEntities.Sum(p => p.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice)
                : (adultCount * trip.AdultPrice) + (childCount * trip.ChildPrice),
            CreatedAt = DateTime.UtcNow,
            ReviewedAt = null
        };

        foreach (var pe in passengerEntities)
        {
            pe.TenantId = trip.TenantId;
            pe.BookingRequestId = booking.Id;
            booking.Passengers.Add(pe);
        }

        _context.BookingRequests.Add(booking);
        _context.TripMembers.AddRange(BuildPublicTripMembers(trip, booking, isConfirmed: false));
        _context.BookingPayments.Add(new BookingPayment
        {
            TenantId = trip.TenantId,
            BookingRequestId = booking.Id,
            TripId = trip.Id,
            Provider = "None",
            Status = BookingPaymentStatus.Pending,
            Amount = booking.TotalAmount,
            Currency = "INR",
            IdempotencyKey = idempotencyKey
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
            paxDtos,
            booking.PaymentStatus.ToString(),
            booking.TotalAmount,
            booking.PaidAmount,
            booking.PaymentReference
        ));
    }

    [HttpPost("{slug}/payment/initiate")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthPolicy")]
    [AllowAnonymous]
    public async Task<ActionResult<InitiatePublicPaymentResponse>> InitiatePayment(
        string slug,
        [FromBody] InitiatePublicPaymentRequest request)
    {
        var trip = await _context.Trips.IgnoreQueryFilters()
            .Include(t => t.RoutePoints)
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);
        if (trip == null)
        {
            return NotFound(new { message = "This trip is not publicly available." });
        }
        var (isBookingOpen, cutoffReason) = EvaluateBookingWindow(
            trip,
            trip.IsUnlimitedSeats ? 999999 : Math.Max(0, trip.TotalSeats - trip.BookedSeats));
        if (!isBookingOpen)
        {
            return BadRequest(new { message = cutoffReason ?? "Bookings are currently closed for this trip." });
        }

        var booking = await _context.BookingRequests.IgnoreQueryFilters()
            .Include(b => b.Passengers)
            .FirstOrDefaultAsync(b =>
                b.Id == request.BookingId &&
                b.TripId == trip.Id &&
                b.TenantId == trip.TenantId);
        if (booking == null)
        {
            return NotFound(new { message = "Booking not found." });
        }
        if (booking.Status == BookingRequestStatus.Confirmed)
        {
            return Ok(new InitiatePublicPaymentResponse(
                booking.Id, Guid.Empty, "Confirmed", booking.PaymentProvider ?? "None",
                null, booking.PaymentReference, booking.PaidAmount, "INR",
                "This booking is already confirmed."));
        }

        var payment = await _context.BookingPayments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p =>
                p.BookingRequestId == booking.Id &&
                p.TenantId == trip.TenantId);
        if (payment == null)
        {
            return NotFound(new { message = "Payment record not found." });
        }
        if (!string.IsNullOrWhiteSpace(request.IdempotencyKey) &&
            !string.Equals(request.IdempotencyKey.Trim(), booking.PaymentIdempotencyKey, StringComparison.Ordinal))
        {
            return Conflict(new InitiatePublicPaymentResponse(
                booking.Id, payment.Id, "Blocked", "None", null, null,
                booking.TotalAmount, "INR",
                "The supplied idempotency key does not match this booking."));
        }
        var isTokenPayment = string.Equals(request.PaymentType?.Trim(), "Token", StringComparison.OrdinalIgnoreCase);
        var seatsCount = Math.Max(1, booking.AdultCount + booking.ChildCount);
        decimal chargeAmount = booking.TotalAmount;
        if (isTokenPayment)
        {
            if (!trip.AllowTokenPayment || !trip.TokenAmount.HasValue || trip.TokenAmount.Value <= 0)
            {
                return BadRequest(new InitiatePublicPaymentResponse(
                    booking.Id, payment.Id, "Blocked", "None", null, null,
                    booking.TotalAmount, "INR",
                    "Token advance booking is not enabled for this trip."));
            }
            var tokenTotal = decimal.Round(trip.TokenAmount.Value * seatsCount, 2, MidpointRounding.AwayFromZero);
            if (tokenTotal <= 0 || tokenTotal >= booking.TotalAmount)
            {
                return BadRequest(new InitiatePublicPaymentResponse(
                    booking.Id, payment.Id, "Blocked", "None", null, null,
                    booking.TotalAmount, "INR",
                    "Token advance amount must be less than the full booking total."));
            }
            chargeAmount = tokenTotal;
        }

        if (payment.Status == BookingPaymentStatus.PaymentInitiated &&
            !string.IsNullOrWhiteSpace(payment.ExternalReference) &&
            payment.Amount == chargeAmount)
        {
            return Ok(new InitiatePublicPaymentResponse(
                booking.Id,
                payment.Id,
                "PaymentInitiated",
                payment.Provider,
                $"https://api.razorpay.com/v1/payments?order_id={Uri.EscapeDataString(payment.ExternalReference)}",
                payment.ExternalReference,
                payment.Amount,
                "INR",
                "Existing payment order reused.",
                _configuration["Payments:Razorpay:KeyId"]));
        }

        payment.Amount = chargeAmount;
        payment.UpdatedAt = DateTime.UtcNow;

        var provider = (_configuration["Payments:Provider"] ?? "None").Trim();
        if (provider.Equals("None", StringComparison.OrdinalIgnoreCase) ||
            string.IsNullOrWhiteSpace(_configuration["Payments:Razorpay:KeyId"]) ||
            string.IsNullOrWhiteSpace(_configuration["Payments:Razorpay:KeySecret"]))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new InitiatePublicPaymentResponse(
                    booking.Id, payment.Id, "Blocked", "None", null, null,
                    booking.TotalAmount, "INR",
                    "Online payment provider is not configured. The booking will remain unconfirmed until a verified payment is received."));
        }

        if (!provider.Equals("Razorpay", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new InitiatePublicPaymentResponse(
                booking.Id, payment.Id, "Blocked", provider, null, null,
                booking.TotalAmount, "INR",
                $"Payment provider '{provider}' is not implemented in this deployment."));
        }

        var keyId = _configuration["Payments:Razorpay:KeyId"]!;
        var keySecret = _configuration["Payments:Razorpay:KeySecret"]!;
        var amountPaise = decimal.ToInt64(decimal.Round(chargeAmount * 100, MidpointRounding.AwayFromZero));
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue(
                "Basic",
                Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes($"{keyId}:{keySecret}")));

        var payload = System.Text.Json.JsonSerializer.Serialize(new
        {
            amount = amountPaise,
            currency = "INR",
            receipt = $"v4j-{booking.Id:N}",
            notes = new
            {
                bookingId = booking.Id.ToString(),
                tripId = trip.Id.ToString(),
                idempotencyKey = booking.PaymentIdempotencyKey
            }
        });

        using var response = await client.PostAsync(
            "https://api.razorpay.com/v1/orders",
            new StringContent(payload, System.Text.Encoding.UTF8, "application/json"));
        var responseBody = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
        {
            booking.PaymentStatus = BookingPaymentStatus.PaymentFailed;
            payment.Status = BookingPaymentStatus.PaymentFailed;
            payment.FailureReason = "Payment provider order creation failed.";
            payment.UpdatedAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();
            return StatusCode(StatusCodes.Status502BadGateway,
                new InitiatePublicPaymentResponse(
                    booking.Id, payment.Id, "PaymentFailed", "Razorpay", null, null,
                    booking.TotalAmount, "INR",
                    "Payment provider could not create an order. Please try again."));
        }

        using var document = System.Text.Json.JsonDocument.Parse(responseBody);
        var root = document.RootElement;
        var externalReference = root.TryGetProperty("id", out var idElement)
            ? idElement.GetString()
            : null;
        var checkoutUrl = externalReference == null
            ? null
            : $"https://api.razorpay.com/v1/payments?order_id={Uri.EscapeDataString(externalReference)}";

        booking.PaymentStatus = BookingPaymentStatus.PaymentInitiated;
        booking.PaymentProvider = "Razorpay";
        booking.PaymentReference = externalReference;
        booking.PaymentInitiatedAt = DateTime.UtcNow;
        payment.Provider = "Razorpay";
        payment.Status = BookingPaymentStatus.PaymentInitiated;
        payment.ExternalReference = externalReference;
        payment.UpdatedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();

        return Ok(new InitiatePublicPaymentResponse(
            booking.Id,
            payment.Id,
            "PaymentInitiated",
            "Razorpay",
            checkoutUrl,
            externalReference,
            chargeAmount,
            "INR",
            null,
            keyId));
    }

    [HttpPost("{slug}/payment/verify")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("AuthPolicy")]
    [AllowAnonymous]
    public async Task<IActionResult> VerifyCheckoutPayment(
        string slug,
        [FromBody] VerifyRazorpayPaymentRequest request)
    {
        var keySecret = _configuration["Payments:Razorpay:KeySecret"];
        if (string.IsNullOrWhiteSpace(keySecret))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new { message = "Online payment verification is not configured." });
        }

        if (string.IsNullOrWhiteSpace(request.RazorpayOrderId) ||
            string.IsNullOrWhiteSpace(request.RazorpayPaymentId) ||
            string.IsNullOrWhiteSpace(request.RazorpaySignature))
        {
            return BadRequest(new { message = "Order ID, payment ID, and signature are required." });
        }

        var trip = await _context.Trips.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.PublicSlug == slug && t.IsPublished);
        if (trip == null)
        {
            return NotFound(new { message = "This trip is not publicly available." });
        }

        var booking = await _context.BookingRequests.IgnoreQueryFilters()
            .FirstOrDefaultAsync(b =>
                b.Id == request.BookingId &&
                b.TripId == trip.Id &&
                b.TenantId == trip.TenantId);
        if (booking == null)
        {
            return NotFound(new { message = "Booking not found." });
        }

        var payment = await _context.BookingPayments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p =>
                p.BookingRequestId == booking.Id &&
                p.TenantId == trip.TenantId &&
                p.ExternalReference == request.RazorpayOrderId.Trim());
        if (payment == null)
        {
            return NotFound(new { message = "Payment order does not match this booking." });
        }

        if (!RazorpaySignatureService.VerifyCheckoutSignature(
                request.RazorpayOrderId,
                request.RazorpayPaymentId,
                request.RazorpaySignature,
                keySecret))
        {
            return Unauthorized(new { message = "Invalid payment signature. Booking remains unconfirmed." });
        }

        var expectedMinor = decimal.ToInt64(decimal.Round(payment.Amount * 100, MidpointRounding.AwayFromZero));
        await ConfirmVerifiedBookingPayment(payment, request.RazorpayPaymentId.Trim(), expectedMinor, "INR");

        var refreshed = await _context.BookingRequests.IgnoreQueryFilters()
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.Id == booking.Id);
        return Ok(new
        {
            bookingId = booking.Id,
            status = refreshed?.Status.ToString() ?? booking.Status.ToString(),
            paymentStatus = refreshed?.PaymentStatus.ToString() ?? booking.PaymentStatus.ToString(),
            paymentReference = request.RazorpayPaymentId.Trim(),
            message = "Payment signature verified and booking confirmation processed."
        });
    }

    [HttpPost("/api/public/payments/{provider}/callback")]
    [AllowAnonymous]
    public async Task<IActionResult> PaymentCallback(string provider)
    {
        if (!provider.Equals("Razorpay", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Unsupported payment provider." });
        }

        var webhookSecret = _configuration["Payments:Razorpay:WebhookSecret"];
        if (string.IsNullOrWhiteSpace(webhookSecret))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new { message = "Payment webhook verification is not configured." });
        }

        var signature = Request.Headers["X-Razorpay-Signature"].ToString();
        if (string.IsNullOrWhiteSpace(signature))
        {
            return Unauthorized(new { message = "Missing payment webhook signature." });
        }

        Request.EnableBuffering();
        using var reader = new StreamReader(Request.Body, leaveOpen: true);
        var rawBody = await reader.ReadToEndAsync();
        Request.Body.Position = 0;

        if (!RazorpaySignatureService.VerifyWebhookSignature(rawBody, signature, webhookSecret))
        {
            return Unauthorized(new { message = "Invalid payment webhook signature." });
        }

        var payloadHash = RazorpaySignatureService.ComputeSha256Hex(rawBody);
        var eventIdHeader = Request.Headers["X-Razorpay-Event-Id"].ToString().Trim();
        var eventId = string.IsNullOrWhiteSpace(eventIdHeader) ? $"sha256:{payloadHash}" : eventIdHeader;

        System.Text.Json.JsonDocument document;
        try
        {
            document = System.Text.Json.JsonDocument.Parse(rawBody);
        }
        catch (System.Text.Json.JsonException)
        {
            return BadRequest(new { message = "Malformed webhook JSON payload." });
        }

        using (document)
        {
            var root = document.RootElement;
            if (!root.TryGetProperty("event", out var eventElement) ||
                eventElement.ValueKind != System.Text.Json.JsonValueKind.String)
            {
                return Ok(new { message = "Webhook acknowledged; event does not confirm payment." });
            }

            var eventName = eventElement.GetString() ?? string.Empty;

            // Duplicate webhook event protection (persisted unique constraint on Provider + EventId)
            var existingEvent = await _context.PaymentWebhookEvents
                .FirstOrDefaultAsync(e => e.Provider == "Razorpay" && e.EventId == eventId);
            if (existingEvent != null)
            {
                existingEvent.AttemptCount += 1;
                await _context.SaveChangesAsync();
                return Ok(new
                {
                    status = "duplicate",
                    eventId,
                    message = "Webhook event already processed."
                });
            }

            var webhookRecord = new PaymentWebhookEvent
            {
                Provider = "Razorpay",
                EventId = eventId,
                EventType = eventName,
                Status = "Received",
                PayloadHash = payloadHash,
                ReceivedAt = DateTime.UtcNow
            };
            _context.PaymentWebhookEvents.Add(webhookRecord);
            await _context.SaveChangesAsync();

            try
            {
                if (eventName == "payment.failed" ||
                    eventName == "payment.cancelled" ||
                    eventName == "refund.processed" ||
                    eventName == "refund.failed")
                {
                    var entityKey = (eventName == "refund.processed" || eventName == "refund.failed") ? "refund" : "payment";
                    if (!root.TryGetProperty("payload", out var payloadEl) ||
                        !payloadEl.TryGetProperty(entityKey, out var wrapperEl) ||
                        !wrapperEl.TryGetProperty("entity", out var rootEntity))
                    {
                        webhookRecord.Status = "Failed";
                        webhookRecord.ErrorMessage = $"Missing payload.{entityKey}.entity";
                        webhookRecord.ProcessedAt = DateTime.UtcNow;
                        await _context.SaveChangesAsync();
                        return BadRequest(new { message = webhookRecord.ErrorMessage });
                    }

                    var lifecycleOrderId = rootEntity.TryGetProperty("order_id", out var orderElement)
                        ? orderElement.GetString()
                        : null;
                    var externalId = rootEntity.TryGetProperty("id", out var externalElement)
                        ? externalElement.GetString()
                        : null;
                    var paymentIdForRefund = rootEntity.TryGetProperty("payment_id", out var payIdEl)
                        ? payIdEl.GetString()
                        : null;

                    webhookRecord.ExternalOrderId = lifecycleOrderId;
                    if (entityKey == "refund")
                    {
                        webhookRecord.ExternalRefundId = externalId;
                        webhookRecord.ExternalPaymentId = paymentIdForRefund;
                    }
                    else
                    {
                        webhookRecord.ExternalPaymentId = externalId;
                    }

                    var lifecyclePayment = await _context.BookingPayments.IgnoreQueryFilters()
                        .FirstOrDefaultAsync(p =>
                            (!string.IsNullOrWhiteSpace(lifecycleOrderId) && p.ExternalReference == lifecycleOrderId) ||
                            (!string.IsNullOrWhiteSpace(paymentIdForRefund) && p.ProviderTransactionId == paymentIdForRefund) ||
                            (!string.IsNullOrWhiteSpace(externalId) && p.ProviderTransactionId == externalId));

                    if (lifecyclePayment == null)
                    {
                        webhookRecord.Status = "Ignored";
                        webhookRecord.ErrorMessage = "No matching booking payment found.";
                        webhookRecord.ProcessedAt = DateTime.UtcNow;
                        await _context.SaveChangesAsync();
                        return Ok(new { message = "Payment lifecycle event recorded; no matching payment." });
                    }

                    webhookRecord.TenantId = lifecyclePayment.TenantId;
                    var booking = await _context.BookingRequests.IgnoreQueryFilters()
                        .FirstOrDefaultAsync(b => b.Id == lifecyclePayment.BookingRequestId);

                    if (eventName == "payment.failed")
                    {
                        if (lifecyclePayment.Status != BookingPaymentStatus.Confirmed &&
                            (booking == null || booking.Status != BookingRequestStatus.Confirmed))
                        {
                            lifecyclePayment.Status = BookingPaymentStatus.PaymentFailed;
                            lifecyclePayment.FailureReason = "Payment failed at provider.";
                            if (booking != null)
                            {
                                booking.PaymentStatus = BookingPaymentStatus.PaymentFailed;
                            }
                        }
                    }
                    else if (eventName == "payment.cancelled")
                    {
                        if (lifecyclePayment.Status != BookingPaymentStatus.Confirmed &&
                            (booking == null || booking.Status != BookingRequestStatus.Confirmed))
                        {
                            lifecyclePayment.Status = BookingPaymentStatus.PaymentCancelled;
                            lifecyclePayment.FailureReason = "Payment cancelled at provider.";
                            if (booking != null)
                            {
                                booking.PaymentStatus = BookingPaymentStatus.PaymentCancelled;
                            }
                        }
                    }
                    else if (eventName == "refund.failed")
                    {
                        var refundRecord = !string.IsNullOrWhiteSpace(externalId)
                            ? await _context.BookingRefunds.IgnoreQueryFilters()
                                .FirstOrDefaultAsync(r => r.TenantId == lifecyclePayment.TenantId && r.ProviderRefundId == externalId)
                            : null;
                        if (refundRecord != null)
                        {
                            refundRecord.Status = "Failed";
                            refundRecord.FailureReason = "Provider reported refund failure.";
                            refundRecord.UpdatedAt = DateTime.UtcNow;
                        }
                        if (lifecyclePayment.Status != BookingPaymentStatus.Refunded)
                        {
                            lifecyclePayment.Status = BookingPaymentStatus.RefundFailed;
                            lifecyclePayment.FailureReason = "Provider reported refund failure.";
                            if (booking != null)
                            {
                                booking.PaymentStatus = BookingPaymentStatus.RefundFailed;
                            }
                        }
                    }
                    else if (eventName == "refund.processed" && booking != null)
                    {
                        var refundAmountMinor = rootEntity.TryGetProperty("amount", out var refundAmountElement) &&
                                                refundAmountElement.TryGetInt64(out var parsedMinor)
                            ? parsedMinor
                            : 0;
                        var refundAmount = refundAmountMinor > 0
                            ? Math.Round(refundAmountMinor / 100m, 2, MidpointRounding.AwayFromZero)
                            : Math.Max(0, lifecyclePayment.Amount - lifecyclePayment.RefundedAmount);

                        await ProcessVerifiedRefundAsync(
                            lifecyclePayment,
                            booking,
                            externalId,
                            refundAmount,
                            $"webhook:{eventId}");
                    }

                    lifecyclePayment.UpdatedAt = DateTime.UtcNow;
                    webhookRecord.Status = "Processed";
                    webhookRecord.ProcessedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                    return Ok(new { message = "Payment lifecycle event recorded.", eventId });
                }

                if (eventName != "payment.captured")
                {
                    webhookRecord.Status = "Ignored";
                    webhookRecord.ProcessedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                    return Ok(new { message = "Webhook acknowledged; event does not confirm payment." });
                }

                if (!root.TryGetProperty("payload", out var capPayload) ||
                    !capPayload.TryGetProperty("payment", out var capPayment) ||
                    !capPayment.TryGetProperty("entity", out var capEntity))
                {
                    webhookRecord.Status = "Failed";
                    webhookRecord.ErrorMessage = "Missing payload.payment.entity";
                    webhookRecord.ProcessedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                    return BadRequest(new { message = webhookRecord.ErrorMessage });
                }

                var orderId = capEntity.TryGetProperty("order_id", out var oEl) ? oEl.GetString() : null;
                var transactionId = capEntity.TryGetProperty("id", out var tEl) ? tEl.GetString() : null;
                var amountMinor = capEntity.TryGetProperty("amount", out var aEl) && aEl.TryGetInt64(out var amt) ? amt : -1;
                var currency = capEntity.TryGetProperty("currency", out var cEl) ? cEl.GetString() : "INR";

                webhookRecord.ExternalOrderId = orderId;
                webhookRecord.ExternalPaymentId = transactionId;

                if (string.IsNullOrWhiteSpace(orderId) || amountMinor <= 0)
                {
                    webhookRecord.Status = "Failed";
                    webhookRecord.ErrorMessage = "Webhook missing order_id or valid amount.";
                    webhookRecord.ProcessedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                    return BadRequest(new { message = webhookRecord.ErrorMessage });
                }

                var payment = await _context.BookingPayments.IgnoreQueryFilters()
                    .FirstOrDefaultAsync(p => p.ExternalReference == orderId);
                if (payment == null)
                {
                    webhookRecord.Status = "Failed";
                    webhookRecord.ErrorMessage = "Payment order not associated with a booking.";
                    webhookRecord.ProcessedAt = DateTime.UtcNow;
                    await _context.SaveChangesAsync();
                    return NotFound(new { message = "Payment order is not associated with a booking." });
                }

                webhookRecord.TenantId = payment.TenantId;
                await ConfirmVerifiedBookingPayment(payment, transactionId, amountMinor, currency);

                webhookRecord.Status = "Processed";
                webhookRecord.ProcessedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                return Ok(new { message = "Payment verified and booking confirmation processed.", eventId });
            }
            catch (Exception ex)
            {
                webhookRecord.Status = "Failed";
                webhookRecord.ErrorMessage = ex.Message.Length > 240 ? ex.Message[..240] : ex.Message;
                webhookRecord.ProcessedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                _logger.LogError(ex, "Webhook {EventId} ({EventType}) failed processing.", eventId, eventName);
                throw;
            }
        }
    }

    private async Task ProcessVerifiedRefundAsync(
        BookingPayment lifecyclePayment,
        BookingRequest booking,
        string? providerRefundId,
        decimal refundAmount,
        string idempotencyKey)
    {
        if (refundAmount <= 0)
        {
            return;
        }

        // Duplicate refund callback protection
        if (!string.IsNullOrWhiteSpace(providerRefundId))
        {
            var alreadyProcessed = await _context.BookingRefunds.IgnoreQueryFilters()
                .AnyAsync(r =>
                    r.TenantId == lifecyclePayment.TenantId &&
                    r.ProviderRefundId == providerRefundId &&
                    r.Status == "Processed");
            if (alreadyProcessed)
            {
                return;
            }
        }

        await using var refundTransaction =
            await _context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);

        var currentPayment = await _context.BookingPayments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.Id == lifecyclePayment.Id);
        if (currentPayment == null || currentPayment.Status == BookingPaymentStatus.Refunded)
        {
            await refundTransaction.CommitAsync();
            return;
        }

        var remainingRefundable = Math.Max(0, currentPayment.Amount - currentPayment.RefundedAmount);
        var effectiveRefund = Math.Min(remainingRefundable, refundAmount);
        if (effectiveRefund <= 0)
        {
            await refundTransaction.CommitAsync();
            return;
        }

        var newRefundedTotal = currentPayment.RefundedAmount + effectiveRefund;
        var fullRefund = newRefundedTotal >= currentPayment.Amount;

        var refundRecord = !string.IsNullOrWhiteSpace(providerRefundId)
            ? await _context.BookingRefunds.IgnoreQueryFilters()
                .FirstOrDefaultAsync(r => r.TenantId == currentPayment.TenantId && r.ProviderRefundId == providerRefundId)
            : null;
        if (refundRecord == null)
        {
            refundRecord = new BookingRefund
            {
                TenantId = currentPayment.TenantId,
                BookingPaymentId = currentPayment.Id,
                BookingRequestId = booking.Id,
                TripId = currentPayment.TripId,
                Provider = currentPayment.Provider,
                ProviderRefundId = providerRefundId,
                IdempotencyKey = idempotencyKey,
                Amount = effectiveRefund,
                Currency = currentPayment.Currency,
                RefundType = fullRefund ? "Full" : "Partial",
                Status = "Processed",
                ProcessedAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _context.BookingRefunds.Add(refundRecord);
        }
        else
        {
            refundRecord.Status = "Processed";
            refundRecord.Amount = effectiveRefund;
            refundRecord.RefundType = fullRefund ? "Full" : "Partial";
            refundRecord.ProcessedAt = DateTime.UtcNow;
            refundRecord.UpdatedAt = DateTime.UtcNow;
        }

        var trip = await _context.Trips.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.Id == currentPayment.TripId);
        if (trip != null)
        {
            var passengers = await _context.TripMembers.IgnoreQueryFilters()
                .Where(m => m.BookingRequestId == booking.Id)
                .ToListAsync();

            if (fullRefund)
            {
                var releasedSeats = passengers.Count > 0
                    ? passengers.Count
                    : booking.AdultCount + booking.ChildCount;
                foreach (var passenger in passengers)
                {
                    passenger.BookingStatus = "Cancelled";
                    passenger.PaymentStatus = PaymentStatus.Refunded;
                    passenger.PaidAmount = 0;
                    passenger.BalanceAmount = passenger.TotalAmount;
                }
                if (!trip.IsUnlimitedSeats)
                {
                    trip.BookedSeats = Math.Max(0, trip.BookedSeats - releasedSeats);
                }
                booking.Status = BookingRequestStatus.Cancelled;
                booking.PaidAmount = 0;
            }
            else
            {
                booking.PaidAmount = Math.Max(0, booking.PaidAmount - effectiveRefund);
                var toAllocate = effectiveRefund;
                foreach (var passenger in passengers)
                {
                    if (toAllocate <= 0) break;
                    var deduct = Math.Min(passenger.PaidAmount, toAllocate);
                    passenger.PaidAmount = Math.Max(0, passenger.PaidAmount - deduct);
                    passenger.BalanceAmount = Math.Max(0, passenger.TotalAmount - passenger.PaidAmount);
                    passenger.PaymentStatus = passenger.PaidAmount <= 0
                        ? PaymentStatus.Refunded
                        : PaymentStatus.Partial;
                    toAllocate -= deduct;
                }
            }

            // Record separate Refund ledger entry (idempotent by receipt number)
            var refundReceipt = $"REF-{(string.IsNullOrWhiteSpace(providerRefundId) ? refundRecord.Id.ToString("N")[..10] : providerRefundId)}";
            var refundLedgerExists = await _context.Payments.IgnoreQueryFilters()
                .AnyAsync(p => p.TenantId == currentPayment.TenantId && p.ReceiptNumber == refundReceipt);
            if (!refundLedgerExists)
            {
                _context.Payments.Add(new Payment
                {
                    TenantId = currentPayment.TenantId,
                    TripId = trip.Id,
                    TripCode = trip.TripCode,
                    TripName = trip.Name,
                    PaymentType = "Refund",
                    TravellerName = booking.CustomerName,
                    Amount = effectiveRefund,
                    Balance = Math.Max(0, currentPayment.Amount - newRefundedTotal),
                    PaymentMode = PaymentMode.Online,
                    Status = PaymentStatus.Refunded,
                    PaymentDate = DateTime.UtcNow,
                    ReceiptNumber = refundReceipt,
                    Notes = $"{(fullRefund ? "Full" : "Partial")} refund verified for booking {booking.Id:N}"
                });
            }

            var originalLedger = await _context.Payments.IgnoreQueryFilters()
                .FirstOrDefaultAsync(p => p.TripId == trip.Id && p.ReceiptNumber == $"BOOK-{booking.Id:N}");
            if (originalLedger != null)
            {
                originalLedger.Status = fullRefund ? PaymentStatus.Refunded : PaymentStatus.Partial;
                originalLedger.Balance = Math.Min(originalLedger.Amount, newRefundedTotal);
            }
        }

        currentPayment.RefundedAmount = newRefundedTotal;
        currentPayment.ProviderRefundId = providerRefundId ?? currentPayment.ProviderRefundId;
        currentPayment.RefundedAt = DateTime.UtcNow;
        currentPayment.Status = fullRefund ? BookingPaymentStatus.Refunded : BookingPaymentStatus.PartiallyRefunded;
        currentPayment.UpdatedAt = DateTime.UtcNow;
        booking.PaymentStatus = currentPayment.Status;

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = currentPayment.TenantId,
            UserName = "Razorpay Webhook",
            Action = fullRefund ? "RefundProcessed" : "PartialRefundProcessed",
            EntityType = "BookingPayment",
            EntityId = currentPayment.Id,
            Description = $"{(fullRefund ? "Full" : "Partial")} refund of {effectiveRefund:0.00} {currentPayment.Currency} processed.",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();
        await refundTransaction.CommitAsync();

        // Dispatch refund confirmation notification (never fails the refund transaction)
        if (!string.IsNullOrWhiteSpace(booking.Email))
        {
            try
            {
                await _notifications.EnqueueAndDispatchAsync(
                    currentPayment.TenantId,
                    "Email",
                    "RefundConfirmation",
                    booking.Email,
                    $"Refund Processed - {currentPayment.Currency} {effectiveRefund:0.00}",
                    $"Your {(fullRefund ? "full" : "partial")} refund of {currentPayment.Currency} {effectiveRefund:0.00} has been processed.",
                    $"refund-email:{refundRecord.Id:N}");
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Refund confirmation notification failed for payment {PaymentId}: {Reason}", currentPayment.Id, ex.Message);
            }
        }
    }

    private async Task InitiateProviderRefundIfConfigured(
        BookingPayment payment,
        string? providerTransactionId,
        long amountMinor)
    {
        var provider = (_configuration["Payments:Provider"] ?? "None").Trim();
        var keyId = _configuration["Payments:Razorpay:KeyId"];
        var keySecret = _configuration["Payments:Razorpay:KeySecret"];
        if (!provider.Equals("Razorpay", StringComparison.OrdinalIgnoreCase) ||
            string.IsNullOrWhiteSpace(keyId) ||
            string.IsNullOrWhiteSpace(keySecret) ||
            string.IsNullOrWhiteSpace(providerTransactionId))
        {
            payment.FailureReason =
                "Payment was captured but no seats remained. Refund provider is not configured.";
            return;
        }

        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue(
                "Basic",
                Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes($"{keyId}:{keySecret}")));
        var payload = System.Text.Json.JsonSerializer.Serialize(new { amount = amountMinor });

        using var response = await client.PostAsync(
            $"https://api.razorpay.com/v1/payments/{Uri.EscapeDataString(providerTransactionId)}/refund",
            new StringContent(payload, System.Text.Encoding.UTF8, "application/json"));
        if (response.IsSuccessStatusCode)
        {
            payment.Status = BookingPaymentStatus.RefundPending;
            payment.FailureReason =
                "Payment was captured but no seats remained. Refund initiated with provider.";
        }
        else
        {
            payment.Status = BookingPaymentStatus.PaymentCapturedSeatUnavailable;
            payment.FailureReason =
                "Payment was captured but no seats remained; provider refund initiation failed and requires reconciliation.";
        }
    }

    private async Task ConfirmVerifiedBookingPayment(
        BookingPayment payment,
        string? providerTransactionId,
        long amountMinor,
        string? currency = "INR")
    {
        await using var transaction = await _context.Database.BeginTransactionAsync(
            System.Data.IsolationLevel.Serializable);

        var currentPayment = await _context.BookingPayments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.Id == payment.Id);
        if (currentPayment == null)
        {
            await transaction.RollbackAsync();
            return;
        }

        var booking = await _context.BookingRequests.IgnoreQueryFilters()
            .Include(b => b.Passengers)
            .FirstOrDefaultAsync(b => b.Id == currentPayment.BookingRequestId);
        var trip = await _context.Trips.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t => t.Id == currentPayment.TripId);
        if (booking == null || trip == null)
        {
            await transaction.RollbackAsync();
            return;
        }

        if (currentPayment.Status == BookingPaymentStatus.Refunded ||
            currentPayment.Status == BookingPaymentStatus.PartiallyRefunded ||
            currentPayment.Status == BookingPaymentStatus.PaymentCancelled ||
            currentPayment.Status == BookingPaymentStatus.PaymentCapturedTripClosed ||
            currentPayment.Status == BookingPaymentStatus.PaymentCapturedSeatUnavailable)
        {
            await transaction.CommitAsync();
            return;
        }

        if (booking.Status == BookingRequestStatus.Confirmed &&
            currentPayment.Status == BookingPaymentStatus.Confirmed)
        {
            await transaction.CommitAsync();
            return;
        }

        if (!string.IsNullOrWhiteSpace(currency) &&
            !string.Equals(currency.Trim(), currentPayment.Currency, StringComparison.OrdinalIgnoreCase))
        {
            currentPayment.Status = BookingPaymentStatus.PaymentFailed;
            currentPayment.FailureReason = $"Payment currency mismatch (expected {currentPayment.Currency}, received {currency}).";
            currentPayment.UpdatedAt = DateTime.UtcNow;
            booking.PaymentStatus = BookingPaymentStatus.PaymentFailed;
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return;
        }

        var tripWindow = EvaluateBookingWindow(trip, trip.IsUnlimitedSeats ? 999999 :
            Math.Max(0, trip.TotalSeats - trip.BookedSeats));
        if (!tripWindow.IsOpen)
        {
            currentPayment.Status = BookingPaymentStatus.PaymentCapturedTripClosed;
            currentPayment.FailureReason = tripWindow.Reason ?? "Trip no longer accepts bookings.";
            currentPayment.UpdatedAt = DateTime.UtcNow;
            booking.PaymentStatus = BookingPaymentStatus.PaymentCapturedTripClosed;
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return;
        }


        var expectedMinor = decimal.ToInt64(decimal.Round(currentPayment.Amount * 100, MidpointRounding.AwayFromZero));
        if (amountMinor != expectedMinor)
        {
            currentPayment.Status = BookingPaymentStatus.PaymentFailed;
            currentPayment.FailureReason = "Verified payment amount did not match the booking amount.";
            currentPayment.UpdatedAt = DateTime.UtcNow;
            booking.PaymentStatus = BookingPaymentStatus.PaymentFailed;
            await _context.SaveChangesAsync();
            await transaction.CommitAsync();
            return;
        }

        if (!trip.IsUnlimitedSeats)
        {
            var seatsNeeded = booking.Passengers.Any()
                ? booking.Passengers.Count
                : booking.AdultCount + booking.ChildCount;
            var available = Math.Max(0, trip.TotalSeats - trip.BookedSeats);
            if (seatsNeeded > available)
            {
                currentPayment.Status = BookingPaymentStatus.PaymentCapturedSeatUnavailable;
                currentPayment.FailureReason =
                    "Payment was captured, but no seats remained. Refund/reconciliation is required.";
                currentPayment.UpdatedAt = DateTime.UtcNow;
                booking.PaymentStatus = BookingPaymentStatus.PaymentCapturedSeatUnavailable;

                await InitiateProviderRefundIfConfigured(
                    currentPayment,
                    providerTransactionId,
                    decimal.ToInt64(decimal.Round(booking.TotalAmount * 100,
                        MidpointRounding.AwayFromZero)));
                if (currentPayment.Status == BookingPaymentStatus.RefundPending)
                {
                    booking.PaymentStatus = BookingPaymentStatus.RefundPending;
                }
                await _context.SaveChangesAsync();
                await transaction.CommitAsync();
                return;
            }

            trip.BookedSeats += seatsNeeded;
        }

        var seatsNeededForTravellers = booking.Passengers.Any()
            ? booking.Passengers.Count
            : booking.AdultCount + booking.ChildCount;

        var paidNow = currentPayment.Amount > 0 && currentPayment.Amount < booking.TotalAmount
            ? currentPayment.Amount
            : booking.TotalAmount;
        var remainingBalance = Math.Max(0, booking.TotalAmount - paidNow);
        var isPartialPayment = remainingBalance > 0;

        var existingTravellers = await _context.TripMembers.IgnoreQueryFilters()
            .Where(tm => tm.BookingRequestId == booking.Id)
            .ToListAsync();

        var membersToUpdate = existingTravellers.Any()
            ? existingTravellers
            : BuildPublicTripMembers(trip, booking, isConfirmed: true);

        if (!existingTravellers.Any())
        {
            _context.TripMembers.AddRange(membersToUpdate);
        }

        var remainingToAllocate = paidNow;
        for (int i = 0; i < membersToUpdate.Count; i++)
        {
            var tm = membersToUpdate[i];
            tm.BookingStatus = "Confirmed";
            tm.BookedBy = "Online";
            if (!isPartialPayment)
            {
                tm.PaymentStatus = PaymentStatus.Paid;
                tm.PaidAmount = tm.TotalAmount;
                tm.BalanceAmount = 0;
            }
            else
            {
                var share = i == membersToUpdate.Count - 1
                    ? Math.Min(tm.TotalAmount, remainingToAllocate)
                    : Math.Min(tm.TotalAmount, Math.Min(remainingToAllocate, decimal.Round(paidNow / membersToUpdate.Count, 2, MidpointRounding.AwayFromZero)));
                remainingToAllocate = Math.Max(0, remainingToAllocate - share);
                tm.PaidAmount = share;
                tm.BalanceAmount = Math.Max(0, tm.TotalAmount - share);
                tm.PaymentStatus = tm.BalanceAmount <= 0 ? PaymentStatus.Paid : (share > 0 ? PaymentStatus.Partial : PaymentStatus.Pending);
            }
        }

        var paymentRecordExists = await _context.Payments.IgnoreQueryFilters()
            .AnyAsync(p => p.TripId == trip.Id && p.TravellerName == booking.CustomerName &&
                           p.ReceiptNumber == $"BOOK-{booking.Id:N}");
        if (!paymentRecordExists)
        {
            _context.Payments.Add(new Payment
            {
                TenantId = trip.TenantId,
                TripId = trip.Id,
                TripCode = trip.TripCode,
                TripName = trip.Name,
                PaymentType = "TravellerPayment",
                TravellerName = booking.CustomerName,
                Amount = paidNow,
                Balance = remainingBalance,
                PaymentMode = PaymentMode.Online,
                Status = PaymentStatus.Paid,
                PaymentDate = DateTime.UtcNow,
                ReceiptNumber = $"BOOK-{booking.Id:N}",
                Notes = isPartialPayment
                    ? $"Token advance ({currentPayment.Provider} {providerTransactionId ?? currentPayment.ExternalReference})"
                    : $"Verified {currentPayment.Provider} payment {providerTransactionId ?? currentPayment.ExternalReference}"
            });
        }

        booking.Status = BookingRequestStatus.Confirmed;
        booking.PaymentStatus = BookingPaymentStatus.Confirmed;
        booking.PaymentProvider = currentPayment.Provider;
        booking.PaymentReference = providerTransactionId ?? currentPayment.ExternalReference;
        booking.PaidAmount = paidNow;
        booking.PaidAt = DateTime.UtcNow;
        booking.ReviewedAt = DateTime.UtcNow;
        currentPayment.Status = BookingPaymentStatus.Confirmed;
        currentPayment.ProviderTransactionId = providerTransactionId;
        currentPayment.PaidAt = DateTime.UtcNow;
        currentPayment.UpdatedAt = DateTime.UtcNow;
        trip.UpdatedAt = DateTime.UtcNow;

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = trip.TenantId,
            UserName = booking.CustomerName,
            Action = "PaymentConfirmed",
            EntityType = "Trip",
            EntityId = trip.Id,
            Description = $"Verified payment confirmed booking for {booking.CustomerName} ({seatsNeededForTravellers} seat(s))",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();
        await transaction.CommitAsync();

        // Dispatch idempotent confirmation notifications (never rolls back a confirmed booking)
        if (!string.IsNullOrWhiteSpace(booking.Email))
        {
            try
            {
                await _notifications.EnqueueAndDispatchAsync(
                    trip.TenantId,
                    "Email",
                    "BookingConfirmation",
                    booking.Email,
                    $"Booking Confirmed - {trip.Name} ({trip.TripCode})",
                    $"Hi {booking.CustomerName}, your booking for {trip.Name} is confirmed with {seatsNeededForTravellers} seat(s). Amount paid: {currentPayment.Currency} {booking.TotalAmount:0.00}.",
                    $"booking-confirm-email:{booking.Id:N}");
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Booking confirmation email failed for booking {BookingId}: {Reason}", booking.Id, ex.Message);
            }
        }
        if (!string.IsNullOrWhiteSpace(booking.Phone))
        {
            try
            {
                await _notifications.EnqueueAndDispatchAsync(
                    trip.TenantId,
                    "SMS",
                    "PaymentReceipt",
                    booking.Phone,
                    "Payment Confirmed",
                    $"V4Journey: Booking confirmed for {trip.Name}. Paid {currentPayment.Currency} {booking.TotalAmount:0.00}. Ref: {providerTransactionId ?? currentPayment.ExternalReference}.",
                    $"booking-confirm-sms:{booking.Id:N}");
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Booking confirmation SMS failed for booking {BookingId}: {Reason}", booking.Id, ex.Message);
            }
        }
    }

    private async Task<ActionResult<BookingRequestDto>> BuildBookingResponse(
        BookingRequest booking,
        int? vegCount = null,
        int? nonVegCount = null)
    {
        var passengers = booking.Passengers ?? new List<BookingRequestPassenger>();
        var veg = vegCount ?? passengers.Count(p => p.FoodPreference == "Veg");
        var nonVeg = nonVegCount ?? passengers.Count(p => p.FoodPreference != "Veg");
        var paxDtos = passengers.Select(p =>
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
            veg,
            nonVeg,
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
            paxDtos,
            booking.PaymentStatus.ToString(),
            booking.TotalAmount,
            booking.PaidAmount,
            booking.PaymentReference
        ));
    }

    private static (bool IsOpen, string? Reason) EvaluateBookingWindow(Domain.Entities.Trip trip, int availableSeats)
    {
        if (trip.Status == Domain.Enums.TripStatus.Canceled)
            return (false, "This trip has been cancelled.");
        if (trip.Status == Domain.Enums.TripStatus.Completed || trip.Status == Domain.Enums.TripStatus.Archived)
            return (false, "This trip has already completed.");
        if (trip.StartDateTime <= DateTime.UtcNow)
            return (false, "This trip has already departed.");
        if (trip.Status == Domain.Enums.TripStatus.Active)
            return (false, "This trip has already started and is no longer accepting bookings.");
        if (trip.Status != Domain.Enums.TripStatus.Upcoming)
            return (false, "Bookings are not open yet.");
        if (!trip.IsUnlimitedSeats && availableSeats <= 0)
            return (false, "Sold out — no seats remaining.");
        if (trip.LastBookingDate.HasValue && DateTime.UtcNow > trip.LastBookingDate.Value.Date.AddDays(1).AddSeconds(-1))
            return (false, $"Booking closed on {trip.LastBookingDate.Value:dd MMM yyyy}.");
        return (true, null);
    }

    private static List<TripMember> BuildPublicTripMembers(Trip trip, BookingRequest booking, bool isConfirmed)
    {
        var pickupDisplay = booking.PickupAddress ?? booking.PickupPlaceName ?? booking.PickupLocation;
        var dropDisplay = booking.DropAddress ?? booking.DropPlaceName ?? booking.DropLocation;
        var status = isConfirmed ? PaymentStatus.Paid : PaymentStatus.Pending;
        var bookingStatus = isConfirmed ? "Confirmed" : "Pending";
        var bookedAt = booking.CreatedAt != default ? booking.CreatedAt : DateTime.UtcNow;
        var list = new List<TripMember>();

        if (booking.Passengers.Any())
        {
            for (var i = 0; i < booking.Passengers.Count; i++)
            {
                var passenger = booking.Passengers[i];
                var age = Math.Max(0, DateTime.UtcNow.Year - passenger.DateOfBirth.Year -
                    (DateTime.UtcNow.DayOfYear < passenger.DateOfBirth.DayOfYear ? 1 : 0));
                var price = passenger.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice;
                list.Add(new TripMember
                {
                    TenantId = trip.TenantId,
                    TripId = trip.Id,
                    BookingRequestId = booking.Id,
                    TravellerName = passenger.FullName,
                    DateOfBirth = passenger.DateOfBirth,
                    Age = age,
                    Gender = "Unspecified",
                    AgeGender = $"{age} / Unspecified",
                    Contact = booking.Phone,
                    Type = i == 0 ? "Main" : "Sub",
                    PickupLocation = pickupDisplay,
                    DropLocation = dropDisplay,
                    PricingTier = passenger.PricingTier,
                    BookingStatus = bookingStatus,
                    PaymentStatus = status,
                    TotalAmount = price,
                    PaidAmount = isConfirmed ? price : 0,
                    BalanceAmount = isConfirmed ? 0 : price,
                    FoodInfo = passenger.FoodPreference,
                    BookedBy = "Online",
                    CreatedAt = bookedAt
                });
            }
        }
        else
        {
            for (var i = 0; i < booking.AdultCount; i++)
            {
                list.Add(new TripMember
                {
                    TenantId = trip.TenantId,
                    TripId = trip.Id,
                    BookingRequestId = booking.Id,
                    TravellerName = i == 0 ? booking.CustomerName : $"{booking.CustomerName} (Adult {i + 1})",
                    Age = 30,
                    Gender = "Unspecified",
                    AgeGender = "30 / Unspecified",
                    Contact = booking.Phone,
                    Type = i == 0 ? "Main" : "Sub",
                    PickupLocation = pickupDisplay,
                    DropLocation = dropDisplay,
                    PricingTier = "Adult",
                    BookingStatus = bookingStatus,
                    PaymentStatus = status,
                    TotalAmount = trip.AdultPrice,
                    PaidAmount = isConfirmed ? trip.AdultPrice : 0,
                    BalanceAmount = isConfirmed ? 0 : trip.AdultPrice,
                    FoodInfo = booking.FoodPreference,
                    BookedBy = "Online",
                    CreatedAt = bookedAt
                });
            }
            for (var i = 0; i < booking.ChildCount; i++)
            {
                list.Add(new TripMember
                {
                    TenantId = trip.TenantId,
                    TripId = trip.Id,
                    BookingRequestId = booking.Id,
                    TravellerName = $"{booking.CustomerName} (Child {i + 1})",
                    Age = 10,
                    Gender = "Unspecified",
                    AgeGender = "10 / Unspecified",
                    Contact = booking.Phone,
                    Type = "Sub",
                    PickupLocation = pickupDisplay,
                    DropLocation = dropDisplay,
                    PricingTier = "Child",
                    BookingStatus = bookingStatus,
                    PaymentStatus = status,
                    TotalAmount = trip.ChildPrice,
                    PaidAmount = isConfirmed ? trip.ChildPrice : 0,
                    BalanceAmount = isConfirmed ? 0 : trip.ChildPrice,
                    FoodInfo = booking.FoodPreference,
                    BookedBy = "Online",
                    CreatedAt = bookedAt
                });
            }
        }

        return list;
    }
}
