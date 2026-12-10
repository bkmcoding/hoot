using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using HootApi.Data;
using HootApi.Middleware;
using HootApi.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Controllers;

/// <summary>Body for editing a stored catalog row: the product name and its profile.</summary>
public record UpdateCatalogProductRequest(string? Name, JsonElement Profile);

/// <summary>
/// Serves barcode product lookups from the PostgreSQL catalog first, then falls back to
/// the Open Food Facts API v2 and saves what it finds. Each household reads the shared
/// catalog plus its own private rows, and an edit saves a private copy.
/// </summary>
[ApiController]
[Route("api/products")]
public class ProductsController : ControllerBase
{
    private static readonly JsonSerializerOptions CatalogJsonOptions = new(JsonSerializerDefaults.Web);

    private readonly HootDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;

    public ProductsController(HootDbContext db, IHttpClientFactory httpClientFactory)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
    }

    /// <summary>List catalog products for the barcode quick-pick chips: this household's rows, then the shared ones.</summary>
    [HttpGet]
    public async Task<IActionResult> ListCatalog(CancellationToken cancellationToken)
    {
        var householdId = GetHouseholdId();
        var entries = await _db.Products
            .AsNoTracking()
            .Where(p => p.HouseholdId == Guid.Empty || p.HouseholdId == householdId)
            .ToListAsync(cancellationToken);

        var visible = entries
            .GroupBy(p => p.Barcode)
            .Select(group => group.OrderBy(p => p.HouseholdId == householdId ? 0 : 1).First())
            .OrderBy(p => p.HouseholdId == Guid.Empty ? 1 : 0)
            .ThenBy(p => p.Source == "seed" ? 0 : 1)
            .ThenBy(p => p.Name);

        return Ok(visible.Select(p => new
        {
            barcode = p.Barcode,
            name = p.Name,
            brand = p.Brand,
            category = p.Category,
        }));
    }

    /// <summary>Edit a stored catalog row from the app, so a fix does not need SQL.</summary>
    [HttpPut("{barcode}")]
    public async Task<IActionResult> UpdateProduct(
        string barcode,
        [FromBody] UpdateCatalogProductRequest request,
        CancellationToken cancellationToken)
    {
        var digits = Regex.Replace(barcode ?? string.Empty, @"\D", "");
        if (digits.Length < 8 || digits.Length > 14)
        {
            return BadRequest(new { error = "Barcode must contain 8 to 14 digits." });
        }

        if (request.Profile.ValueKind != JsonValueKind.Object)
        {
            return BadRequest(new { error = "A product profile object is required." });
        }

        var name = (request.Name ?? string.Empty).Trim();
        if (name.Length == 0)
        {
            return BadRequest(new { error = "The product name is required." });
        }
        if (name.Length > 160)
        {
            return BadRequest(new { error = "The product name is limited to 160 characters." });
        }

        var householdId = GetHouseholdId();
        if (householdId == Guid.Empty)
        {
            return BadRequest(new { error = "A household id is required to save product changes." });
        }

        var candidates = BarcodeCandidates(digits);
        var now = DateTimeOffset.UtcNow;

        // Edit this household's own row, or copy the shared row so the shared catalog stays unchanged.
        var entry = await _db.Products
            .FirstOrDefaultAsync(p => p.HouseholdId == householdId && candidates.Contains(p.Barcode), cancellationToken);

        if (entry == null)
        {
            var shared = await _db.Products
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.HouseholdId == Guid.Empty && candidates.Contains(p.Barcode), cancellationToken);

            if (shared == null)
            {
                return NotFound(new { error = "Product is not in the catalog." });
            }

            entry = new ProductCatalogEntry
            {
                HouseholdId = householdId,
                Barcode = shared.Barcode,
                CreatedAt = now,
            };
            _db.Products.Add(entry);
        }

        var profileBarcode = request.Profile.TryGetProperty("barcode", out var barcodeEl) &&
            barcodeEl.ValueKind == JsonValueKind.String
            ? barcodeEl.GetString()
            : null;
        if (!string.IsNullOrWhiteSpace(profileBarcode) && !BarcodesMatch(profileBarcode, entry.Barcode))
        {
            return BadRequest(new { error = "The profile barcode does not match this product." });
        }

        var brand = request.Profile.TryGetProperty("brand", out var brandEl) &&
            brandEl.ValueKind == JsonValueKind.String
            ? brandEl.GetString()?.Trim()
            : null;

        entry.Name = name;
        entry.Brand = string.IsNullOrWhiteSpace(brand) ? null : brand;
        entry.ProfileJson = request.Profile.GetRawText();
        entry.SuggestionJson = PatchSuggestionName(entry.SuggestionJson, name);
        entry.UpdatedAt = now;

        // Keep this household's items that copied the barcode from going stale.
        var updatedItems = await RefreshItemProfilesAsync(
            entry.ProfileJson,
            entry.Barcode,
            householdId,
            now,
            cancellationToken);

        await _db.SaveChangesAsync(cancellationToken);

        using var profileDoc = JsonDocument.Parse(entry.ProfileJson);
        using var suggestionDoc = JsonDocument.Parse(entry.SuggestionJson);
        return Ok(new
        {
            profile = profileDoc.RootElement.Clone(),
            suggestion = suggestionDoc.RootElement.Clone(),
            updatedItems,
        });
    }

    [HttpGet("{barcode}")]
    public async Task<IActionResult> LookupByBarcode(string barcode, CancellationToken cancellationToken)
    {
        var digits = Regex.Replace(barcode ?? string.Empty, @"\D", "");
        if (digits.Length < 8 || digits.Length > 14)
        {
            return BadRequest(new { error = "Barcode must contain 8 to 14 digits." });
        }

        // 1. Stored catalog first, so a known barcode works without network access.
        var householdId = GetHouseholdId();
        var stored = await FindStoredAsync(digits, householdId, cancellationToken);
        if (stored is not null)
        {
            return Ok(new { profile = stored.Value.Profile, suggestion = stored.Value.Suggestion });
        }

        // 2. Reject a mistyped check digit before it can create a junk catalog row.
        if (!IsValidBarcode(digits))
        {
            return BadRequest(new { error = "Barcode check digit is invalid." });
        }

        // 3. Live Open Food Facts lookup, saved into the catalog for later use.
        var client = _httpClientFactory.CreateClient("OpenFoodFacts");
        var url =
            $"https://world.openfoodfacts.org/api/v2/product/{digits}.json?fields=code,product_name,brands,categories_tags,quantity,serving_size,nutriscore_grade,nova_group,allergens_tags,ingredients_text,nutriments";

        try
        {
            using var res = await client.GetAsync(url, cancellationToken);
            if (!res.IsSuccessStatusCode)
            {
                return res.StatusCode == System.Net.HttpStatusCode.NotFound
                    ? NotFound(new { error = "Product not found in Open Food Facts." })
                    : StatusCode(502, new { error = "Upstream product catalog unavailable." });
            }

            await using var stream = await res.Content.ReadAsStreamAsync(cancellationToken);
            using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            var root = doc.RootElement;

            if (root.TryGetProperty("status", out var statusEl) && statusEl.GetInt32() != 1)
            {
                return NotFound(new { error = "Product not found in Open Food Facts." });
            }

            if (!root.TryGetProperty("product", out var product))
            {
                return NotFound(new { error = "Product payload missing." });
            }

            var name = GetString(product, "product_name");
            if (string.IsNullOrWhiteSpace(name))
            {
                return NotFound(new { error = "Product has no display name." });
            }

            var brand = GetString(product, "brands")?.Split(',')[0].Trim();
            var quantityRaw = GetString(product, "quantity");
            var category = MapCategory(product);
            var allergens = MapAllergens(product);
            var nutriScore = GetString(product, "nutriscore_grade")?.ToUpperInvariant();
            if (nutriScore is not ("A" or "B" or "C" or "D" or "E")) nutriScore = null;

            int? novaGroup = product.TryGetProperty("nova_group", out var novaEl) &&
                novaEl.ValueKind == JsonValueKind.Number &&
                novaEl.TryGetInt32(out var nv) && nv is >= 1 and <= 4
                ? nv
                : null;

            var ingredients = GetString(product, "ingredients_text");
            var nutriments = product.TryGetProperty("nutriments", out var nm) && nm.ValueKind == JsonValueKind.Object
                ? nm
                : (JsonElement?)null;

            double? calories = GetNumber(nutriments, "energy-kcal_serving") ?? GetNumber(nutriments, "energy-kcal_100g");
            double? protein = GetNumber(nutriments, "proteins_serving") ?? GetNumber(nutriments, "proteins_100g");
            double? sugar = GetNumber(nutriments, "sugars_serving") ?? GetNumber(nutriments, "sugars_100g");
            double? fiber = GetNumber(nutriments, "fiber_serving") ?? GetNumber(nutriments, "fiber_100g");
            double? sodiumG = GetNumber(nutriments, "sodium_serving") ?? GetNumber(nutriments, "sodium_100g");
            double? sodiumMg = sodiumG.HasValue ? Math.Round(sodiumG.Value * 1000, 0) : null;

            var profile = new
            {
                barcode = digits,
                brand = string.IsNullOrWhiteSpace(brand) ? null : brand,
                packSize = ParsePackSize(quantityRaw),
                nutrition = new
                {
                    nutriScore,
                    novaGroup,
                    allergens,
                    ingredientsSummary = string.IsNullOrWhiteSpace(ingredients) ? null : ingredients,
                    caloriesPerServing = calories.HasValue ? Math.Round(calories.Value, 0) : (double?)null,
                    proteinG = protein.HasValue ? Math.Round(protein.Value, 1) : (double?)null,
                    sugarG = sugar.HasValue ? Math.Round(sugar.Value, 1) : (double?)null,
                    fiberG = fiber.HasValue ? Math.Round(fiber.Value, 1) : (double?)null,
                    sodiumMg,
                }
            };

            var suggestion = new
            {
                name = name.Trim(),
                category,
                aisle = category,
                unit = InferUnit(quantityRaw),
                standardPackUnits = 1,
                baselineDays = 14,
                scalesWithHousehold = true
            };

            await SaveToCatalogAsync(
                digits,
                suggestion.name,
                profile.brand,
                category,
                profile,
                suggestion,
                cancellationToken);

            return Ok(new { profile, suggestion });
        }
        catch (OperationCanceledException)
        {
            return StatusCode(504, new { error = "Open Food Facts lookup timed out." });
        }
        catch
        {
            return StatusCode(502, new { error = "Failed to query Open Food Facts." });
        }
    }

    /// <summary>Read a stored catalog entry, accepting 12-digit UPC-A and 13-digit EAN-13 forms.</summary>
    private async Task<(JsonElement Profile, JsonElement Suggestion)?> FindStoredAsync(
        string digits,
        Guid householdId,
        CancellationToken cancellationToken)
    {
        var candidates = BarcodeCandidates(digits);

        var entry = await _db.Products
            .AsNoTracking()
            .Where(p => candidates.Contains(p.Barcode) &&
                (p.HouseholdId == Guid.Empty || p.HouseholdId == householdId))
            .OrderBy(p => p.HouseholdId == householdId ? 0 : 1)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null) return null;

        try
        {
            using var profileDoc = JsonDocument.Parse(entry.ProfileJson);
            using var suggestionDoc = JsonDocument.Parse(entry.SuggestionJson);
            return (profileDoc.RootElement.Clone(), suggestionDoc.RootElement.Clone());
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>Best-effort catalog write; a storage failure must not break the lookup response.</summary>
    private async Task SaveToCatalogAsync(
        string barcode,
        string name,
        string? brand,
        string category,
        object profile,
        object suggestion,
        CancellationToken cancellationToken)
    {
        try
        {
            var now = DateTimeOffset.UtcNow;
            // Open Food Facts answers are public product data, so they join the shared catalog.
            var entry = await _db.Products
                .FirstOrDefaultAsync(p => p.HouseholdId == Guid.Empty && p.Barcode == barcode, cancellationToken);

            if (entry == null)
            {
                entry = new ProductCatalogEntry
                {
                    HouseholdId = Guid.Empty,
                    Barcode = barcode,
                    CreatedAt = now,
                };
                _db.Products.Add(entry);
            }

            entry.Name = name;
            entry.Brand = brand;
            entry.Category = category;
            entry.Source = "open-food-facts";
            entry.ProfileJson = JsonSerializer.Serialize(profile, CatalogJsonOptions);
            entry.SuggestionJson = JsonSerializer.Serialize(suggestion, CatalogJsonOptions);
            entry.UpdatedAt = now;

            await _db.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            // Catalog caching is optional; the lookup result is still returned.
        }
    }

    /// <summary>
    /// Rewrite the copied profile on every live item of one household that uses this barcode,
    /// so nutrition and allergen data follows the household's catalog fix.
    /// Returns the number of items changed.
    /// </summary>
    private async Task<int> RefreshItemProfilesAsync(
        string profileJson,
        string catalogBarcode,
        Guid householdId,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        // One household per call, so the item id is unique enough here.
        var matched = new Dictionary<string, Item>();
        foreach (var candidate in BarcodeCandidates(catalogBarcode))
        {
            var pattern = $"%{candidate}%";
            var rows = await _db.Items
                .IgnoreQueryFilters()
                .Where(i => i.HouseholdId == householdId && !i.IsDeleted && i.ProductProfileJson != null &&
                    EF.Functions.Like(i.ProductProfileJson, pattern))
                .ToListAsync(cancellationToken);

            foreach (var row in rows)
            {
                matched[row.Id] = row;
            }
        }

        var updated = 0;
        foreach (var item in matched.Values)
        {
            var merged = MergeItemProfile(item.ProductProfileJson, profileJson, catalogBarcode);
            if (merged == null) continue;

            item.ProductProfileJson = merged;
            item.UpdatedAt = now;
            updated++;
        }

        return updated;
    }

    /// <summary>
    /// Take every field from the catalog row but keep the barcode form the item already stored.
    /// Returns null when the item profile does not actually carry this barcode.
    /// </summary>
    private static string? MergeItemProfile(string? itemProfileJson, string profileJson, string catalogBarcode)
    {
        if (string.IsNullOrWhiteSpace(itemProfileJson)) return null;

        string? itemBarcode;
        try
        {
            using var currentDoc = JsonDocument.Parse(itemProfileJson);
            var root = currentDoc.RootElement;
            itemBarcode = root.ValueKind == JsonValueKind.Object &&
                root.TryGetProperty("barcode", out var barcodeEl) &&
                barcodeEl.ValueKind == JsonValueKind.String
                ? barcodeEl.GetString()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }

        if (!BarcodesMatch(itemBarcode ?? string.Empty, catalogBarcode)) return null;

        try
        {
            var merged = JsonNode.Parse(profileJson) as JsonObject ?? new JsonObject();
            if (!string.IsNullOrWhiteSpace(itemBarcode)) merged["barcode"] = itemBarcode;
            return merged.ToJsonString();
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>Household from the validated X-Household-Id header, or Guid.Empty when none is set.</summary>
    private Guid GetHouseholdId()
    {
        return HttpContext?.Items.TryGetValue(HouseholdContextMiddleware.ContextItemKey, out var value) == true &&
            value is Guid householdId
            ? householdId
            : Guid.Empty;
    }

    /// <summary>Validate the GS1 check digit (UPC-A, EAN-8, EAN-13 and GTIN-14).</summary>
    private static bool IsValidBarcode(string digits)
    {
        if (digits.Length is < 8 or > 14) return false;
        if (!digits.All(char.IsAsciiDigit)) return false;

        var sum = 0;
        var weight = 3;
        for (var i = digits.Length - 2; i >= 0; i--)
        {
            sum += (digits[i] - '0') * weight;
            weight = weight == 3 ? 1 : 3;
        }

        return (10 - (sum % 10)) % 10 == digits[^1] - '0';
    }

    /// <summary>Accept both the 12-digit UPC-A and the 13-digit EAN-13 form of a barcode.</summary>
    private static List<string> BarcodeCandidates(string digits)
    {
        var candidates = new List<string> { digits };
        if (digits.Length == 12) candidates.Add($"0{digits}");
        if (digits.Length == 13 && digits.StartsWith('0')) candidates.Add(digits[1..]);
        return candidates;
    }

    private static bool BarcodesMatch(string left, string right)
    {
        var a = Regex.Replace(left ?? string.Empty, @"\D", "");
        var b = Regex.Replace(right ?? string.Empty, @"\D", "");
        if (a.Length == 0 || b.Length == 0) return false;
        if (a == b) return true;
        if (a.Length == 12 && b == $"0{a}") return true;
        if (b.Length == 12 && a == $"0{b}") return true;
        return false;
    }

    /// <summary>Keep the stored suggestion payload and only replace its display name.</summary>
    private static string PatchSuggestionName(string suggestionJson, string name)
    {
        JsonObject suggestion;
        try
        {
            suggestion = JsonNode.Parse(suggestionJson) as JsonObject ?? new JsonObject();
        }
        catch (JsonException)
        {
            suggestion = new JsonObject();
        }
        suggestion["name"] = name;
        return suggestion.ToJsonString();
    }

    private static string? GetString(JsonElement el, string prop)
    {
        return el.TryGetProperty(prop, out var val) && val.ValueKind == JsonValueKind.String
            ? val.GetString()
            : null;
    }

    private static double? GetNumber(JsonElement? el, string prop)
    {
        if (!el.HasValue) return null;
        if (el.Value.TryGetProperty(prop, out var val) && val.ValueKind == JsonValueKind.Number && val.TryGetDouble(out var d))
        {
            return double.IsFinite(d) ? d : null;
        }
        return null;
    }

    private static string MapCategory(JsonElement product)
    {
        if (!product.TryGetProperty("categories_tags", out var tags) || tags.ValueKind != JsonValueKind.Array)
        {
            return "Pantry";
        }
        var joined = string.Join(" ", tags.EnumerateArray().Select(t => t.GetString() ?? "")).ToLowerInvariant();
        if (joined.Contains("dairy") || joined.Contains("milk") || joined.Contains("cheese") || joined.Contains("egg") || joined.Contains("yogurt"))
            return "Dairy & Eggs";
        if (joined.Contains("beverage") || joined.Contains("drink") || joined.Contains("juice") || joined.Contains("coffee") || joined.Contains("tea"))
            return "Beverages";
        if (joined.Contains("frozen"))
            return "Frozen";
        if (joined.Contains("bread") || joined.Contains("bakery"))
            return "Bakery";
        if (joined.Contains("fruit") || joined.Contains("vegetable") || joined.Contains("produce"))
            return "Produce";
        return "Pantry";
    }

    private static List<string> MapAllergens(JsonElement product)
    {
        var result = new List<string>();
        if (!product.TryGetProperty("allergens_tags", out var tags) || tags.ValueKind != JsonValueKind.Array)
        {
            return result;
        }
        foreach (var tagEl in tags.EnumerateArray())
        {
            var raw = (tagEl.GetString() ?? "").ToLowerInvariant();
            if (raw.Contains("milk") || raw.Contains("dairy")) AddUnique(result, "Dairy");
            else if (raw.Contains("gluten") || raw.Contains("wheat")) AddUnique(result, "Gluten");
            else if (raw.Contains("peanut")) AddUnique(result, "Peanuts");
            else if (raw.Contains("nut")) AddUnique(result, "Tree nuts");
            else if (raw.Contains("soy")) AddUnique(result, "Soy");
            else if (raw.Contains("egg")) AddUnique(result, "Eggs");
            else if (raw.Contains("shellfish") || raw.Contains("crustacean")) AddUnique(result, "Shellfish");
        }
        return result;
    }

    private static void AddUnique(List<string> list, string value)
    {
        if (!list.Contains(value, StringComparer.OrdinalIgnoreCase)) list.Add(value);
    }

    private static object? ParsePackSize(string? quantityRaw)
    {
        if (string.IsNullOrWhiteSpace(quantityRaw)) return null;
        var match = Regex.Match(quantityRaw, @"(\d+(?:\.\d+)?)\s*([a-zA-Z]+)");
        if (!match.Success || !double.TryParse(match.Groups[1].Value, out var amount)) return null;
        return new { amount, unit = match.Groups[2].Value.ToLowerInvariant() };
    }

    private static string InferUnit(string? quantityRaw)
    {
        var lower = (quantityRaw ?? "").ToLowerInvariant();
        if (lower.Contains("gal")) return "gallon";
        if (lower.Contains("ml") || lower.Contains("l ") || lower.EndsWith("l")) return "bottle";
        if (lower.Contains("oz") || lower.Contains("g")) return "pack";
        return "unit";
    }
}
