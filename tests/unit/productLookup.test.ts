import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAllergenConflicts,
  listSampleBarcodes,
  isValidBarcode,
  localProductLookupService,
  lookupBarcodeAsync,
  lookupByBarcode,
  mapOpenFoodFactsProduct,
  SAMPLE_PRODUCT_CATALOG,
} from "../../frontend/src/domain/productLookup";
import type { Item } from "../../frontend/src/domain/types";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-test",
    name: "Test Item",
    category: "Pantry",
    unit: "unit",
    standardPackUnits: 1,
    baselineDays: 14,
    scalesWithHousehold: true,
    purchases: [],
    ...overrides,
  };
}

describe("lookupByBarcode", () => {
  it("returns an existing tracked item before checking the sample catalog", () => {
    const sampleEntry = SAMPLE_PRODUCT_CATALOG[0];
    const tracked = makeItem({
      id: "item-existing-1",
      name: "My Custom Tracked Milk",
      productProfile: {
        barcode: sampleEntry.profile.barcode,
        brand: "Local Creamery",
      },
    });

    const result = lookupByBarcode(sampleEntry.profile.barcode!, [tracked]);
    expect(result.kind).toBe("existing-item");
    if (result.kind === "existing-item") {
      expect(result.item.id).toBe("item-existing-1");
      expect(result.item.name).toBe("My Custom Tracked Milk");
    }
  });

  it("normalizes whitespace and hyphens when matching barcodes", () => {
    const sampleEntry = SAMPLE_PRODUCT_CATALOG[0];
    const raw = sampleEntry.profile.barcode!;
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)} ${raw.slice(8)}`;

    const tracked = makeItem({
      id: "item-hyphen",
      productProfile: { barcode: raw },
    });

    const existingMatch = lookupByBarcode(formatted, [tracked]);
    expect(existingMatch.kind).toBe("existing-item");

    const catalogMatch = lookupByBarcode(formatted, []);
    expect(catalogMatch.kind).toBe("catalog-hit");
  });

  it("falls back to sample Open Food Facts-shaped product records when not tracked", () => {
    const sampleEntry = SAMPLE_PRODUCT_CATALOG[1] ?? SAMPLE_PRODUCT_CATALOG[0];
    const result = lookupByBarcode(sampleEntry.profile.barcode!, []);

    expect(result.kind).toBe("catalog-hit");
    if (result.kind === "catalog-hit") {
      expect(result.profile.barcode).toBe(sampleEntry.profile.barcode);
      expect(result.profile.brand).toBeTruthy();
      expect(result.profile.packSize?.amount).toBeGreaterThan(0);
      expect(result.profile.nutrition?.nutriScore).toMatch(/^[A-E]$/);
      expect(result.profile.nutrition?.novaGroup).toBeGreaterThanOrEqual(1);
      expect(result.profile.nutrition?.novaGroup).toBeLessThanOrEqual(4);
      expect(result.suggestion.name).toBeTruthy();
      expect(result.suggestion.category).toBeTruthy();
    }
  });

  it("returns not-found for unknown or empty barcodes", () => {
    expect(lookupByBarcode("9999999999999", [])).toEqual({ kind: "not-found" });
    expect(lookupByBarcode("   ", [])).toEqual({ kind: "not-found" });
  });

  it("exposes ProductLookupService contract and sample barcode catalog helper", () => {
    const samples = listSampleBarcodes();
    expect(samples.length).toBeGreaterThanOrEqual(5);
    for (const entry of samples) {
      expect(entry.barcode).toBeTruthy();
      expect(entry.name).toBeTruthy();
      expect(localProductLookupService.lookupByBarcode(entry.barcode, []).kind).toBe(
        "catalog-hit"
      );
    }
  });
});

describe("getAllergenConflicts", () => {
  it("matches case-insensitively against household restrictedAllergens", () => {
    const item = makeItem({
      name: "Almond Granola",
      productProfile: {
        nutrition: {
          allergens: ["dairy", "TREE NUTS", "Wheat / gluten"],
        },
      },
    });

    const conflicts = getAllergenConflicts(item, ["Dairy", "Tree nuts", "Gluten", "Soy"]);
    expect(conflicts).toEqual(["Dairy", "Tree nuts", "Gluten"]);
  });

  it("handles Open Food Facts prefixed tags and common synonyms without false positives", () => {
    const item = makeItem({
      name: "Peanut Sauce",
      productProfile: {
        nutrition: {
          allergens: ["en:peanuts", "en:soybeans"],
        },
      },
    });

    expect(getAllergenConflicts(item, ["Tree nuts", "Soy"])).toEqual(["Soy"]);
    expect(getAllergenConflicts(item, ["Peanuts"])).toEqual(["Peanuts"]);
  });

  it("returns empty array when item has no allergens or restrictions are empty", () => {
    const plain = makeItem({ name: "Fresh Spinach" });
    expect(getAllergenConflicts(plain, ["Dairy", "Tree nuts"])).toEqual([]);
    expect(
      getAllergenConflicts(
        makeItem({ productProfile: { nutrition: { allergens: ["Milk"] } } }),
        []
      )
    ).toEqual([]);
  });
});

describe("Open Food Facts mapping & async lookup", () => {
  it("maps an Open Food Facts product payload to ProductProfile and CatalogSuggestion", () => {
    const mapped = mapOpenFoodFactsProduct("3017620422003", {
      product_name: "Hazelnut Spread",
      brands: "Ferrero, Nutella",
      categories_tags: ["en:breakfasts", "en:spreads"],
      quantity: "400 g",
      nutriscore_grade: "e",
      nova_group: 4,
      allergens_tags: ["en:milk", "en:nuts", "en:soybeans"],
      ingredients_text: "Sugar, palm oil, hazelnuts, milk, cocoa, soy lecithin.",
      nutriments: {
        "energy-kcal_100g": 539,
        proteins_100g: 6.3,
        sugars_100g: 56.3,
        fiber_100g: 3.4,
        sodium_100g: 0.042,
      },
    });

    expect(mapped).not.toBeNull();
    expect(mapped!.profile.barcode).toBe("3017620422003");
    expect(mapped!.profile.brand).toBe("Ferrero");
    expect(mapped!.profile.packSize).toEqual({ amount: 400, unit: "g" });
    expect(mapped!.profile.nutrition?.nutriScore).toBe("E");
    expect(mapped!.profile.nutrition?.novaGroup).toBe(4);
    expect(mapped!.profile.nutrition?.allergens).toEqual(["Dairy", "Tree nuts", "Soy"]);
    expect(mapped!.profile.nutrition?.sodiumMg).toBe(42);
    expect(mapped!.suggestion.name).toBe("Hazelnut Spread");
    expect(mapped!.suggestion.unit).toBe("pack");
  });

  it("checks the GS1 check digit before asking the catalog", async () => {
    for (const entry of SAMPLE_PRODUCT_CATALOG) {
      expect(isValidBarcode(entry.profile.barcode!)).toBe(true);
    }

    expect(isValidBarcode("0041190468126")).toBe(true);
    expect(isValidBarcode("041190468126")).toBe(true);
    expect(isValidBarcode("0041190468127")).toBe(false);
    expect(isValidBarcode("0411904")).toBe(false);
    expect(isValidBarcode("")).toBe(false);
    expect(isValidBarcode("00411O0468126")).toBe(false);

    const fetchMock = vi.fn(async () => new Response("{}", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await lookupBarcodeAsync("0041190468127", [], "http://127.0.0.1:5002");
    expect(res.kind).toBe("invalid");
  });

  it("prefers the API catalog over the bundled sample for the same barcode", async () => {
    const sample = SAMPLE_PRODUCT_CATALOG[1];
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          profile: { barcode: sample.profile.barcode, brand: "Edited Brand" },
          suggestion: {
            name: "Edited In Database",
            category: "Pantry",
            unit: "box",
            standardPackUnits: 1,
            baselineDays: 30,
            scalesWithHousehold: false,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await lookupBarcodeAsync(
      sample.profile.barcode!,
      [],
      "http://127.0.0.1:5002",
      "11111111-1111-1111-1111-111111111111"
    );

    // The household id travels with the request, so private rows stay private.
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/api/products/${sample.profile.barcode}`),
      expect.objectContaining({
        headers: { "X-Household-Id": "11111111-1111-1111-1111-111111111111" },
      })
    );
    expect(res.kind).toBe("catalog-hit");
    if (res.kind === "catalog-hit") {
      expect(res.suggestion.name).toBe("Edited In Database");
      expect(res.profile.brand).toBe("Edited Brand");
    }
  });

  it("returns local sample hits immediately without network calls", async () => {
    const sample = SAMPLE_PRODUCT_CATALOG[0];
    const res = await lookupBarcodeAsync(sample.profile.barcode!, []);
    expect(res.kind).toBe("catalog-hit");
    if (res.kind === "catalog-hit") {
      expect(res.suggestion.name).toBe(sample.suggestion.name);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
