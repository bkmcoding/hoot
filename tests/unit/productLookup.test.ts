import { describe, expect, it } from "vitest";
import {
  getAllergenConflicts,
  listSampleBarcodes,
  localProductLookupService,
  lookupByBarcode,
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
