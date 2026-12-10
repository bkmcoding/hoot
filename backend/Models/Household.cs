namespace HootApi.Models;

/// <summary>
/// Domain model representing a Hoot household, its prediction configuration, and its member profiles.
/// </summary>
public class Household
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "My Household";
    public string? ActiveMemberId { get; set; }
    public int Adults { get; set; } = 2;
    public int Children { get; set; } = 0;
    public int LeadTimeBufferDays { get; set; } = 1;
    public List<string> RestrictedAllergens { get; set; } = new();
    public List<string> DietaryPreferences { get; set; } = new();
    public bool AdvancedMode { get; set; } = false;
    public double RecencyWeight { get; set; } = 0.7;
    public bool SeasonalityEnabled { get; set; } = false;
    public string ConfidenceStrictness { get; set; } = "balanced";
    public List<string> AisleOrder { get; set; } = new();
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public int Revision { get; set; }

    public List<HouseholdMember> Members { get; set; } = new();
}
