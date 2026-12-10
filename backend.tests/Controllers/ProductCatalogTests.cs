using System.Text.Json;
using HootApi.Controllers;
using HootApi.Data;
using HootApi.Middleware;
using HootApi.Models;
using HootApi.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HootApi.Tests.Controllers;

/// <summary>
/// Covers the barcode catalog stored in PostgreSQL: seeding, the database-first lookup,
/// private rows per household, and the product edit endpoint.
/// </summary>
public class ProductCatalogTests
{
    private const string MilkBarcode = "0041190468126";
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private static HootDbContext CreateDb(string name) =>
        new(new DbContextOptionsBuilder<HootDbContext>()
            .UseInMemoryDatabase(name)
            .Options);

    private static ProductsController CreateController(
        HootDbContext db,
        IHttpClientFactory httpFactory,
        Guid householdId)
    {
        var controller = new ProductsController(db, httpFactory);
        var httpContext = new DefaultHttpContext();
        httpContext.Items[HouseholdContextMiddleware.ContextItemKey] = householdId;
        controller.ControllerContext = new ControllerContext { HttpContext = httpContext };
        return controller;
    }

    private static string ReadPayload(IActionResult result)
    {
        var ok = Assert.IsType<OkObjectResult>(result);
        return JsonSerializer.Serialize(ok.Value, JsonOptions);
    }

    private static int ReadUpdatedItems(IActionResult result)
    {
        var ok = Assert.IsType<OkObjectResult>(result);
        return (int)ok.Value!.GetType().GetProperty("updatedItems")!.GetValue(ok.Value)!;
    }

    [Fact]
    public async Task SeedAsync_InsertsSamplesOnceAndKeepsExistingRows()
    {
        await using var db = CreateDb($"catalog_seed_{Guid.NewGuid()}");
        var seed = new ProductCatalogSeedService(db);

        // First run inserts the bundled samples into the shared catalog.
        Assert.Equal(8, await seed.SeedAsync());
        Assert.Equal(8, await db.Products.CountAsync());
        Assert.Equal(8, await db.Products.CountAsync(p => p.HouseholdId == Guid.Empty));

        // A row that already exists must never be overwritten.
        var milk = await db.Products.SingleAsync(p => p.Barcode == MilkBarcode);
        milk.Name = "Household custom milk";
        milk.Source = "open-food-facts";
        await db.SaveChangesAsync();

        Assert.Equal(0, await seed.SeedAsync());
        Assert.Equal(8, await db.Products.CountAsync());

        var kept = await db.Products.AsNoTracking().SingleAsync(p => p.Barcode == MilkBarcode);
        Assert.Equal("Household custom milk", kept.Name);
        Assert.Equal("open-food-facts", kept.Source);
    }

