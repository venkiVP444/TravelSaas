using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using TravelSaas.Api.Data;
using TravelSaas.Api.DTOs;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IAuthService _authService;
    private readonly ITenantService _tenantService;
    private readonly IAuditLogService _auditLogService;
    private readonly IConfiguration _configuration;
    private readonly INotificationDispatcher _notifications;
    private readonly IWebHostEnvironment _env;

    public AuthController(
        AppDbContext context,
        IAuthService authService,
        ITenantService tenantService,
        IAuditLogService auditLogService,
        IConfiguration configuration,
        INotificationDispatcher notifications,
        IWebHostEnvironment env)
    {
        _context = context;
        _authService = authService;
        _tenantService = tenantService;
        _auditLogService = auditLogService;
        _configuration = configuration;
        _notifications = notifications;
        _env = env;
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("login")]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request)
    {
        // Ignore global tenant filter for login
        var user = await _context.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == request.Email.ToLower() && u.IsActive);

        if (user == null || !_authService.VerifyPassword(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { message = "Invalid email or password." });
        }

        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == user.TenantId);
        if (tenant == null)
        {
            return Unauthorized(new { message = "Tenant is deactivated or not found." });
        }
        if ((!tenant.IsActive || string.Equals(tenant.Status, "Suspended", StringComparison.OrdinalIgnoreCase)) &&
            !string.Equals(user.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(user.Role, "PlatformAdmin", StringComparison.OrdinalIgnoreCase))
        {
            return Unauthorized(new { message = "Organization account is suspended. Please contact V4Journey support." });
        }

        var token = _authService.GenerateJwtToken(user);
        var userDto = new UserDto(user.Id, user.Email, user.FullName, user.Role);
        var tenantDto = new TenantDto(tenant.Id, tenant.Name, tenant.Slug, tenant.LogoUrl, ExtractPrimaryColor(tenant.ProfileJson));

        return Ok(new LoginResponse(token, userDto, tenantDto));
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("register")]
    public async Task<ActionResult<RegisterOrganizationResponse>> RegisterOrganization([FromBody] RegisterOrganizationRequest request)
    {
        var orgName = (request.OrganizationName ?? string.Empty).Trim();
        var email = (request.Email ?? string.Empty).Trim().ToLowerInvariant();
        var fullName = (request.FullName ?? string.Empty).Trim();
        var password = request.Password ?? string.Empty;

        if (string.IsNullOrWhiteSpace(orgName))
            return BadRequest(new { message = "Organization name is required." });
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@') || !email.Contains('.'))
            return BadRequest(new { message = "A valid email address is required." });
        if (string.IsNullOrWhiteSpace(fullName))
            return BadRequest(new { message = "Full name is required." });
        if (password.Length < 8)
            return BadRequest(new { message = "Password must be at least 8 characters long." });

        var emailExists = await _context.Users.IgnoreQueryFilters()
            .AnyAsync(u => u.Email.ToLower() == email);
        if (emailExists)
            return Conflict(new { message = "An account with this email already exists." });

        var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var otpHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(otpCode))).ToLowerInvariant();
        var expiresAt = DateTime.UtcNow.AddMinutes(10);

        var registration = new Domain.Entities.OrganizationRegistrationOtp
        {
            OrganizationName = orgName,
            GstNumber = string.IsNullOrWhiteSpace(request.GstNumber) ? null : request.GstNumber.Trim().ToUpperInvariant(),
            Email = email,
            ContactNo = string.IsNullOrWhiteSpace(request.ContactNo) ? null : request.ContactNo.Trim(),
            CompanySize = string.IsNullOrWhiteSpace(request.CompanySize) ? null : request.CompanySize.Trim(),
            FullName = fullName,
            PasswordHash = _authService.HashPassword(password),
            OtpHash = otpHash,
            AttemptCount = 0,
            ExpiresAt = expiresAt,
            CreatedAt = DateTime.UtcNow
        };

        _context.OrganizationRegistrationOtps.Add(registration);
        await _context.SaveChangesAsync();

        try
        {
            await _notifications.EnqueueAndDispatchAsync(
                Guid.Empty,
                "Email",
                "RegistrationOtp",
                email,
                "V4Journey — Your Verification Code",
                $"Your V4Journey verification code for {orgName} is <strong>{otpCode}</strong>. It expires in 10 minutes.",
                $"reg-otp:{registration.Id:N}:init");
        }
        catch { /* Outbox or unconfigured local SMTP must not block OTP creation */ }

        return Ok(new RegisterOrganizationResponse(
            registration.Id,
            email,
            expiresAt,
            "Verification code sent to your email. Please enter the 6-digit OTP to activate your workspace.",
            _env.IsDevelopment() ? otpCode : null));
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("register/verify-otp")]
    public async Task<ActionResult<LoginResponse>> VerifyRegistrationOtp([FromBody] VerifyRegistrationOtpRequest request)
    {
        var otp = (request.OtpCode ?? string.Empty).Trim();
        if (otp.Length != 6 || !otp.All(char.IsDigit))
            return BadRequest(new { message = "Please enter a valid 6-digit OTP code." });

        var reg = await _context.OrganizationRegistrationOtps
            .FirstOrDefaultAsync(r => r.Id == request.RegistrationId);
        if (reg == null)
            return NotFound(new { message = "Registration request not found." });
        if (reg.VerifiedAt.HasValue)
            return Conflict(new { message = "This registration has already been verified. Please sign in." });
        if (reg.AttemptCount >= 5)
            return StatusCode(StatusCodes.Status429TooManyRequests, new { message = "Too many invalid OTP attempts. Please resend a new OTP." });
        if (DateTime.UtcNow > reg.ExpiresAt)
            return BadRequest(new { message = "OTP has expired. Please request a new code." });

        var candidateHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(otp))).ToLowerInvariant();
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(candidateHash), Encoding.UTF8.GetBytes(reg.OtpHash)))
        {
            reg.AttemptCount += 1;
            await _context.SaveChangesAsync();
            return BadRequest(new { message = $"Invalid OTP code. {Math.Max(0, 5 - reg.AttemptCount)} attempt(s) remaining." });
        }

        var emailExists = await _context.Users.IgnoreQueryFilters()
            .AnyAsync(u => u.Email.ToLower() == reg.Email.ToLower());
        if (emailExists)
            return Conflict(new { message = "An account with this email already exists." });

        await using var tx = await _context.Database.BeginTransactionAsync();

        var baseSlug = System.Text.RegularExpressions.Regex.Replace(reg.OrganizationName.ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
        if (string.IsNullOrWhiteSpace(baseSlug)) baseSlug = "org";
        var slug = $"{baseSlug}-{Guid.NewGuid():N}"[..Math.Min(48, baseSlug.Length + 9)];

        var profileJson = System.Text.Json.JsonSerializer.Serialize(new
        {
            gstNumber = reg.GstNumber,
            contactNo = reg.ContactNo,
            companySize = reg.CompanySize
        });

        var tenant = new Domain.Entities.Tenant
        {
            Id = Guid.NewGuid(),
            Name = reg.OrganizationName,
            Slug = slug,
            ProfileJson = profileJson,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };
        var user = new Domain.Entities.User
        {
            Id = Guid.NewGuid(),
            TenantId = tenant.Id,
            Email = reg.Email,
            FullName = reg.FullName,
            PasswordHash = reg.PasswordHash,
            Role = "Owner",
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _context.Tenants.Add(tenant);
        _context.Users.Add(user);
        _context.ActivityLogs.Add(new Domain.Entities.ActivityLog
        {
            TenantId = tenant.Id,
            UserId = user.Id,
            UserName = user.FullName,
            Action = "Register",
            EntityType = "Tenant",
            EntityId = tenant.Id,
            Description = $"Organization '{tenant.Name}' registered and OTP-verified.",
            Timestamp = DateTime.UtcNow
        });

        reg.VerifiedAt = DateTime.UtcNow;
        reg.CreatedTenantId = tenant.Id;
        reg.CreatedUserId = user.Id;

        await _context.SaveChangesAsync();
        await tx.CommitAsync();

        var token = _authService.GenerateJwtToken(user);
        return Ok(new LoginResponse(
            token,
            new UserDto(user.Id, user.Email, user.FullName, user.Role),
            new TenantDto(tenant.Id, tenant.Name, tenant.Slug, tenant.LogoUrl, ExtractPrimaryColor(tenant.ProfileJson))));
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("register/resend-otp")]
    public async Task<ActionResult<RegisterOrganizationResponse>> ResendRegistrationOtp([FromBody] ResendRegistrationOtpRequest request)
    {
        var reg = await _context.OrganizationRegistrationOtps
            .FirstOrDefaultAsync(r => r.Id == request.RegistrationId);
        if (reg == null)
            return NotFound(new { message = "Registration request not found." });
        if (reg.VerifiedAt.HasValue)
            return Conflict(new { message = "This registration is already verified." });

        var otpCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        reg.OtpHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(otpCode))).ToLowerInvariant();
        reg.AttemptCount = 0;
        reg.ExpiresAt = DateTime.UtcNow.AddMinutes(10);
        await _context.SaveChangesAsync();

        try
        {
            await _notifications.EnqueueAndDispatchAsync(
                Guid.Empty,
                "Email",
                "RegistrationOtp",
                reg.Email,
                "V4Journey — New Verification Code",
                $"Your new V4Journey verification code for {reg.OrganizationName} is <strong>{otpCode}</strong>. It expires in 10 minutes.",
                $"reg-otp:{reg.Id:N}:{DateTime.UtcNow.Ticks}");
        }
        catch { }

        return Ok(new RegisterOrganizationResponse(
            reg.Id,
            reg.Email,
            reg.ExpiresAt,
            "A new 6-digit verification code has been sent.",
            _env.IsDevelopment() ? otpCode : null));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<LoginResponse>> GetCurrentUser()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var userIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (!Guid.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        var user = await _context.Users.FirstOrDefaultAsync(u =>
            u.Id == userId && u.TenantId == tenantId && u.IsActive);
        var tenant = await _context.Tenants.FirstOrDefaultAsync(t => t.Id == tenantId);

        if (user == null || tenant == null)
        {
            return Unauthorized();
        }

        var token = _authService.GenerateJwtToken(user);
        return Ok(new LoginResponse(token, new UserDto(user.Id, user.Email, user.FullName, user.Role), new TenantDto(tenant.Id, tenant.Name, tenant.Slug, tenant.LogoUrl, ExtractPrimaryColor(tenant.ProfileJson))));
    }

    [Authorize(Policy = "AgencySettings")]
    [HttpPost("invitations")]
    [EnableRateLimiting("AuthPolicy")]
    public async Task<ActionResult<InviteUserResponse>> InviteUser([FromBody] InviteUserRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Email) ||
            !request.Email.Contains('@') ||
            string.IsNullOrWhiteSpace(request.FullName))
        {
            return BadRequest(new { message = "Valid email and full name are required." });
        }

        var allowedRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Manager", "Staff", "Viewer", "Admin"
        };
        var role = request.Role?.Trim() ?? "Staff";
        if (!allowedRoles.Contains(role))
        {
            return BadRequest(new { message = "Only Manager, Staff, Viewer, or Admin roles can be assigned." });
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var existingUser = await _context.Users.AnyAsync(u =>
            u.TenantId == tenantId &&
            u.Email.ToLower() == request.Email.Trim().ToLower());
        if (existingUser)
        {
            return Conflict(new { message = "A user with this email already belongs to the organization." });
        }

        var callerRole = User.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value;
        if (role.Equals("Admin", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(callerRole, "Owner", StringComparison.OrdinalIgnoreCase) &&
            !User.IsInRole("PlatformAdmin") &&
            !User.IsInRole("SuperAdmin"))
        {
            return Forbid();
        }

        var rawToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        var tokenHash = HashToken(rawToken);
        var creatorIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        Guid.TryParse(creatorIdClaim, out var creatorId);

        var invitation = new Domain.Entities.UserInvitation
        {
            TenantId = tenantId,
            CreatedByUserId = creatorId,
            Email = request.Email.Trim(),
            FullName = request.FullName.Trim(),
            Role = role,
            TokenHash = tokenHash,
            ExpiresAt = DateTime.UtcNow.AddHours(48)
        };
        _context.UserInvitations.Add(invitation);
        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            "Invite",
            "User",
            invitation.Id,
            $"Invited {invitation.Email} with role {invitation.Role}");

        var deliveryToken = _configuration.GetValue<bool>("AllowInvitationTokenInResponse")
            ? rawToken
            : null;
        return Ok(new InviteUserResponse(
            invitation.Id,
            invitation.Email,
            invitation.Role,
            invitation.ExpiresAt,
            deliveryToken,
            deliveryToken == null
                ? "Invitation created. Deliver the secure link through the configured email provider."
                : "Development-only invitation token included; production must deliver through email."));
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("invitations/accept")]
    public async Task<ActionResult> AcceptInvitation([FromBody] AcceptInvitationRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Token) ||
            string.IsNullOrWhiteSpace(request.Email) ||
            string.IsNullOrWhiteSpace(request.FullName) ||
            string.IsNullOrWhiteSpace(request.Password) ||
            request.Password.Length < 6)
        {
            return BadRequest(new { message = "Valid invitation, full name, email, and password are required." });
        }

        var tokenHash = HashToken(request.Token.Trim());
        var invitation = await _context.UserInvitations.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i =>
                i.TokenHash == tokenHash &&
                i.AcceptedAt == null &&
                i.ExpiresAt > DateTime.UtcNow);
        if (invitation == null ||
            !invitation.Email.Equals(request.Email.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Invitation is invalid, expired, or already used." });
        }

        var userExists = await _context.Users.IgnoreQueryFilters()
            .AnyAsync(u =>
                u.TenantId == invitation.TenantId &&
                u.Email.ToLower() == request.Email.Trim().ToLower());
        if (userExists)
        {
            return Conflict(new { message = "A user with this email already exists." });
        }

        var user = new Domain.Entities.User
        {
            TenantId = invitation.TenantId,
            Email = invitation.Email,
            FullName = request.FullName.Trim(),
            Role = invitation.Role,
            PasswordHash = _authService.HashPassword(request.Password),
            IsActive = true
        };
        _context.Users.Add(user);
        await _context.SaveChangesAsync();

        invitation.AcceptedAt = DateTime.UtcNow;
        invitation.AcceptedUserId = user.Id;
        await _context.SaveChangesAsync();
        return Ok(new { message = "Invitation accepted. You can now sign in." });
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("password-reset/request")]
    public async Task<ActionResult> RequestPasswordReset([FromBody] PasswordResetRequest request)
    {
        var genericResponse = new { message = "If the account exists, password reset instructions will be sent." };
        if (string.IsNullOrWhiteSpace(request.Email))
        {
            return Ok(genericResponse);
        }

        var user = await _context.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u =>
                u.Email.ToLower() == request.Email.Trim().ToLower() &&
                u.IsActive);
        if (user != null)
        {
            var rawToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
            _context.PasswordResetTokens.Add(new Domain.Entities.PasswordResetToken
            {
                TenantId = user.TenantId,
                UserId = user.Id,
                TokenHash = HashToken(rawToken),
                ExpiresAt = DateTime.UtcNow.AddMinutes(30)
            });
            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                "PasswordResetRequested",
                "User",
                user.Id,
                "Password reset requested.");
        }
        return Ok(genericResponse);
    }

    [AllowAnonymous]
    [EnableRateLimiting("AuthPolicy")]
    [HttpPost("password-reset/confirm")]
    public async Task<ActionResult> ConfirmPasswordReset([FromBody] ConfirmPasswordResetRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Token) ||
            string.IsNullOrWhiteSpace(request.NewPassword) ||
            request.NewPassword.Length < 6)
        {
            return BadRequest(new { message = "Valid reset token and new password are required." });
        }

        var tokenHash = HashToken(request.Token.Trim());
        var reset = await _context.PasswordResetTokens.IgnoreQueryFilters()
            .FirstOrDefaultAsync(t =>
                t.TokenHash == tokenHash &&
                t.UsedAt == null &&
                t.ExpiresAt > DateTime.UtcNow);
        if (reset == null)
        {
            return BadRequest(new { message = "Reset token is invalid, expired, or already used." });
        }

        var user = await _context.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u =>
                u.Id == reset.UserId &&
                u.TenantId == reset.TenantId &&
                u.IsActive);
        if (user == null)
        {
            return BadRequest(new { message = "Reset token is no longer valid." });
        }

        user.PasswordHash = _authService.HashPassword(request.NewPassword);
        reset.UsedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();
        await _auditLogService.LogAsync(
            "PasswordReset",
            "User",
            user.Id,
            "Password reset completed.");
        return Ok(new { message = "Password updated successfully." });
    }

    [Authorize(Policy = "AgencySettings")]
    [HttpGet("users")]
    public async Task<ActionResult<List<UserAdministrationDto>>> GetUsers()
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var users = await _context.Users
            .Where(u => u.TenantId == tenantId)
            .OrderBy(u => u.FullName)
            .Select(u => new UserAdministrationDto(
                u.Id,
                u.Email,
                u.FullName,
                u.Role,
                u.IsActive,
                u.CreatedAt))
            .ToListAsync();
        return Ok(users);
    }

    [Authorize(Policy = "AgencySettings")]
    [HttpPut("users/{id}/role")]
    public async Task<ActionResult> ChangeUserRole(Guid id, [FromBody] ChangeUserRoleRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var callerIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        Guid.TryParse(callerIdClaim, out var callerId);
        var caller = await _context.Users.FirstOrDefaultAsync(u =>
            u.Id == callerId && u.TenantId == tenantId && u.IsActive);
        if (caller == null)
        {
            return Unauthorized();
        }

        var role = request.Role?.Trim();
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Owner", "Admin", "Manager", "Staff", "Viewer"
        };
        if (string.IsNullOrWhiteSpace(role) || !allowed.Contains(role))
        {
            return BadRequest(new { message = "Invalid role." });
        }
        if (role.Equals("Owner", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(caller.Role, "Owner", StringComparison.OrdinalIgnoreCase) &&
            !User.IsInRole("PlatformAdmin") &&
            !User.IsInRole("SuperAdmin"))
        {
            return Forbid();
        }
        if (role.Equals("Admin", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(caller.Role, "Owner", StringComparison.OrdinalIgnoreCase) &&
            !User.IsInRole("PlatformAdmin") &&
            !User.IsInRole("SuperAdmin"))
        {
            return Forbid();
        }

        var target = await _context.Users.FirstOrDefaultAsync(u =>
            u.Id == id && u.TenantId == tenantId);
        if (target == null)
        {
            return NotFound(new { message = "User not found." });
        }
        if (target.Id == caller.Id)
        {
            return BadRequest(new { message = "Users cannot change their own role." });
        }

        var previousRole = target.Role;
        target.Role = role;
        await _context.SaveChangesAsync();
        await _auditLogService.LogAsync(
            "RoleChange",
            "User",
            target.Id,
            $"Changed role for {target.Email} from {previousRole} to {target.Role}");
        return Ok(new { message = "User role updated.", role = target.Role });
    }

    [Authorize(Policy = "AgencySettings")]
    [HttpPut("users/{id}/active")]
    public async Task<ActionResult> SetUserActiveStatus(Guid id, [FromBody] SetUserActiveRequest request)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        var callerIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        Guid.TryParse(callerIdClaim, out var callerId);
        var caller = await _context.Users.FirstOrDefaultAsync(u =>
            u.Id == callerId && u.TenantId == tenantId && u.IsActive);
        if (caller == null)
        {
            return Unauthorized();
        }

        var target = await _context.Users.FirstOrDefaultAsync(u =>
            u.Id == id && u.TenantId == tenantId);
        if (target == null)
        {
            return NotFound(new { message = "User not found." });
        }
        if (target.Id == caller.Id)
        {
            return BadRequest(new { message = "Users cannot disable their own account." });
        }

        target.IsActive = request.IsActive;
        await _context.SaveChangesAsync();
        await _auditLogService.LogAsync(
            request.IsActive ? "Reactivate" : "Disable",
            "User",
            target.Id,
            $"{(request.IsActive ? "Reactivated" : "Disabled")} user {target.Email}");
        return Ok(new { message = request.IsActive ? "User reactivated." : "User disabled.", isActive = target.IsActive });
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<ActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.CurrentPassword) || string.IsNullOrWhiteSpace(request.NewPassword))
        {
            return BadRequest(new { message = "Current password and new password are required." });
        }

        if (request.NewPassword.Trim().Length < 6)
        {
            return BadRequest(new { message = "New password must be at least 6 characters long." });
        }

        var userIdClaim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (!Guid.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        var tenantId = _tenantService.GetCurrentTenantId();
        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId && u.TenantId == tenantId && u.IsActive);
        if (user == null)
        {
            return Unauthorized();
        }

        if (!_authService.VerifyPassword(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new { message = "Current password is incorrect." });
        }

        user.PasswordHash = _authService.HashPassword(request.NewPassword);
        await _context.SaveChangesAsync();

        return Ok(new { message = "Password updated successfully." });
    }

    private static string HashToken(string token)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static string? ExtractPrimaryColor(string? profileJson)
    {
        if (string.IsNullOrWhiteSpace(profileJson)) return null;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(profileJson);
            if (doc.RootElement.TryGetProperty("primaryColor", out var pc))
            {
                var val = pc.GetString();
                return string.IsNullOrWhiteSpace(val) ? null : val.Trim();
            }
        }
        catch { }
        return null;
    }
}

public record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public record InviteUserRequest(string Email, string FullName, string? Role);
public record InviteUserResponse(
    Guid Id,
    string Email,
    string Role,
    DateTime ExpiresAt,
    string? DevelopmentToken,
    string Message);
public record AcceptInvitationRequest(
    string Token,
    string Email,
    string FullName,
    string Password);
public record PasswordResetRequest(string Email);
public record ConfirmPasswordResetRequest(string Token, string NewPassword);
public record UserAdministrationDto(
    Guid Id,
    string Email,
    string FullName,
    string Role,
    bool IsActive,
    DateTime CreatedAt);
public record ChangeUserRoleRequest(string Role);
public record SetUserActiveRequest(bool IsActive);

