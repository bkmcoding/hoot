namespace HootApi.Models;

/// <summary>
/// Domain model representing a household member / user profile within a Hoot household.
/// </summary>
public class HouseholdMember
{
    public string Id { get; set; } = string.Empty;
    public Guid HouseholdId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Role { get; set; } = "adult";
    public string? AvatarUrl { get; set; }
    public string? AvatarPreset { get; set; }
    public string? DietaryNote { get; set; }
    public string? PreferredStore { get; set; }
    public List<string> Allergens { get; set; } = new();
    public string? StatusTag { get; set; }
    public string? DefaultView { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public bool IsDeleted { get; set; } = false;

    public Household? Household { get; set; }
}
