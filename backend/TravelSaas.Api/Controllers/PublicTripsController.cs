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

    public PublicTripsController(
        AppDbContext context,
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        IFileStorageService fileStorage)
    {
        _context = context;
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _fileStorage = fileStorage;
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
            routePoints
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
        if (payment.Status == BookingPaymentStatus.PaymentInitiated &&
            !string.IsNullOrWhiteSpace(payment.ExternalReference))
        {
            return Ok(new InitiatePublicPaymentResponse(
                booking.Id,
                payment.Id,
                "PaymentInitiated",
                payment.Provider,
                $"https://api.razorpay.com/v1/payments?order_id={Uri.EscapeDataString(payment.ExternalReference)}",
                payment.ExternalReference,
                booking.TotalAmount,
                "INR",
                "Existing payment order reused."));
        }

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
        var amountPaise = decimal.ToInt64(decimal.Round(booking.TotalAmount * 100, MidpointRounding.AwayFromZero));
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
            booking.TotalAmount,
            "INR",
            null));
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
        var signature = Request.Headers["X-Razorpay-Signature"].ToString();
        if (string.IsNullOrWhiteSpace(webhookSecret) || string.IsNullOrWhiteSpace(signature))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new { message = "Payment webhook verification is not configured." });
        }

        Request.EnableBuffering();
        using var reader = new StreamReader(Request.Body, leaveOpen: true);
        var rawBody = await reader.ReadToEndAsync();
        Request.Body.Position = 0;

        using var hmac = new System.Security.Cryptography.HMACSHA256(
            System.Text.Encoding.UTF8.GetBytes(webhookSecret));
        var computed = Convert.ToHexString(hmac.ComputeHash(System.Text.Encoding.UTF8.GetBytes(rawBody))).ToLowerInvariant();
        if (!System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                System.Text.Encoding.UTF8.GetBytes(computed),
                System.Text.Encoding.UTF8.GetBytes(signature.ToLowerInvariant())))
        {
            return Unauthorized(new { message = "Invalid payment webhook signature." });
        }

        using var document = System.Text.Json.JsonDocument.Parse(rawBody);
        var root = document.RootElement;
        if (!root.TryGetProperty("event", out var eventElement))
        {
            return Ok(new { message = "Webhook acknowledged; event does not confirm payment." });
        }

        var eventName = eventElement.GetString();
        if (eventName == "payment.failed" ||
            eventName == "payment.cancelled" ||
            eventName == "refund.processed")
        {
            var rootEntity = root
                .GetProperty("payload")
                .GetProperty(eventName == "refund.processed" ? "refund" : "payment")
                .GetProperty("entity");
            var lifecycleOrderId = rootEntity.TryGetProperty("order_id", out var orderElement)
                ? orderElement.GetString()
                : null;
            var externalId = rootEntity.TryGetProperty("id", out var externalElement)
                ? externalElement.GetString()
                : null;
            var lifecyclePayment = await _context.BookingPayments.IgnoreQueryFilters()
                .FirstOrDefaultAsync(p =>
                    p.ExternalReference == lifecycleOrderId ||
                    p.ProviderTransactionId == externalId);
            if (lifecyclePayment != null)
            {
                var booking = await _context.BookingRequests.IgnoreQueryFilters()
                    .FirstOrDefaultAsync(b => b.Id == lifecyclePayment.BookingRequestId);
                if (eventName == "payment.failed")
                {
                    if (lifecyclePayment.Status != BookingPaymentStatus.Confirmed &&
                        booking?.Status != BookingRequestStatus.Confirmed)
                    {
                        lifecyclePayment.Status = BookingPaymentStatus.PaymentFailed;
                        booking!.PaymentStatus = BookingPaymentStatus.PaymentFailed;
                    }
                }
                else if (eventName == "payment.cancelled")
                {
                    if (lifecyclePayment.Status != BookingPaymentStatus.Confirmed &&
                        booking?.Status != BookingRequestStatus.Confirmed)
                    {
                        lifecyclePayment.Status = BookingPaymentStatus.PaymentCancelled;
                        booking!.PaymentStatus = BookingPaymentStatus.PaymentCancelled;
                    }
                }
                else
                {
                    if (booking != null && lifecyclePayment.Status != BookingPaymentStatus.Refunded)
                    {
                        await using var refundTransaction =
                            await _context.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);

                        var trip = await _context.Trips.IgnoreQueryFilters()
                            .FirstOrDefaultAsync(t => t.Id == lifecyclePayment.TripId);
                        var refundAmountMinor = rootEntity.TryGetProperty("amount", out var refundAmountElement)
                            ? refundAmountElement.TryGetInt64(out var parsedMinor) ? parsedMinor : 0
                            : 0;
                        var refundAmount = refundAmountMinor > 0
                            ? Math.Round(refundAmountMinor / 100m, 2, MidpointRounding.AwayFromZero)
                            : booking.PaidAmount;
                        var fullRefund = refundAmount >= booking.PaidAmount;

                        if (trip != null)
                        {
                            var passengers = await _context.TripMembers
                                .IgnoreQueryFilters()
                                .Where(m => m.BookingRequestId == booking.Id)
                                .ToListAsync();

                            if (fullRefund)
                            {
                                var releasedSeats = passengers.Count;
                                if (releasedSeats == 0)
                                {
                                    releasedSeats = booking.AdultCount + booking.ChildCount;
                                }
                                foreach (var passenger in passengers)
                                {
                                    passenger.BookingStatus = "Cancelled";
                                    passenger.PaymentStatus = PaymentStatus.Refunded;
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
                                booking.PaidAmount = Math.Max(0, booking.PaidAmount - refundAmount);
                                foreach (var passenger in passengers)
                                {
                                    passenger.PaidAmount = Math.Max(0, passenger.PaidAmount -
                                        Math.Min(passenger.PaidAmount, refundAmount / Math.Max(1, passengers.Count)));
                                    passenger.BalanceAmount = Math.Max(0,
                                        passenger.TotalAmount - passenger.PaidAmount);
                                    passenger.PaymentStatus = passenger.BalanceAmount <= 0
                                        ? PaymentStatus.Paid
                                        : PaymentStatus.Partial;
                                }
                            }

                            booking.PaymentStatus = fullRefund
                                ? BookingPaymentStatus.Refunded
                                : BookingPaymentStatus.RefundPending;
                            lifecyclePayment.Status = fullRefund
                                ? BookingPaymentStatus.Refunded
                                : BookingPaymentStatus.RefundPending;
                            lifecyclePayment.UpdatedAt = DateTime.UtcNow;

                            var ledgerPayments = await _context.Payments
                                .IgnoreQueryFilters()
                                .Where(p => p.TripId == trip.Id &&
                                            p.ReceiptNumber == $"BOOK-{booking.Id:N}")
                                .ToListAsync();
                            foreach (var ledgerPayment in ledgerPayments)
                            {
                                ledgerPayment.Status = fullRefund
                                    ? PaymentStatus.Refunded
                                    : PaymentStatus.Partial;
                                ledgerPayment.Balance = fullRefund
                                    ? ledgerPayment.Amount
                                    : Math.Max(0, ledgerPayment.Amount - refundAmount);
                            }
                            await _context.SaveChangesAsync();
                            await refundTransaction.CommitAsync();
                        }
                    }
                }
                lifecyclePayment.UpdatedAt = DateTime.UtcNow;
                await _context.SaveChangesAsync();
            }
            return Ok(new { message = "Payment lifecycle event recorded." });
        }

        if (eventName != "payment.captured")
        {
            return Ok(new { message = "Webhook acknowledged; event does not confirm payment." });
        }

        var orderId = root
            .GetProperty("payload")
            .GetProperty("payment")
            .GetProperty("entity")
            .GetProperty("order_id")
            .GetString();
        var transactionId = root
            .GetProperty("payload")
            .GetProperty("payment")
            .GetProperty("entity")
            .GetProperty("id")
            .GetString();
        var amountMinor = root
            .GetProperty("payload")
            .GetProperty("payment")
            .GetProperty("entity")
            .GetProperty("amount")
            .GetInt64();

        if (string.IsNullOrWhiteSpace(orderId))
        {
            return BadRequest(new { message = "Webhook did not contain a payment order reference." });
        }

        var payment = await _context.BookingPayments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(p => p.ExternalReference == orderId);
        if (payment == null)
        {
            return NotFound(new { message = "Payment order is not associated with a booking." });
        }

        await ConfirmVerifiedBookingPayment(payment, transactionId, amountMinor);
        return Ok(new { message = "Payment verified and booking confirmation processed." });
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
        long amountMinor)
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
            currentPayment.Status == BookingPaymentStatus.PaymentCancelled ||
            currentPayment.Status == BookingPaymentStatus.PaymentFailed ||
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


        var expectedMinor = decimal.ToInt64(decimal.Round(booking.TotalAmount * 100, MidpointRounding.AwayFromZero));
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

        var pickupDisplay = booking.PickupAddress ?? booking.PickupPlaceName ?? booking.PickupLocation;
        var dropDisplay = booking.DropAddress ?? booking.DropPlaceName ?? booking.DropLocation;
        var seatsNeededForTravellers = booking.Passengers.Any()
            ? booking.Passengers.Count
            : booking.AdultCount + booking.ChildCount;

        if (booking.Passengers.Any())
        {
            for (var i = 0; i < booking.Passengers.Count; i++)
            {
                var passenger = booking.Passengers[i];
                var age = Math.Max(0, DateTime.UtcNow.Year - passenger.DateOfBirth.Year -
                    (DateTime.UtcNow.DayOfYear < passenger.DateOfBirth.DayOfYear ? 1 : 0));
                var price = passenger.PricingTier == "Child" ? trip.ChildPrice : trip.AdultPrice;
                _context.TripMembers.Add(new TripMember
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
                    BookingStatus = "Confirmed",
                    PaymentStatus = PaymentStatus.Paid,
                    TotalAmount = price,
                    PaidAmount = price,
                    BalanceAmount = 0,
                    FoodInfo = passenger.FoodPreference
                });
            }
        }
        else
        {
            for (var i = 0; i < booking.AdultCount; i++)
            {
                _context.TripMembers.Add(new TripMember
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
                    BookingStatus = "Confirmed",
                    PaymentStatus = PaymentStatus.Paid,
                    TotalAmount = trip.AdultPrice,
                    PaidAmount = trip.AdultPrice,
                    BalanceAmount = 0,
                    FoodInfo = booking.FoodPreference
                });
            }
            for (var i = 0; i < booking.ChildCount; i++)
            {
                _context.TripMembers.Add(new TripMember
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
                    BookingStatus = "Confirmed",
                    PaymentStatus = PaymentStatus.Paid,
                    TotalAmount = trip.ChildPrice,
                    PaidAmount = trip.ChildPrice,
                    BalanceAmount = 0,
                    FoodInfo = booking.FoodPreference
                });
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
                Amount = booking.TotalAmount,
                Balance = 0,
                PaymentMode = PaymentMode.Online,
                Status = PaymentStatus.Paid,
                PaymentDate = DateTime.UtcNow,
                ReceiptNumber = $"BOOK-{booking.Id:N}",
                Notes = $"Verified {currentPayment.Provider} payment {providerTransactionId ?? currentPayment.ExternalReference}"
            });
        }

        booking.Status = BookingRequestStatus.Confirmed;
        booking.PaymentStatus = BookingPaymentStatus.Confirmed;
        booking.PaymentProvider = currentPayment.Provider;
        booking.PaymentReference = providerTransactionId ?? currentPayment.ExternalReference;
        booking.PaidAmount = booking.TotalAmount;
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
}

