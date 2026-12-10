namespace HootApi.Models;

/// <summary>
/// Domain model representing a tracked staple or one-time consumable in Hoot.
/// </summary>
public class Item
{
    public string Id { get; set; } = string.Empty;
    public Guid HouseholdId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Unit { get; set; } = string.Empty;
    public int ReorderThresholdDays { get; set; }
    public bool IsOneTime { get; set; }
    public bool Completed { get; set; }
    public string? Aisle { get; set; }
    public decimal StandardPackUnits { get; set; } = 1;
    public int BaselineDays { get; set; } = 14;
    public int? CustomCycleDays { get; set; }
    public bool ScalesWithHousehold { get; set; } = true;
    public bool IsPaused { get; set; } = false;
    public string? SnoozedUntil { get; set; }
    public decimal? LastPrice { get; set; }
    public string? PreferredStore { get; set; }
    public string? AssignedToMemberId { get; set; }
    public string? Notes { get; set; }
    public string? ProductProfileJson { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public bool IsDeleted { get; set; } = false;

    // Navigation property: One item has many historical purchases
    public List<Purchase> Purchases { get; set; } = new();
}
