using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using TravelSaas.Api.Domain.Entities;
using TravelSaas.Api.Services;

namespace TravelSaas.Api.Data;

public class AppDbContext : DbContext
{
    private readonly ITenantService _tenantService;

    public AppDbContext(DbContextOptions<AppDbContext> options, ITenantService tenantService)
        : base(options)
    {
        _tenantService = tenantService;
    }

    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<StoredFile> StoredFiles => Set<StoredFile>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Trip> Trips => Set<Trip>();
    public DbSet<TripItineraryDay> TripItineraryDays => Set<TripItineraryDay>();
    public DbSet<TripItinerarySchedule> TripItinerarySchedules => Set<TripItinerarySchedule>();
    public DbSet<TripMember> TripMembers => Set<TripMember>();
    public DbSet<TripTeamAssignment> TripTeamAssignments => Set<TripTeamAssignment>();
    public DbSet<Member> Members => Set<Member>();
    public DbSet<ResourceType> ResourceTypes => Set<ResourceType>();
    public DbSet<ResourceFieldDefinition> ResourceFieldDefinitions => Set<ResourceFieldDefinition>();
    public DbSet<Resource> Resources => Set<Resource>();
    public DbSet<TripResourceAssignment> TripResourceAssignments => Set<TripResourceAssignment>();
    public DbSet<BookingRequest> BookingRequests => Set<BookingRequest>();
    public DbSet<BookingRequestPassenger> BookingRequestPassengers => Set<BookingRequestPassenger>();
    public DbSet<TripExpense> TripExpenses => Set<TripExpense>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<CustomFieldDefinition> CustomFieldDefinitions => Set<CustomFieldDefinition>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();
    public DbSet<ConfigItem> ConfigItems => Set<ConfigItem>();
    public DbSet<TripRoutePoint> TripRoutePoints => Set<TripRoutePoint>();
    public DbSet<BookingPayment> BookingPayments => Set<BookingPayment>();
    public DbSet<PaymentWebhookEvent> PaymentWebhookEvents => Set<PaymentWebhookEvent>();
    public DbSet<BookingRefund> BookingRefunds => Set<BookingRefund>();
    public DbSet<NotificationOutbox> NotificationOutbox => Set<NotificationOutbox>();
    public DbSet<UserInvitation> UserInvitations => Set<UserInvitation>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<OrganizationRegistrationOtp> OrganizationRegistrationOtps => Set<OrganizationRegistrationOtp>();

    public Guid CurrentTenantId => _tenantService.GetCurrentTenantId();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Global Query Filters for Multi-Tenancy dynamically evaluated per request
        modelBuilder.Entity<User>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<StoredFile>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<Trip>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripItineraryDay>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripItinerarySchedule>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripMember>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripTeamAssignment>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<Member>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<ResourceType>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<ResourceFieldDefinition>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<Resource>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripResourceAssignment>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<BookingRequest>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<BookingRequestPassenger>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripExpense>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<Payment>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<CustomFieldDefinition>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<ActivityLog>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<ConfigItem>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<TripRoutePoint>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<BookingPayment>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<BookingRefund>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<NotificationOutbox>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<UserInvitation>().HasQueryFilter(e => e.TenantId == CurrentTenantId);
        modelBuilder.Entity<PasswordResetToken>().HasQueryFilter(e => e.TenantId == CurrentTenantId);

        // Unique constraints & indexes
        modelBuilder.Entity<Tenant>()
            .HasIndex(t => t.Slug)
            .IsUnique();

