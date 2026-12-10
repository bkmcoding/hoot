using System.Text.Json;
using HootApi.Data;
using HootApi.Models;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Services;

/// <summary>
/// Inserts the bundled sample product catalog on startup.
/// Insert only: rows already in the database (including saved live lookups) are never overwritten.
/// </summary>
public class ProductCatalogSeedService
{
    private static readonly JsonSerializerOptions CatalogJsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HootDbContext _db;

    public ProductCatalogSeedService(HootDbContext db)
    {
        _db = db;
    }

    public async Task<int> SeedAsync(CancellationToken cancellationToken = default)
    {
        var existing = await _db.Products
            .AsNoTracking()
            .Select(p => p.Barcode)
            .ToListAsync(cancellationToken);
        var known = new HashSet<string>(existing, StringComparer.OrdinalIgnoreCase);

        var added = 0;
        foreach (var sample in BuildSamples())
        {
            if (known.Contains(sample.Barcode)) continue;

            _db.Products.Add(new ProductCatalogEntry
            {
                HouseholdId = Guid.Empty,
                Barcode = sample.Barcode,
                Name = sample.Suggestion.Name,
                Brand = sample.Brand,
                Category = sample.Suggestion.Category,
                Source = "seed",
                ProfileJson = JsonSerializer.Serialize(
                    new
                    {
                        barcode = sample.Barcode,
                        brand = sample.Brand,
                        packSize = sample.PackSize,
                        nutrition = sample.Nutrition,
                    },
                    CatalogJsonOptions),
                SuggestionJson = JsonSerializer.Serialize(sample.Suggestion, CatalogJsonOptions),
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
            });
            added++;
        }

        if (added > 0)
        {
            await _db.SaveChangesAsync(cancellationToken);
        }

        return added;
    }

    private sealed record PackSizeSeed(decimal Amount, string Unit, int? Servings = null);

    private sealed record NutritionSeed(
        string NutriScore,
        int NovaGroup,
        string[] Allergens,
        string IngredientsSummary,
        double CaloriesPerServing,
        double ProteinG,
        double SugarG,
        double FiberG,
        double SodiumMg);

    private sealed record SuggestionSeed(
        string Name,
        string Category,
        string Aisle,
        string Unit,
        decimal StandardPackUnits,
        int BaselineDays,
        bool ScalesWithHousehold,
        decimal? EstimatedPrice,
        string? PreferredStore);

    private sealed record SampleSeed(
        string Barcode,
        string? Brand,
        PackSizeSeed PackSize,
        NutritionSeed Nutrition,
        SuggestionSeed Suggestion);

    private static List<SampleSeed> BuildSamples() => new()
    {
        new(
            "0041190468126",
            "Clover Valley Creamery",
            new PackSizeSeed(1m, "gallon", 16),
            new NutritionSeed(
                "B", 1, new[] { "Dairy" },
                "Pasteurized grade A whole milk, vitamin D3.",
                150, 8, 12, 0, 125),
            new SuggestionSeed(
                "Whole Milk", "Dairy & Eggs", "Dairy & Eggs", "gallon",
                1m, 7, true, 4.69m, "Corner Market")),
        new(
            "0038000138416",
            "Hearth & Grain",
            new PackSizeSeed(14m, "oz", 10),
            new NutritionSeed(
                "C", 4, new[] { "Gluten", "Wheat" },
                "Whole grain oats, wheat flour, brown sugar, cinnamon, salt.",
                140, 3, 9, 3, 160),
            new SuggestionSeed(
                "Cinnamon Oat Cereal", "Pantry", "Pantry", "box",
                1m, 14, true, 4.99m, "Corner Market")),
        new(
            "0737628064502",
            "Cascade Soyworks",
            new PackSizeSeed(14m, "oz", 4),
            new NutritionSeed(
                "A", 1, new[] { "Soy" },
                "Filtered water, organic soybeans, calcium sulfate.",
                90, 10, 0, 1, 15),
            new SuggestionSeed(
                "Organic Extra Firm Tofu", "Dairy & Eggs", "Dairy & Eggs", "block",
                1m, 10, true, 2.99m, "Greenleaf Co-op")),
        new(
            "0041520893017",
            "Meadow Vale",
            new PackSizeSeed(64m, "fl oz", 8),
            new NutritionSeed(
                "B", 3, new[] { "Tree nuts" },
                "Filtered water, roasted cashews, sea salt, gellan gum.",
                60, 2, 0, 0, 110),
            new SuggestionSeed(
                "Unsweetened Cashew Milk", "Beverages", "Beverages", "carton",
                1m, 9, true, 4.29m, "Greenleaf Co-op")),
        new(
            "0070470003016",
            "Redwood Kettle",
            new PackSizeSeed(8m, "oz", 8),
            new NutritionSeed(
                "D", 3, Array.Empty<string>(),
                "Potatoes, expeller-pressed sunflower oil, sea salt.",
                150, 2, 0, 1, 140),
            new SuggestionSeed(
                "Sea Salt Kettle Chips", "Pantry", "Pantry", "bag",
                1m, 12, true, 3.79m, "Corner Market")),
        new(
            "0028400090896",
            "Soleil Citrus",
            new PackSizeSeed(6m, "cans", 6),
            new NutritionSeed(
                "E", 4, Array.Empty<string>(),
                "Carbonated water, cane sugar, blood orange juice concentrate, citric acid.",
                130, 0, 31, 0, 20),
            new SuggestionSeed(
                "Blood Orange Sparkling Soda", "Beverages", "Beverages", "6-pack",
                1m, 14, true, 5.99m, "Corner Market")),
        new(
            "0036800412019",
            "Sierra Orchard",
            new PackSizeSeed(16m, "oz", 14),
            new NutritionSeed(
                "B", 3, new[] { "Tree nuts", "Almonds" },
                "Dry roasted California almonds, sea salt.",
                190, 7, 1, 3, 65),
            new SuggestionSeed(
                "Roasted Almond Butter", "Pantry", "Pantry", "jar",
                1m, 18, true, 8.49m, "Greenleaf Co-op")),
        new(
            "0030000010402",
            "Prairie Mill",
            new PackSizeSeed(32m, "oz", 22),
            new NutritionSeed(
                "A", 1, new[] { "Gluten" },
                "100% whole grain rolled oats.",
                150, 5, 1, 4, 0),
            new SuggestionSeed(
                "Rolled Oats", "Pantry", "Pantry", "canister",
                1m, 21, true, 4.49m, "Corner Market")),
    };
}
