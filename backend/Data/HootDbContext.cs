using HootApi.Models;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Data;

/// <summary>
/// Entity Framework Core database context for Hoot.
/// Manages sessions with PostgreSQL and maps domain models to database tables.
/// All tenant-scoped entities use composite primary keys (HouseholdId, Id) for strict isolation.
/// </summary>
public class HootDbContext : DbContext
{
    public HootDbContext(DbContextOptions<HootDbContext> options) : base(options)
    {
    }

    public DbSet<Household> Households => Set<Household>();
    public DbSet<HouseholdMember> HouseholdMembers => Set<HouseholdMember>();
    public DbSet<Item> Items => Set<Item>();
    public DbSet<Purchase> Purchases => Set<Purchase>();
    public DbSet<TripPlan> Plans => Set<TripPlan>();
    public DbSet<HouseholdPreference> Preferences => Set<HouseholdPreference>();
    public DbSet<ProductCatalogEntry> Products => Set<ProductCatalogEntry>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Household>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).IsRequired().HasMaxLength(120);
            entity.Property(e => e.ConfidenceStrictness).HasMaxLength(20);
            entity.Property(e => e.Revision).IsConcurrencyToken();
        });

        modelBuilder.Entity<HouseholdMember>(entity =>
        {
            entity.HasKey(e => new { e.HouseholdId, e.Id });
            entity.Property(e => e.Name).IsRequired().HasMaxLength(80);
            entity.Property(e => e.Role).IsRequired().HasMaxLength(20);
            entity.Property(e => e.AvatarPreset).HasMaxLength(20);
            entity.Property(e => e.DietaryNote).HasMaxLength(200);

            entity.HasOne(e => e.Household)
                  .WithMany(h => h.Members)
                  .HasForeignKey(e => e.HouseholdId)
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasQueryFilter(e => !e.IsDeleted);
        });

        modelBuilder.Entity<Item>(entity =>
        {
            entity.HasKey(e => new { e.HouseholdId, e.Id });
            entity.Property(e => e.Name).IsRequired().HasMaxLength(100);
            entity.Property(e => e.Category).IsRequired().HasMaxLength(50);
            entity.Property(e => e.Unit).HasMaxLength(50);
            entity.Property(e => e.StandardPackUnits).HasPrecision(10, 2);
            entity.Property(e => e.LastPrice).HasPrecision(10, 2);
            entity.HasIndex(e => new { e.HouseholdId, e.Name });

            // Global Query Filter: Exclude soft-deleted items across all queries
            entity.HasQueryFilter(e => !e.IsDeleted);
        });

        modelBuilder.Entity<Purchase>(entity =>
        {
            entity.HasKey(e => new { e.HouseholdId, e.Id });
            entity.Property(e => e.Quantity).HasPrecision(10, 2);
            entity.Property(e => e.Price).HasPrecision(10, 2);
            entity.Property(e => e.FeedbackVerdict).HasMaxLength(20);

            entity.HasOne(e => e.Item)
                  .WithMany(i => i.Purchases)
                  .HasForeignKey(e => new { e.HouseholdId, e.ItemId })
                  .OnDelete(DeleteBehavior.Cascade);

            entity.HasIndex(e => new { e.HouseholdId, e.ItemId, e.Date });

            // Global Query Filter: Exclude soft-deleted purchases across all queries
            entity.HasQueryFilter(e => !e.IsDeleted);
        });

        modelBuilder.Entity<TripPlan>(entity =>
        {
            entity.HasKey(e => new { e.HouseholdId, e.Id });
            entity.HasIndex(e => new { e.HouseholdId, e.TargetDate });

            // Global Query Filter: Exclude soft-deleted plans across all queries
            entity.HasQueryFilter(e => !e.IsDeleted);
        });

        modelBuilder.Entity<HouseholdPreference>(entity =>
        {
            entity.HasKey(e => e.HouseholdId);
            entity.Property(e => e.Density).HasMaxLength(20);
            entity.Property(e => e.DashboardView).HasMaxLength(20);
        });

        // Barcode catalog: shared rows use HouseholdId == Guid.Empty; private rows belong to one household.
        modelBuilder.Entity<ProductCatalogEntry>(entity =>
        {
            entity.HasKey(e => new { e.HouseholdId, e.Barcode });
            entity.Property(e => e.Barcode).HasMaxLength(32);
            entity.Property(e => e.Name).IsRequired().HasMaxLength(160);
            entity.Property(e => e.Brand).HasMaxLength(120);
            entity.Property(e => e.Category).IsRequired().HasMaxLength(60);
            entity.Property(e => e.Source).IsRequired().HasMaxLength(24);
            entity.Property(e => e.ProfileJson).IsRequired();
            entity.Property(e => e.SuggestionJson).IsRequired();
            entity.HasIndex(e => e.Name);
        });
    }
}