        modelBuilder.Entity<StoredFile>()
            .HasIndex(f => new { f.TenantId, f.CreatedAtUtc });
        modelBuilder.Entity<StoredFile>()
            .Property(f => f.FileName)
            .HasMaxLength(255);
        modelBuilder.Entity<StoredFile>()
            .Property(f => f.ContentType)
            .HasMaxLength(100);
        modelBuilder.Entity<StoredFile>()
            .Property(f => f.Data)
            .HasColumnType("bytea");
        modelBuilder.Entity<StoredFile>()
            .HasOne<Tenant>()
            .WithMany()
            .HasForeignKey(f => f.TenantId)
            .OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<StoredFile>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_StoredFiles_SizeBytes",
                "\"SizeBytes\" > 0 AND \"SizeBytes\" <= 2097152"));

        modelBuilder.Entity<User>()
            .HasIndex(u => new { u.TenantId, u.Email })
            .IsUnique();

        modelBuilder.Entity<Trip>()
            .HasIndex(t => new { t.TenantId, t.TripCode })
            .IsUnique();

        modelBuilder.Entity<Member>()
            .HasIndex(m => new { m.TenantId, m.MemberCode })
            .IsUnique();

        modelBuilder.Entity<Resource>()
            .HasIndex(r => new { r.TenantId, r.Code })
            .IsUnique();

        modelBuilder.Entity<ResourceType>()
            .HasIndex(rt => new { rt.TenantId, rt.Key })
            .IsUnique();

        modelBuilder.Entity<Trip>()
            .HasIndex(t => t.PublicSlug)
            .IsUnique();

        modelBuilder.Entity<Trip>()
            .ToTable(t => t.HasCheckConstraint(
                "CK_Trips_BookedSeatsCapacity",
                "\"IsUnlimitedSeats\" OR (\"BookedSeats\" >= 0 AND \"BookedSeats\" <= \"TotalSeats\")"));

        // Entity Relationships and Cascades
        modelBuilder.Entity<Trip>()
            .HasMany(t => t.Days)
            .WithOne()
            .HasForeignKey(d => d.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<TripItineraryDay>()
            .HasMany(d => d.Schedules)
            .WithOne()
            .HasForeignKey(s => s.DayId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.Schedules)
            .WithOne()
            .HasForeignKey(s => s.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.Travellers)
            .WithOne()
            .HasForeignKey(m => m.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.TeamAssignments)
            .WithOne()
            .HasForeignKey(a => a.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.ResourceAssignments)
            .WithOne()
            .HasForeignKey(a => a.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.BookingRequests)
            .WithOne()
            .HasForeignKey(b => b.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.Expenses)
            .WithOne()
            .HasForeignKey(e => e.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<ResourceType>()
            .HasMany(rt => rt.FieldDefinitions)
            .WithOne()
            .HasForeignKey(f => f.ResourceTypeId)
            .OnDelete(DeleteBehavior.Cascade);

        // UTC DateTime conversions for PostgreSQL & SQLite compliance
        var utcDateTimeConverter = new ValueConverter<DateTime, DateTime>(
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        var nullableUtcDateTimeConverter = new ValueConverter<DateTime?, DateTime?>(
            v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v,
            v => v.HasValue ? DateTime.SpecifyKind(v.Value, DateTimeKind.Utc) : v);

        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTime))
                {
                    property.SetValueConverter(utcDateTimeConverter);
                }
                else if (property.ClrType == typeof(DateTime?))
                {
                    property.SetValueConverter(nullableUtcDateTimeConverter);
                }
                else if (property.ClrType == typeof(decimal) || property.ClrType == typeof(decimal?))
                {
                    property.SetPrecision(18);
                    property.SetScale(2);
                }
            }
        }

        modelBuilder.Entity<CustomFieldDefinition>()
            .HasIndex(c => new { c.TenantId, c.TargetEntity, c.FieldKey })
            .IsUnique();

        modelBuilder.Entity<BookingRequest>()
            .HasMany(b => b.Passengers)
            .WithOne()
            .HasForeignKey(p => p.BookingRequestId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Trip>()
            .HasMany(t => t.RoutePoints)
            .WithOne()
            .HasForeignKey(p => p.TripId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<TripRoutePoint>()
            .HasIndex(p => new { p.TenantId, p.TripId, p.PointType, p.SortOrder });

        modelBuilder.Entity<BookingPayment>()
            .HasIndex(p => new { p.TenantId, p.IdempotencyKey })
            .IsUnique();

        modelBuilder.Entity<BookingPayment>()
            .HasIndex(p => new { p.TenantId, p.ExternalReference });

        modelBuilder.Entity<PaymentWebhookEvent>()
            .HasIndex(e => new { e.Provider, e.EventId })
            .IsUnique();

        modelBuilder.Entity<PaymentWebhookEvent>()
            .HasIndex(e => new { e.Status, e.ReceivedAt });

        modelBuilder.Entity<BookingRefund>()
            .HasIndex(r => new { r.TenantId, r.IdempotencyKey })
            .IsUnique();

        modelBuilder.Entity<BookingRefund>()
            .HasIndex(r => new { r.TenantId, r.ProviderRefundId });

        modelBuilder.Entity<NotificationOutbox>()
            .HasIndex(n => new { n.TenantId, n.IdempotencyKey })
            .IsUnique();

        modelBuilder.Entity<NotificationOutbox>()
            .HasIndex(n => new { n.Status, n.NextAttemptAt });

        modelBuilder.Entity<UserInvitation>()
            .HasIndex(i => new { i.TenantId, i.Email });
        modelBuilder.Entity<UserInvitation>()
            .HasIndex(i => i.TokenHash)
            .IsUnique();
        modelBuilder.Entity<PasswordResetToken>()
            .HasIndex(t => t.TokenHash)
            .IsUnique();
        modelBuilder.Entity<OrganizationRegistrationOtp>()
            .HasIndex(r => new { r.Email, r.CreatedAt });

        // PostgreSQL JSONB native column types
        if (Database.IsNpgsql())
        {
            modelBuilder.Entity<Trip>().Property(t => t.CustomFieldsJson).HasColumnType("jsonb");
            modelBuilder.Entity<TripMember>().Property(m => m.CustomFieldsJson).HasColumnType("jsonb");
            modelBuilder.Entity<Member>().Property(m => m.CustomFieldsJson).HasColumnType("jsonb");
            modelBuilder.Entity<Resource>().Property(r => r.CustomValuesJson).HasColumnType("jsonb");
            modelBuilder.Entity<ResourceFieldDefinition>().Property(f => f.OptionsJson).HasColumnType("jsonb");
            modelBuilder.Entity<CustomFieldDefinition>().Property(c => c.OptionsJson).HasColumnType("jsonb");
        }
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var tenantId = _tenantService.GetCurrentTenantId();
        foreach (var entry in ChangeTracker.Entries<ITenantScoped>())
        {
            if (entry.State == EntityState.Added && entry.Entity.TenantId == Guid.Empty)
            {
                entry.Entity.TenantId = tenantId;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}
