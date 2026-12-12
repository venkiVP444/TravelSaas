using System.Security.Claims;
using TravelSaas.Api.Data;
using TravelSaas.Api.Domain.Entities;

namespace TravelSaas.Api.Services;

public interface IAuditLogService
{
    Task LogAsync(
        string action,
        string entityType,
        Guid? entityId,
        string description,
        CancellationToken cancellationToken = default);
}

public sealed class AuditLogService : IAuditLogService
{
    private readonly AppDbContext _context;
    private readonly ITenantService _tenantService;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public AuditLogService(
        AppDbContext context,
        ITenantService tenantService,
        IHttpContextAccessor httpContextAccessor)
    {
        _context = context;
        _tenantService = tenantService;
        _httpContextAccessor = httpContextAccessor;
    }

    public async Task LogAsync(
        string action,
        string entityType,
        Guid? entityId,
        string description,
        CancellationToken cancellationToken = default)
    {
        var user = _httpContextAccessor.HttpContext?.User;
        var tenantId = _tenantService.GetCurrentTenantId();
        var userName = user?.FindFirst("FullName")?.Value ??
                       user?.FindFirst(ClaimTypes.Name)?.Value ??
                       user?.Identity?.Name ??
                       "System";
        _context.ActivityLogs.Add(new ActivityLog
        {
            TenantId = tenantId,
            UserName = userName,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Description = description,
            Timestamp = DateTime.UtcNow
        });
        await _context.SaveChangesAsync(cancellationToken);
    }
}
