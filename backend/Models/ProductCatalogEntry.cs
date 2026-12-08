namespace HootApi.Models;

/// <summary>
/// Barcode product catalog entry resolved by the ProductLookupService.
/// A row with HouseholdId == Guid.Empty belongs to the shared catalog that every household sees;
/// any other HouseholdId is a private row that only that household can read or change.
/// The profile and suggestion payloads are stored as JSON to match the
/// Item.ProductProfileJson pattern and the frontend productProfile shape.
/// </summary>
public class ProductCatalogEntry
{
    /// <summary>Guid.Empty marks the shared catalog.</summary>
    public Guid HouseholdId { get; set; } = Guid.Empty;

    public string Barcode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Brand { get; set; }
    public string Category { get; set; } = string.Empty;

    /// <summary>"seed" for bundled samples, "open-food-facts" for saved live lookups.</summary>
    public string Source { get; set; } = "seed";

    public string ProfileJson { get; set; } = "{}";
    public string SuggestionJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
