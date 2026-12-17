namespace TravelSaas.Api.DTOs;

public record LoginRequest(string Email, string Password);
public record LoginResponse(string Token, UserDto User, TenantDto Tenant);
public record UserDto(Guid Id, string Email, string FullName, string Role);
public record TenantDto(Guid Id, string Name, string Slug, string? LogoUrl, string? PrimaryColor = null);

public record RegisterOrganizationRequest(
    string OrganizationName,
    string? GstNumber,
    string Email,
    string? ContactNo,
    string? CompanySize,
    string FullName,
    string Password
);

public record RegisterOrganizationResponse(
    Guid RegistrationId,
    string Email,
    DateTime ExpiresAt,
    string Message,
    string? DevOtpPreview = null
);

public record VerifyRegistrationOtpRequest(Guid RegistrationId, string OtpCode);
public record ResendRegistrationOtpRequest(Guid RegistrationId);

