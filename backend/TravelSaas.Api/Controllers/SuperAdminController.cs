using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;
using TravelSaas.Api.Domain.Enums;
using TravelSaas.Api.DTOs;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = "SuperAdminOnly")]
public class SuperAdminController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IAuthService _authService;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public SuperAdminController(AppDbContext context, IAuthService authService)
    {
        _context = context;
        _authService = authService;
    }

    [HttpGet("overview")]
    public async Task<ActionResult> GetOverview()
    {
        var tenants = await _context.Tenants.AsNoTracking().ToListAsync();
        var totalTrips = await _context.Trips.IgnoreQueryFilters().CountAsync(t => t.Status != TripStatus.Archived);
        var totalTravellers = await _context.Trips.IgnoreQueryFilters().Where(t => t.Status != TripStatus.Archived).SumAsync(t => t.BookedSeats);
        var totalUsers = await _context.Users.IgnoreQueryFilters().CountAsync(u => u.Role != "SuperAdmin" && u.Role != "PlatformAdmin");
        var totalCollectedRevenue = await _context.Payments.IgnoreQueryFilters()
            .Where(p => p.Status == PaymentStatus.Paid && p.PaymentType == "TravellerPayment")
            .SumAsync(p => p.Amount);

        return Ok(new
        {
            totalAgencies = tenants.Count,
            activeAgencies = tenants.Count(t => t.IsActive && !string.Equals(t.Status, "Suspended", StringComparison.OrdinalIgnoreCase) && !string.Equals(t.Status, "Trial", StringComparison.OrdinalIgnoreCase)),
            trialAgencies = tenants.Count(t => t.IsActive && string.Equals(t.Status, "Trial", StringComparison.OrdinalIgnoreCase)),
            suspendedAgencies = tenants.Count(t => !t.IsActive || string.Equals(t.Status, "Suspended", StringComparison.OrdinalIgnoreCase)),
            totalTrips,
            totalTravellers,
            totalUsers,
            totalCollectedRevenue
        });
    }

    [HttpGet("agencies")]
    public async Task<ActionResult> GetAgencies()
    {
        var tenants = await _context.Tenants.AsNoTracking().OrderBy(t => t.CreatedAt).ToListAsync();
        var users = await _context.Users.IgnoreQueryFilters().AsNoTracking().ToListAsync();
        var trips = await _context.Trips.IgnoreQueryFilters().AsNoTracking().Where(t => t.Status != TripStatus.Archived).ToListAsync();
        var payments = await _context.Payments.IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.Status == PaymentStatus.Paid && p.PaymentType == "TravellerPayment")
            .ToListAsync();

        var result = tenants.Select(t =>
        {
            var profile = TryParseProfile(t.ProfileJson);
            var tenantUsers = users.Where(u => u.TenantId == t.Id && u.Role != "SuperAdmin" && u.Role != "PlatformAdmin").ToList();
            var primaryOwner = tenantUsers.FirstOrDefault(u => u.Role == "Owner") ?? tenantUsers.FirstOrDefault(u => u.Role == "Admin") ?? tenantUsers.FirstOrDefault();
            var tenantTrips = trips.Where(tr => tr.TenantId == t.Id).ToList();
            var collected = payments.Where(p => p.TenantId == t.Id).Sum(p => p.Amount);
            var effectiveStatus = !t.IsActive || string.Equals(t.Status, "Suspended", StringComparison.OrdinalIgnoreCase)
                ? "Suspended"
                : string.IsNullOrWhiteSpace(t.Status) ? "Active" : t.Status;

            return new
            {
                id = t.Id,
                name = t.Name,
                slug = t.Slug,
                logoUrl = t.LogoUrl,
                status = effectiveStatus,
                isActive = t.IsActive && effectiveStatus != "Suspended",
                planName = string.IsNullOrWhiteSpace(t.PlanName) ? "Standard" : t.PlanName,
                billingNotes = t.BillingNotes ?? string.Empty,
                businessEmail = profile?.BusinessEmail ?? primaryOwner?.Email ?? string.Empty,
                contactPhone = profile?.ContactPhone ?? string.Empty,
                ownerName = primaryOwner?.FullName ?? string.Empty,
                ownerEmail = primaryOwner?.Email ?? string.Empty,
                userCount = tenantUsers.Count,
                tripCount = tenantTrips.Count,
                travellerCount = tenantTrips.Sum(tr => tr.BookedSeats),
                collectedRevenue = collected,
                createdAt = t.CreatedAt
            };
        });

        return Ok(result);
    }

    [HttpPost("agencies")]
    public async Task<ActionResult> CreateAgency([FromBody] CreateAgencyRequest request)
    {
        var name = (request.Name ?? string.Empty).Trim();
        var ownerName = (request.OwnerName ?? string.Empty).Trim();
        var ownerEmail = (request.OwnerEmail ?? string.Empty).Trim().ToLowerInvariant();
        var ownerPassword = request.OwnerPassword ?? string.Empty;

        if (string.IsNullOrWhiteSpace(name))
            return BadRequest(new { message = "Agency name is required." });
        if (string.IsNullOrWhiteSpace(ownerName))
            return BadRequest(new { message = "Primary Owner name is required." });
        if (string.IsNullOrWhiteSpace(ownerEmail) || !ownerEmail.Contains('@'))
            return BadRequest(new { message = "Valid Owner email is required." });
        if (ownerPassword.Length < 8)
            return BadRequest(new { message = "Owner password must be at least 8 characters." });

        var emailExists = await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Email.ToLower() == ownerEmail);
        if (emailExists)
            return Conflict(new { message = "A user with this email already exists." });

        var baseSlug = Regex.Replace(name.ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
        if (string.IsNullOrWhiteSpace(baseSlug)) baseSlug = "agency";
        var slug = string.IsNullOrWhiteSpace(request.Slug) ? baseSlug : Regex.Replace(request.Slug.Trim().ToLowerInvariant(), @"[^a-z0-9-]+", "-").Trim('-');
        if (await _context.Tenants.AnyAsync(t => t.Slug == slug))
        {
            slug = $"{slug}-{Random.Shared.Next(100, 999)}";
        }

        var status = NormalizeStatus(request.Status);
        var profileJson = JsonSerializer.Serialize(new
        {
            displayName = name,
            businessEmail = string.IsNullOrWhiteSpace(request.BusinessEmail) ? ownerEmail : request.BusinessEmail.Trim(),
            contactPhone = request.ContactPhone?.Trim() ?? string.Empty,
            country = "India",
            primaryColor = "#ff4500"
        }, JsonOpts);

        var tenant = new Tenant
        {
            Id = Guid.NewGuid(),
            Name = name,
            Slug = slug,
            Status = status,
            IsActive = status != "Suspended",
            PlanName = string.IsNullOrWhiteSpace(request.PlanName) ? "Standard" : request.PlanName.Trim(),
            BillingNotes = request.BillingNotes?.Trim(),
            ProfileJson = profileJson,
            CreatedAt = DateTime.UtcNow
        };

        var owner = new User
        {
            Id = Guid.NewGuid(),
            TenantId = tenant.Id,
            Email = ownerEmail,
            FullName = ownerName,
            PasswordHash = _authService.HashPassword(ownerPassword),
            Role = "Owner",
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _context.Tenants.Add(tenant);
        _context.Users.Add(owner);
        SeedDefaultResourceTypes(tenant.Id);

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenant.Id,
            UserName = GetSuperAdminActor(),
            Action = "AgencyOnboarded",
            EntityType = "Tenant",
            EntityId = tenant.Id,
            Description = $"SuperAdmin onboarded agency {tenant.Name} ({tenant.PlanName}, {tenant.Status}) with Owner {owner.Email}.",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();

        return CreatedAtAction(nameof(GetAgencies), new { id = tenant.Id }, new
        {
            tenant.Id,
            tenant.Name,
            tenant.Slug,
            tenant.Status,
            tenant.IsActive,
            tenant.PlanName,
            ownerEmail = owner.Email
        });
    }

    [HttpPut("agencies/{id}")]
    public async Task<ActionResult> UpdateAgency(Guid id, [FromBody] UpdateAgencyRequest request)
    {
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == id);
        if (tenant == null)
            return NotFound(new { message = "Agency not found." });

        if (!string.IsNullOrWhiteSpace(request.Name))
            tenant.Name = request.Name.Trim();

        if (!string.IsNullOrWhiteSpace(request.Status))
        {
            var status = NormalizeStatus(request.Status);
            tenant.Status = status;
            tenant.IsActive = status != "Suspended";
        }

        if (!string.IsNullOrWhiteSpace(request.PlanName))
            tenant.PlanName = request.PlanName.Trim();

        if (request.BillingNotes != null)
            tenant.BillingNotes = request.BillingNotes.Trim();

        if (request.BusinessEmail != null || request.ContactPhone != null)
        {
            var profile = TryParseProfile(tenant.ProfileJson) ?? new OrgProfileStub();
            if (request.BusinessEmail != null) profile.BusinessEmail = request.BusinessEmail.Trim();
            if (request.ContactPhone != null) profile.ContactPhone = request.ContactPhone.Trim();
            if (string.IsNullOrWhiteSpace(profile.DisplayName)) profile.DisplayName = tenant.Name;
            tenant.ProfileJson = JsonSerializer.Serialize(profile, JsonOpts);
        }

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenant.Id,
            UserName = GetSuperAdminActor(),
            Action = "AgencyUpdated",
            EntityType = "Tenant",
            EntityId = tenant.Id,
            Description = $"SuperAdmin updated agency {tenant.Name}: Status={tenant.Status}, Plan={tenant.PlanName}.",
            Timestamp = DateTime.UtcNow
        });

        await _context.SaveChangesAsync();
        return Ok(new
        {
            tenant.Id,
            tenant.Name,
            tenant.Slug,
            tenant.Status,
            tenant.IsActive,
            tenant.PlanName,
            tenant.BillingNotes
        });
    }

    [HttpGet("agencies/{id}/users")]
    public async Task<ActionResult> GetAgencyUsers(Guid id)
    {
        var tenantExists = await _context.Tenants.AnyAsync(t => t.Id == id);
        if (!tenantExists) return NotFound(new { message = "Agency not found." });

        var users = await _context.Users.IgnoreQueryFilters()
            .Where(u => u.TenantId == id && u.Role != "SuperAdmin" && u.Role != "PlatformAdmin")
            .OrderBy(u => u.CreatedAt)
            .Select(u => new
            {
                u.Id,
                u.Email,
                u.FullName,
                u.Role,
                u.IsActive,
                u.CreatedAt
            })
            .ToListAsync();

        return Ok(users);
    }

    [HttpPost("agencies/{id}/users")]
    public async Task<ActionResult> UpsertAgencyUser(Guid id, [FromBody] UpsertAgencyUserRequest request)
    {
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == id);
        if (tenant == null) return NotFound(new { message = "Agency not found." });

        var allowedRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "Owner", "Admin", "Manager", "Staff", "Viewer" };
        var role = allowedRoles.FirstOrDefault(r => r.Equals(request.Role?.Trim(), StringComparison.OrdinalIgnoreCase)) ?? "Staff";

        if (request.UserId.HasValue)
        {
            var existing = await _context.Users.IgnoreQueryFilters()
                .FirstOrDefaultAsync(u => u.Id == request.UserId.Value && u.TenantId == id);
            if (existing == null) return NotFound(new { message = "User not found in this agency." });

            if (!string.IsNullOrWhiteSpace(request.FullName)) existing.FullName = request.FullName.Trim();
            if (!string.IsNullOrWhiteSpace(request.Role)) existing.Role = role;
            if (request.IsActive.HasValue) existing.IsActive = request.IsActive.Value;
            if (!string.IsNullOrWhiteSpace(request.Password))
            {
                if (request.Password.Length < 8)
                    return BadRequest(new { message = "Password must be at least 8 characters." });
                existing.PasswordHash = _authService.HashPassword(request.Password);
            }

            await _context.SaveChangesAsync();
            return Ok(new { existing.Id, existing.Email, existing.FullName, existing.Role, existing.IsActive, message = "User updated." });
        }

        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var fullName = (request.FullName ?? string.Empty).Trim();
        var password = request.Password ?? string.Empty;

        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            return BadRequest(new { message = "Valid email is required." });
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new { message = "Full name is required." });
        if (password.Length < 8)
            return BadRequest(new { message = "Password must be at least 8 characters." });

        var emailTaken = await _context.Users.IgnoreQueryFilters().AnyAsync(u => u.Email.ToLower() == email);
        if (emailTaken) return Conflict(new { message = "Email already exists." });

        var newUser = new User
        {
            Id = Guid.NewGuid(),
            TenantId = id,
            Email = email,
            FullName = fullName,
            Role = role,
            PasswordHash = _authService.HashPassword(password),
            IsActive = request.IsActive ?? true,
            CreatedAt = DateTime.UtcNow
        };
        _context.Users.Add(newUser);
        await _context.SaveChangesAsync();

        return Ok(new { newUser.Id, newUser.Email, newUser.FullName, newUser.Role, newUser.IsActive, message = "User created." });
    }

    [HttpPost("impersonate/{tenantId}")]
    public async Task<ActionResult> ImpersonateAgency(Guid tenantId)
    {
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == tenantId);
        if (tenant == null) return NotFound(new { message = "Agency not found." });

        var targetUser = await _context.Users.IgnoreQueryFilters()
            .Where(u => u.TenantId == tenantId && u.IsActive && u.Role != "SuperAdmin" && u.Role != "PlatformAdmin")
            .OrderBy(u => u.Role == "Owner" ? 0 : u.Role == "Admin" ? 1 : 2)
            .ThenBy(u => u.CreatedAt)
            .FirstOrDefaultAsync();

        if (targetUser == null)
        {
            return BadRequest(new { message = "No active agency user found to impersonate. Create an Owner user first." });
        }

        var token = _authService.GenerateJwtToken(targetUser);
        var actor = GetSuperAdminActor();

        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenant.Id,
            UserName = actor,
            Action = "SuperAdminImpersonation",
            EntityType = "Tenant",
            EntityId = tenant.Id,
            Description = $"SuperAdmin ({actor}) switched into {tenant.Name} as {targetUser.Email} ({targetUser.Role}).",
            Timestamp = DateTime.UtcNow
        });
        await _context.SaveChangesAsync();

        return Ok(new
        {
            token,
            user = new UserDto(targetUser.Id, targetUser.Email, targetUser.FullName, targetUser.Role),
            tenant = new TenantDto(tenant.Id, tenant.Name, tenant.Slug, tenant.LogoUrl, TryParseProfile(tenant.ProfileJson)?.PrimaryColor),
            impersonatedBy = actor
        });
    }

    private void SeedDefaultResourceTypes(Guid tenantId)
    {
        var vehicle = new ResourceType
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Key = "vehicle",
            DisplayName = "Vehicles",
            Icon = "truck",
            DisplayOrder = 1,
            IsSystem = true,
            FieldDefinitions = new List<ResourceFieldDefinition>
            {
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "modelName", Label = "Model Name", DataType = "text", IsRequired = true, ShowInTable = true, DisplayOrder = 1 },
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "vehicleNo", Label = "Vehicle No", DataType = "text", IsRequired = true, ShowInTable = true, DisplayOrder = 2 },
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "seatingCapacity", Label = "Seating Capacity", DataType = "number", IsRequired = true, ShowInTable = true, DisplayOrder = 3 },
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "acType", Label = "AC / Non-AC", DataType = "select", OptionsJson = "[\"AC\",\"Non-AC\"]", IsRequired = true, ShowInTable = false, DisplayOrder = 4 }
            }
        };
        var hotel = new ResourceType
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Key = "hotel",
            DisplayName = "Hotels",
            Icon = "hotel",
            DisplayOrder = 2,
            IsSystem = true,
            FieldDefinitions = new List<ResourceFieldDefinition>
            {
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "category", Label = "Category", DataType = "select", OptionsJson = "[\"3 Star\",\"4 Star\",\"5 Star\",\"Heritage\",\"Resort\"]", IsRequired = true, ShowInTable = true, DisplayOrder = 1 },
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "city", Label = "City", DataType = "text", IsRequired = true, ShowInTable = true, DisplayOrder = 2 },
                new() { Id = Guid.NewGuid(), TenantId = tenantId, FieldKey = "roomTypes", Label = "Room Types", DataType = "text", IsRequired = false, ShowInTable = true, DisplayOrder = 3 }
            }
        };
        _context.ResourceTypes.AddRange(vehicle, hotel);
    }

    private static string NormalizeStatus(string? status)
    {
        if (string.Equals(status, "Suspended", StringComparison.OrdinalIgnoreCase)) return "Suspended";
        if (string.Equals(status, "Trial", StringComparison.OrdinalIgnoreCase)) return "Trial";
        return "Active";
    }

    private string GetSuperAdminActor() =>
        User.FindFirst("FullName")?.Value ?? User.FindFirst(ClaimTypes.Email)?.Value ?? "SuperAdmin";

    private static OrgProfileStub? TryParseProfile(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<OrgProfileStub>(json, JsonOpts); }
        catch { return null; }
    }

    private sealed class OrgProfileStub
    {
        public string? DisplayName { get; set; }
        public string? BusinessEmail { get; set; }
        public string? ContactPhone { get; set; }
        public string? Country { get; set; }
        public string? PrimaryColor { get; set; }
    }

    public record CreateAgencyRequest(
        string Name,
        string? Slug,
        string? Status,
        string? PlanName,
        string? BillingNotes,
        string? BusinessEmail,
        string? ContactPhone,
        string OwnerName,
        string OwnerEmail,
        string OwnerPassword);

    public record UpdateAgencyRequest(
        string? Name,
        string? Status,
        string? PlanName,
        string? BillingNotes,
        string? BusinessEmail,
        string? ContactPhone);

    public record UpsertAgencyUserRequest(
        Guid? UserId,
        string? Email,
        string? FullName,
        string? Role,
        string? Password,
        bool? IsActive);
}
