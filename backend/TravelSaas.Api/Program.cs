using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using TravelSaas.Api.Data;
using TravelSaas.Api.Middleware;
using TravelSaas.Api.Services;
using TravelSaas.Api.Services.Storage;

var builder = WebApplication.CreateBuilder(args);

// Request size ceiling (20MB accommodates 15MB upload cap while mitigating oversized payload DoS)
builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 20 * 1024 * 1024;
});

// 1. Core Services & Proxy Forwarding
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
        options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
    });
builder.Services.AddHttpContextAccessor();
builder.Services.AddHttpClient();
builder.Services.AddOpenApi();

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});

// 2. Storage Services
var configuredStorageProvider = builder.Configuration["Storage:Provider"];
var storageProvider = string.Equals(configuredStorageProvider?.Trim(), "S3", StringComparison.OrdinalIgnoreCase)
    ? "S3"
    : builder.Environment.IsProduction()
        ? "Database"
        : string.IsNullOrWhiteSpace(configuredStorageProvider) ? "Local" : configuredStorageProvider.Trim();
if (storageProvider.Equals("S3", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<IBlobStorageService, S3CompatibleBlobStorageService>();
}
else if (storageProvider.Equals("Database", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<LocalBlobStorageService>();
    builder.Services.AddScoped<IBlobStorageService, DatabaseBlobStorageService>();
}
else
{
    builder.Services.AddSingleton<IBlobStorageService, LocalBlobStorageService>();
}
builder.Services.AddScoped<IFileStorageService, LocalFileStorageService>();

// 3. Domain Services
builder.Services.AddScoped<ITenantService, TenantService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IAuditLogService, AuditLogService>();
var emailProviderMode = (builder.Configuration["Notifications:EmailProvider"] ?? "SMTP").Trim();
if (builder.Environment.IsProduction() && emailProviderMode.Equals("LocalTest", StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException("CRITICAL SECURITY ERROR: Notifications__EmailProvider cannot be 'LocalTest' in Production.");
}
if (emailProviderMode.Equals("LocalTest", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<IEmailNotificationProvider, LocalTestEmailNotificationProvider>();
}
else if (emailProviderMode.Equals("Resend", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddScoped<IEmailNotificationProvider, ResendEmailNotificationProvider>();
}
else
{
    builder.Services.AddScoped<IEmailNotificationProvider, SmtpEmailNotificationProvider>();
}
var smsProviderMode = (builder.Configuration["Notifications:SmsProvider"] ?? "Twilio").Trim();
if (builder.Environment.IsProduction() && smsProviderMode.Equals("LocalTest", StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException("CRITICAL SECURITY ERROR: Notifications__SmsProvider cannot be 'LocalTest' in Production.");
}
if (smsProviderMode.Equals("LocalTest", StringComparison.OrdinalIgnoreCase))
{
    builder.Services.AddSingleton<ISmsNotificationProvider, LocalTestSmsNotificationProvider>();
}
else
{
    builder.Services.AddScoped<ISmsNotificationProvider, TwilioSmsNotificationProvider>();
}
builder.Services.AddScoped<INotificationDispatcher, NotificationDispatcher>();
if (builder.Configuration.GetValue<bool?>("Notifications:EnableBackgroundWorker") ?? true)
{
    builder.Services.AddHostedService<NotificationOutboxWorker>();
}
builder.Services.AddSingleton<ISignedDocumentUrlService, SignedDocumentUrlService>();
builder.Services.AddSingleton<IReceiptPdfProvider, SimpleReceiptPdfProvider>();

// 4. Database Configuration: PostgreSQL (Production / Dev default) with SQLite fallback
var dbProvider = builder.Configuration["DatabaseProvider"] ?? "PostgreSQL";
var defaultConnString = builder.Configuration.GetConnectionString("DefaultConnection");

builder.Services.AddDbContext<AppDbContext>(options =>
{
    if (dbProvider.Equals("Sqlite", StringComparison.OrdinalIgnoreCase))
    {
        var sqliteConn = defaultConnString ?? "Data Source=travelsaas.db";
        options.UseSqlite(sqliteConn);
    }
    else
    {
        if (builder.Environment.IsProduction() && (string.IsNullOrWhiteSpace(defaultConnString) || defaultConnString.StartsWith("__SET_VIA_ENV_VAR")))
        {
            throw new InvalidOperationException("CRITICAL CONFIGURATION ERROR: ConnectionStrings__DefaultConnection must be set in Production.");
        }
        var pgConn = defaultConnString ?? "Host=127.0.0.1;Port=5433;Database=travelsaas_dev;Username=postgres;Password=;Pooling=true;MinPoolSize=5;MaxPoolSize=100;";
        options.UseNpgsql(pgConn, npgsqlOptions =>
        {
            npgsqlOptions.CommandTimeout(30);
        });
    }
});

// 5. Database Health Checks
builder.Services.AddHealthChecks();

// 6. Rate Limiting for Authentication Protection
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter("AuthPolicy", opt =>
    {
        opt.PermitLimit = 15;
        opt.Window = TimeSpan.FromMinutes(1);
        opt.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        opt.QueueLimit = 0;
    });
});

// 7. JWT Authentication & Strict Production Validation
var jwtSecret = builder.Configuration["Jwt:Secret"] ?? "V4Journey_Super_Secret_Key_Production_Ready_2026_Minimum_32_Chars";
if (builder.Environment.IsProduction() && (string.IsNullOrWhiteSpace(jwtSecret) || jwtSecret.Contains("Super_Secret_Key") || jwtSecret.StartsWith("__SET_VIA_ENV_VAR") || jwtSecret.Length < 32))
{
    throw new InvalidOperationException("CRITICAL SECURITY ERROR: Production JWT Secret must be provided via environment variable (Jwt__Secret) with at least 32 characters.");
}

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.RequireHttpsMetadata = builder.Environment.IsProduction();
        options.SaveToken = true;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "V4JourneyApi",
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"] ?? "V4JourneyClient",
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async ctx =>
            {
                if (ctx.Principal?.IsInRole("SuperAdmin") == true || ctx.Principal?.IsInRole("PlatformAdmin") == true)
                {
                    return;
                }
                var tenantClaim = ctx.Principal?.FindFirst("TenantId")?.Value;
                if (Guid.TryParse(tenantClaim, out var tenantId))
                {
                    var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                    var tenant = await db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId);
                    if (tenant == null || !tenant.IsActive || string.Equals(tenant.Status, "Suspended", StringComparison.OrdinalIgnoreCase))
                    {
                        ctx.Fail("Organization account is suspended or inactive.");
                    }
                }
            }
        };
    });

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("AgencyRead", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("Owner", "Admin", "Manager", "Staff", "Viewer", "SuperAdmin", "PlatformAdmin"));
    options.AddPolicy("AgencyWrite", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("Owner", "Admin", "Manager", "Staff", "SuperAdmin", "PlatformAdmin"));
    options.AddPolicy("AgencyManage", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("Owner", "Admin", "Manager", "SuperAdmin", "PlatformAdmin"));
    options.AddPolicy("AgencySettings", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("Owner", "Admin", "SuperAdmin", "PlatformAdmin"));
    options.AddPolicy("SuperAdminOnly", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("SuperAdmin", "PlatformAdmin"));
});

