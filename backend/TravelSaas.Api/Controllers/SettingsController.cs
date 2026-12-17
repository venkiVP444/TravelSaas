using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;
using TravelSaas.Api.DTOs;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = "AgencySettings")]
public class SettingsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ITenantService _tenantService;
    private readonly IAuditLogService _auditLog;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public SettingsController(AppDbContext context, ITenantService tenantService, IAuditLogService auditLog)
    {
        _context = context;
        _tenantService = tenantService;
        _auditLog = auditLog;
    }

    [HttpGet("organization")]
    public async Task<ActionResult<OrganizationProfileDto>> GetOrganizationProfile()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == tenantId);
        if (tenant == null) return NotFound(new { message = "Organization not found." });

        var stored = Deserialize<StoredOrgProfile>(tenant.ProfileJson) ?? new StoredOrgProfile();
        return Ok(new OrganizationProfileDto(
            Name: tenant.Name,
            DisplayName: string.IsNullOrWhiteSpace(stored.DisplayName) ? tenant.Name : stored.DisplayName,
            LogoUrl: tenant.LogoUrl,
            BusinessEmail: stored.BusinessEmail ?? string.Empty,
            ContactPhone: stored.ContactPhone ?? string.Empty,
            Website: stored.Website ?? string.Empty,
            Address: stored.Address ?? string.Empty,
            City: stored.City ?? string.Empty,
            State: stored.State ?? string.Empty,
            Country: string.IsNullOrWhiteSpace(stored.Country) ? "India" : stored.Country,
            PostalCode: stored.PostalCode ?? string.Empty,
            PrimaryColor: string.IsNullOrWhiteSpace(stored.PrimaryColor) ? "#ff4500" : stored.PrimaryColor,
            Description: stored.Description ?? string.Empty,
            Slug: tenant.Slug
        ));
    }

    [HttpPut("organization")]
    public async Task<ActionResult<OrganizationProfileResponse>> UpdateOrganizationProfile([FromBody] OrganizationProfileDto request)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
        {
            return BadRequest(new { message = "Organization / Travel Agency Name is required." });
        }

        if (!string.IsNullOrWhiteSpace(request.BusinessEmail) &&
            !Regex.IsMatch(request.BusinessEmail.Trim(), @"^[^@\s]+@[^@\s]+\.[^@\s]+$"))
        {
            return BadRequest(new { message = "Please enter a valid business email address." });
        }

        if (!string.IsNullOrWhiteSpace(request.ContactPhone) &&
            !Regex.IsMatch(request.ContactPhone.Trim(), @"^[\+\d][\d\s\-\(\)]{6,20}$"))
        {
            return BadRequest(new { message = "Please enter a valid contact phone number." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == tenantId);
        if (tenant == null) return NotFound(new { message = "Organization not found." });

        tenant.Name = request.Name.Trim();
        tenant.LogoUrl = string.IsNullOrWhiteSpace(request.LogoUrl) ? null : request.LogoUrl.Trim();

        var stored = new StoredOrgProfile
        {
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? tenant.Name : request.DisplayName.Trim(),
            BusinessEmail = request.BusinessEmail?.Trim() ?? string.Empty,
            ContactPhone = request.ContactPhone?.Trim() ?? string.Empty,
            Website = request.Website?.Trim() ?? string.Empty,
            Address = request.Address?.Trim() ?? string.Empty,
            City = request.City?.Trim() ?? string.Empty,
            State = request.State?.Trim() ?? string.Empty,
            Country = string.IsNullOrWhiteSpace(request.Country) ? "India" : request.Country.Trim(),
            PostalCode = request.PostalCode?.Trim() ?? string.Empty,
            PrimaryColor = string.IsNullOrWhiteSpace(request.PrimaryColor) ? "#ff4500" : request.PrimaryColor.Trim(),
            Description = request.Description?.Trim() ?? string.Empty
        };

        tenant.ProfileJson = JsonSerializer.Serialize(stored, JsonOpts);
        await _context.SaveChangesAsync();
        await _auditLog.LogAsync("Update", "Organization", tenant.Id,
            "Updated organization profile and business branding.");

        var profileDto = new OrganizationProfileDto(
            tenant.Name,
            stored.DisplayName,
            tenant.LogoUrl,
            stored.BusinessEmail,
            stored.ContactPhone,
            stored.Website,
            stored.Address,
            stored.City,
            stored.State,
            stored.Country,
            stored.PostalCode,
            stored.PrimaryColor,
            stored.Description,
            tenant.Slug
        );

        var tenantDto = new TenantDto(tenant.Id, tenant.Name, tenant.Slug, tenant.LogoUrl, stored.PrimaryColor);
        return Ok(new OrganizationProfileResponse(profileDto, tenantDto));
    }

    [HttpGet("preferences")]
    public async Task<ActionResult<UserPreferencesDto>> GetPreferences()
    {
        var user = await GetCurrentUserEntity();
        if (user == null) return Unauthorized();

        var stored = Deserialize<UserPreferencesDto>(user.PreferencesJson);
        return Ok(NormalizePreferences(stored));
    }

    [HttpPut("preferences")]
    public async Task<ActionResult<UserPreferencesDto>> UpdatePreferences([FromBody] UserPreferencesDto request)
    {
        var user = await GetCurrentUserEntity();
        if (user == null) return Unauthorized();

        var normalized = NormalizePreferences(request);
        user.PreferencesJson = JsonSerializer.Serialize(normalized, JsonOpts);
        await _context.SaveChangesAsync();
        await _auditLog.LogAsync("Update", "Preferences", user.Id,
            "Updated user display, theme, regional, currency, and notification preferences.");

        return Ok(normalized);
    }

    private async Task<Domain.Entities.User?> GetCurrentUserEntity()
    {
        var userIdClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        if (!Guid.TryParse(userIdClaim, out var userId)) return null;
        var tenantId = _tenantService.GetCurrentTenantId();
        return await _context.Users.FirstOrDefaultAsync(u => u.Id == userId && u.TenantId == tenantId && u.IsActive);
    }

    private static T? Deserialize<T>(string? json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json, JsonOpts); }
        catch { return null; }
    }

    private static UserPreferencesDto NormalizePreferences(UserPreferencesDto? p)
    {
        var notif = p?.Notifications ?? new NotificationPreferencesDto(true, true, true, true, true, true, true);
        return new UserPreferencesDto(
            Theme: p?.Theme is "light" or "dark" or "system" ? p.Theme : "dark",
            AccentColor: string.IsNullOrWhiteSpace(p?.AccentColor) ? "#ff4500" : p.AccentColor.Trim(),
            Country: string.IsNullOrWhiteSpace(p?.Country) ? "India" : p.Country.Trim(),
            Timezone: string.IsNullOrWhiteSpace(p?.Timezone) ? "Asia/Kolkata" : p.Timezone.Trim(),
            Currency: string.IsNullOrWhiteSpace(p?.Currency) ? "INR" : p.Currency.Trim(),
            DateFormat: p?.DateFormat is "DD/MM/YYYY" or "MM/DD/YYYY" or "YYYY-MM-DD" ? p.DateFormat : "DD/MM/YYYY",
            TimeFormat: p?.TimeFormat is "12h" or "24h" ? p.TimeFormat : "12h",
            Notifications: notif
        );
    }

    private class StoredOrgProfile
    {
        public string? DisplayName { get; set; }
        public string? BusinessEmail { get; set; }
        public string? ContactPhone { get; set; }
        public string? Website { get; set; }
        public string? Address { get; set; }
        public string? City { get; set; }
        public string? State { get; set; }
        public string? Country { get; set; }
        public string? PostalCode { get; set; }
        public string? PrimaryColor { get; set; }
        public string? Description { get; set; }
    }
}

public record OrganizationProfileDto(
    string Name,
    string DisplayName,
    string? LogoUrl,
    string BusinessEmail,
    string ContactPhone,
    string Website,
    string Address,
    string City,
    string State,
    string Country,
    string PostalCode,
    string PrimaryColor,
    string Description,
    string? Slug = null
);

public record OrganizationProfileResponse(OrganizationProfileDto Profile, TenantDto Tenant);

public record NotificationPreferencesDto(
    bool InAppEnabled,
    bool BookingConfirmed,
    bool PaymentSuccess,
    bool PaymentFailed,
    bool TripStartingSoon,
    bool TravellerUpdates,
    bool TeamUpdates
);

public record UserPreferencesDto(
    string Theme,
    string AccentColor,
    string Country,
    string Timezone,
    string Currency,
    string DateFormat,
    string TimeFormat,
    NotificationPreferencesDto Notifications
);
