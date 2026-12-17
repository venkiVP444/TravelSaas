using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelSaas.Api.Data;

namespace TravelSaas.Api.Controllers;

[AllowAnonymous]
[ApiController]
[Route("api/files")]
public sealed class FilesController : ControllerBase
{
    private readonly AppDbContext _db;

    public FilesController(AppDbContext db)
    {
        _db = db;
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id)
    {
        var file = await _db.StoredFiles.IgnoreQueryFilters()
            .AsNoTracking()
            .Where(f => f.Id == id)
            .Join(
                _db.Tenants.AsNoTracking(),
                storedFile => storedFile.TenantId,
                tenant => tenant.Id,
                (storedFile, tenant) => new
                {
                    storedFile.Data,
                    storedFile.FileName,
                    storedFile.ContentType,
                    tenant.IsActive,
                    tenant.Status
                })
            .FirstOrDefaultAsync();

        if (file == null || !file.IsActive ||
            string.Equals(file.Status, "Suspended", StringComparison.OrdinalIgnoreCase))
        {
            return NotFound();
        }

        Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        Response.Headers.XContentTypeOptions = "nosniff";
        return File(file.Data, file.ContentType, enableRangeProcessing: true);
    }
}