// 8. CORS Configuration
var allowedOriginsConfig = builder.Configuration["Cors:AllowedOrigins"];
builder.Services.AddCors(options =>
{
    options.AddPolicy("AppCors", policy =>
    {
        if (builder.Environment.IsDevelopment())
        {
            policy.AllowAnyOrigin()
                  .AllowAnyHeader()
                  .AllowAnyMethod();
        }
        else if (string.IsNullOrWhiteSpace(allowedOriginsConfig) || allowedOriginsConfig == "*")
        {
            throw new InvalidOperationException("CRITICAL SECURITY ERROR: Cors__AllowedOrigins must be explicitly configured in Production (cannot be '*' or empty).");
        }
        else
        {
            var origins = allowedOriginsConfig.Split(new[] { ';', ',' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            policy.WithOrigins(origins)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        }
    });
});

var app = builder.Build();

// 9. Pipeline Middleware Ordering
app.UseMiddleware<GlobalExceptionHandlerMiddleware>();
app.UseForwardedHeaders();
app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<SecurityHeadersMiddleware>();

if (app.Environment.IsProduction())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseRouting();
app.UseCors("AppCors");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

// 10. Static Uploads File Serving (supports persistent volume via Storage:LocalRootPath)
var configuredUploadsRoot = builder.Configuration["Storage:LocalRootPath"];
var uploadsPath = !string.IsNullOrWhiteSpace(configuredUploadsRoot)
    ? Path.GetFullPath(configuredUploadsRoot)
    : Path.Combine(app.Environment.ContentRootPath, "uploads");
if (!Directory.Exists(uploadsPath))
{
    Directory.CreateDirectory(uploadsPath);
}

// 11. Optional SPA Static Hosting and Routing Fallback (for single-origin deployments)
var wwwroot = Path.Combine(app.Environment.ContentRootPath, "wwwroot");
if (Directory.Exists(wwwroot))
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
    app.MapFallbackToFile("index.html");
}

app.MapControllers();

// 12. Health Checks Endpoints (Zero Sensitive Leakage)
app.MapMethods("/health", new[] { "GET", "HEAD" }, () => Results.Ok(new
{
    status = "Healthy",
    product = "TravelSaas / V4Journey",
    version = "1.0.0",
    databaseProvider = builder.Configuration["DatabaseProvider"] ?? "PostgreSQL",
    environment = app.Environment.EnvironmentName,
    timestamp = DateTime.UtcNow
})).AllowAnonymous();

app.MapMethods("/health/ready", new[] { "GET", "HEAD" }, async (AppDbContext db, IConfiguration cfg) =>
{
    var canConnect = await db.Database.CanConnectAsync();
    var configuredStorageMode = cfg["Storage:Provider"];
    var storageMode = string.Equals(configuredStorageMode?.Trim(), "S3", StringComparison.OrdinalIgnoreCase)
        ? "S3"
        : app.Environment.IsProduction()
            ? "Database"
            : string.IsNullOrWhiteSpace(configuredStorageMode) ? "Local" : configuredStorageMode.Trim();
    var storageReady = storageMode.Equals("S3", StringComparison.OrdinalIgnoreCase)
        ? !string.IsNullOrWhiteSpace(cfg["Storage:S3:Bucket"])
        : storageMode.Equals("Database", StringComparison.OrdinalIgnoreCase)
            ? await db.Database.CanConnectAsync()
            : Directory.Exists(uploadsPath);
    var healthy = canConnect && storageReady;
    var result = new
    {
        status = healthy ? "Healthy" : "Unhealthy",
        databaseCanConnect = canConnect,
        storageMode,
        storageReady,
        notificationWorkerEnabled = cfg.GetValue<bool?>("Notifications:EnableBackgroundWorker") ?? true,
        timestamp = DateTime.UtcNow
    };
    return healthy ? Results.Ok(result) : Results.Problem(title: "Service readiness check failed", statusCode: 503);
}).AllowAnonymous();

// 13. Database Schema and Initial Seed Execution
using (var scope = app.Services.CreateScope())
{
    var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var authService = scope.ServiceProvider.GetRequiredService<IAuthService>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    try
    {
        logger.LogInformation("Ensuring database schema using provider: {Provider}", context.Database.ProviderName);
        if (context.Database.IsNpgsql())
        {
            await context.Database.MigrateAsync();
        }
        else
        {
            await context.Database.EnsureCreatedAsync();
        }

        // Demo seed accounts isolation: only run in Development or when SeedDemoData=true
        var seedDemoData = builder.Configuration.GetValue<bool>("SeedDemoData") || app.Environment.IsDevelopment();
        if (seedDemoData)
        {
            await DbInitializer.SeedAsync(context, authService);
            logger.LogInformation("Demo seed data initialized for development environment.");
        }
        else
        {
            logger.LogInformation("Production environment active: Demo seed accounts omitted to protect production data.");
        }

        // Ensure configured SuperAdmin account exists and has SuperAdmin role
        var superAdminEmail = (builder.Configuration["SuperAdmin:Email"] ?? "superadmin@v4journey.com").Trim().ToLowerInvariant();
        var superAdminPassword = builder.Configuration["SuperAdmin:Password"] ?? "SuperAdmin@123";
        var configuredSuperAdmin = await context.Users.IgnoreQueryFilters()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == superAdminEmail);
        if (configuredSuperAdmin == null && await context.Tenants.AnyAsync())
        {
            var rootTenantId = await context.Tenants.OrderBy(t => t.CreatedAt).Select(t => t.Id).FirstAsync();
            context.Users.Add(new TravelSaas.Api.Domain.Entities.User
            {
                Id = Guid.NewGuid(),
                TenantId = rootTenantId,
                Email = superAdminEmail,
                PasswordHash = authService.HashPassword(superAdminPassword),
                FullName = "V4Journey Platform SuperAdmin",
                Role = "SuperAdmin",
                IsActive = true,
                CreatedAt = DateTime.UtcNow
            });
            await context.SaveChangesAsync();
            logger.LogInformation("Bootstrapped SuperAdmin account ({Email}).", superAdminEmail);
        }
        else if (configuredSuperAdmin != null && (configuredSuperAdmin.Role != "SuperAdmin" || !configuredSuperAdmin.IsActive))
        {
            configuredSuperAdmin.Role = "SuperAdmin";
            configuredSuperAdmin.IsActive = true;
            await context.SaveChangesAsync();
            logger.LogInformation("Promoted existing account ({Email}) to SuperAdmin.", superAdminEmail);
        }
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Database schema migration or initialization failed.");
        throw;
    }
}

app.Run();

public partial class Program { }