    [Fact]
    public async Task LookupByBarcode_ReturnsStoredProductWithoutCallingOpenFoodFacts()
    {
        await using var db = CreateDb($"catalog_lookup_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();
        var httpFactory = new RecordingHttpClientFactory();
        var controller = CreateController(db, httpFactory, Guid.NewGuid());

        var result = await controller.LookupByBarcode("004-1190-468126", CancellationToken.None);

        Assert.Equal(0, httpFactory.CallCount);
        var payload = ReadPayload(result);
        using var doc = JsonDocument.Parse(payload);

        var profile = doc.RootElement.GetProperty("profile");
        Assert.Equal(MilkBarcode, profile.GetProperty("barcode").GetString());
        Assert.Equal("Clover Valley Creamery", profile.GetProperty("brand").GetString());
        Assert.Equal("B", profile.GetProperty("nutrition").GetProperty("nutriScore").GetString());

        var suggestion = doc.RootElement.GetProperty("suggestion");
        Assert.Equal("Whole Milk", suggestion.GetProperty("name").GetString());
        Assert.Equal("gallon", suggestion.GetProperty("unit").GetString());
    }

    [Fact]
    public async Task LookupByBarcode_MatchesTwelveDigitUpcToStoredEan()
    {
        await using var db = CreateDb($"catalog_upc_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();
        var httpFactory = new RecordingHttpClientFactory();
        var controller = CreateController(db, httpFactory, Guid.NewGuid());

        var result = await controller.LookupByBarcode("041190468126", CancellationToken.None);

        Assert.Equal(0, httpFactory.CallCount);
        Assert.Contains("Whole Milk", ReadPayload(result));
    }

    [Fact]
    public async Task LookupByBarcode_RejectsInvalidCheckDigitWithoutCallingOpenFoodFacts()
    {
        await using var db = CreateDb($"catalog_digit_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();
        var httpFactory = new RecordingHttpClientFactory();
        var controller = CreateController(db, httpFactory, Guid.NewGuid());

        // One digit typed wrong on the milk barcode, so the check digit no longer matches.
        var result = await controller.LookupByBarcode("0041190468127", CancellationToken.None);

        Assert.Equal(0, httpFactory.CallCount);
        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Equal(8, await db.Products.CountAsync());
    }

    [Fact]
    public async Task LookupByBarcode_TrustsAStoredRowEvenWhenItsCheckDigitFails()
    {
        await using var db = CreateDb($"catalog_stored_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();

        // A shared row saved before the digit check existed can keep an invalid check digit.
        db.Products.Add(new ProductCatalogEntry
        {
            HouseholdId = Guid.Empty,
            Barcode = "9999999999991",
            Name = "Legacy Row",
            Category = "Pantry",
            Source = "open-food-facts",
            ProfileJson = "{\"barcode\":\"9999999999991\",\"brand\":\"Legacy\"}",
            SuggestionJson =
                "{\"name\":\"Legacy Row\",\"category\":\"Pantry\",\"aisle\":\"Pantry\",\"unit\":\"pack\",\"standardPackUnits\":1,\"baselineDays\":14,\"scalesWithHousehold\":true}",
        });
        await db.SaveChangesAsync();

        var httpFactory = new RecordingHttpClientFactory();
        var controller = CreateController(db, httpFactory, Guid.NewGuid());

        var result = await controller.LookupByBarcode("9999999999991", CancellationToken.None);

        Assert.Equal(0, httpFactory.CallCount);
        Assert.IsType<OkObjectResult>(result);
    }

    [Fact]
    public async Task UpdateProduct_SavesAPrivateCopyAndKeepsTheSharedRow()
    {
        await using var db = CreateDb($"catalog_update_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();
        var householdA = Guid.NewGuid();
        var controller = CreateController(db, new RecordingHttpClientFactory(), householdA);

        using var profile = JsonDocument.Parse(
            """
            {"barcode":"0041190468126","brand":"Clover Valley Creamery","packSize":{"amount":1,"unit":"gallon","servings":16},"nutrition":{"nutriScore":"A","allergens":["Dairy"]}}
            """
        );

        var result = await controller.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("Whole Milk (mine)", profile.RootElement),
            CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        Assert.Equal(0, ReadUpdatedItems(result));

        db.ChangeTracker.Clear();

        var shared = await db.Products
            .AsNoTracking()
            .SingleAsync(p => p.HouseholdId == Guid.Empty && p.Barcode == MilkBarcode);
        Assert.Equal("Whole Milk", shared.Name);
        Assert.DoesNotContain("mine", shared.SuggestionJson);
        Assert.Contains("\"nutriScore\":\"B\"", shared.ProfileJson);

        var mine = await db.Products
            .AsNoTracking()
            .SingleAsync(p => p.HouseholdId == householdA && p.Barcode == MilkBarcode);
        Assert.Equal("Whole Milk (mine)", mine.Name);
        Assert.Contains("Whole Milk (mine)", mine.SuggestionJson);
        Assert.Equal("Clover Valley Creamery", mine.Brand);

        // 8 shared rows plus 1 private row, with no duplicate.
        Assert.Equal(9, await db.Products.CountAsync());

        // A second edit updates the private row instead of adding another.
        var second = await controller.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("Whole Milk (mine again)", profile.RootElement),
            CancellationToken.None);
        Assert.IsType<OkObjectResult>(second);
        Assert.Equal(9, await db.Products.CountAsync());
        Assert.Equal(
            "Whole Milk (mine again)",
            (await db.Products.AsNoTracking().SingleAsync(p => p.HouseholdId == householdA)).Name);
    }

    [Fact]
    public async Task UpdateProduct_RejectsUnknownRowAndMismatchedBarcode()
    {
        await using var db = CreateDb($"catalog_reject_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();
        var controller = CreateController(db, new RecordingHttpClientFactory(), Guid.NewGuid());

        using var otherProfile = JsonDocument.Parse("""{"barcode":"0038000138416","brand":"Hearth & Grain"}""");

        var missing = await controller.UpdateProduct(
            "9999999999991",
            new UpdateCatalogProductRequest("Unknown product", otherProfile.RootElement),
            CancellationToken.None);
        Assert.IsType<NotFoundObjectResult>(missing);

        var mismatch = await controller.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("Milk", otherProfile.RootElement),
            CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(mismatch);

        var emptyName = await controller.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("  ", otherProfile.RootElement),
            CancellationToken.None);
        Assert.IsType<BadRequestObjectResult>(emptyName);
    }

    [Fact]
    public async Task UpdateProduct_RefreshesProfilesOnlyInThatHousehold()
    {
        await using var db = CreateDb($"catalog_refresh_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();

        var householdA = Guid.NewGuid();
        var householdB = Guid.NewGuid();

        db.Items.AddRange(
            new Item
            {
                Id = "item-milk-a",
                HouseholdId = householdA,
                Name = "Whole Milk",
                Category = "Dairy & Eggs",
                Unit = "gallon",
                ProductProfileJson =
                    "{\"barcode\":\"0041190468126\",\"brand\":\"Old Brand\",\"nutrition\":{\"nutriScore\":\"B\",\"allergens\":[\"Dairy\"]}}",
            },
            new Item
            {
                Id = "item-milk-b",
                HouseholdId = householdB,
                Name = "Milk (other household)",
                Category = "Dairy & Eggs",
                Unit = "gallon",
                ProductProfileJson = "{\"barcode\":\"041190468126\",\"brand\":\"Old Brand\"}",
            },
            new Item
            {
                Id = "item-oats",
                HouseholdId = householdA,
                Name = "Rolled Oats",
                Category = "Pantry",
                Unit = "canister",
                ProductProfileJson = "{\"barcode\":\"0030000010402\",\"brand\":\"Prairie Mill\"}",
            });
        await db.SaveChangesAsync();

        var controller = CreateController(db, new RecordingHttpClientFactory(), householdA);
        using var profile = JsonDocument.Parse(
            """{"barcode":"0041190468126","brand":"New Brand","nutrition":{"nutriScore":"A","allergens":[]}}""");

        var result = await controller.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("Whole Milk", profile.RootElement),
            CancellationToken.None);

        Assert.Equal(1, ReadUpdatedItems(result));

        db.ChangeTracker.Clear();
        var items = await db.Items.IgnoreQueryFilters().ToListAsync();

        using var milkA = JsonDocument.Parse(items.Single(i => i.Id == "item-milk-a").ProductProfileJson!);
        Assert.Equal("New Brand", milkA.RootElement.GetProperty("brand").GetString());
        Assert.Equal("A", milkA.RootElement.GetProperty("nutrition").GetProperty("nutriScore").GetString());

        using var milkB = JsonDocument.Parse(items.Single(i => i.Id == "item-milk-b").ProductProfileJson!);
        Assert.Equal("Old Brand", milkB.RootElement.GetProperty("brand").GetString());

        using var oats = JsonDocument.Parse(items.Single(i => i.Id == "item-oats").ProductProfileJson!);
        Assert.Equal("Prairie Mill", oats.RootElement.GetProperty("brand").GetString());
    }

    [Fact]
    public async Task PrivateRows_AreInvisibleToOtherHouseholds()
    {
        await using var db = CreateDb($"catalog_private_{Guid.NewGuid()}");
        await new ProductCatalogSeedService(db).SeedAsync();

        var householdA = Guid.NewGuid();
        var householdB = Guid.NewGuid();
        var controllerA = CreateController(db, new RecordingHttpClientFactory(), householdA);
        var controllerB = CreateController(db, new RecordingHttpClientFactory(), householdB);

        using var profile = JsonDocument.Parse(
            """{"barcode":"0041190468126","brand":"Household A brand","nutrition":{"nutriScore":"A"}}""");
        var edit = await controllerA.UpdateProduct(
            MilkBarcode,
            new UpdateCatalogProductRequest("Household A milk", profile.RootElement),
            CancellationToken.None);
        Assert.IsType<OkObjectResult>(edit);

        // Household A reads its own row.
        Assert.Contains("Household A milk", ReadPayload(await controllerA.LookupByBarcode(MilkBarcode, CancellationToken.None)));

        // Household B still reads the shared row and never sees A's row in the chip list.
        var payloadB = ReadPayload(await controllerB.LookupByBarcode(MilkBarcode, CancellationToken.None));
        Assert.Contains("Whole Milk", payloadB);
        Assert.DoesNotContain("Household A", payloadB);

        var listB = ReadPayload(await controllerB.ListCatalog(CancellationToken.None));
        Assert.Contains("Whole Milk", listB);
        Assert.DoesNotContain("Household A", listB);
    }

    /// <summary>Fails loudly if the controller reaches for Open Food Facts.</summary>
    private sealed class RecordingHttpClientFactory : IHttpClientFactory
    {
        public int CallCount { get; private set; }

        public HttpClient CreateClient(string name)
        {
            CallCount++;
            throw new InvalidOperationException(
                "Open Food Facts must not be called when the product is stored in the catalog.");
        }
    }
}
