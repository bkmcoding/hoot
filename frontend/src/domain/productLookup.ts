import type { Item, ProductProfile } from "./types";

export interface CatalogSuggestion {
  name: string;
  category: string;
  aisle?: string;
  unit: string;
  standardPackUnits: number;
  baselineDays: number;
  scalesWithHousehold: boolean;
  estimatedPrice?: number;
  preferredStore?: string;
}

export interface SampleCatalogEntry {
  profile: ProductProfile;
  suggestion: CatalogSuggestion;
}

export interface SampleBarcodeSummary {
  barcode: string;
  name: string;
  brand?: string;
  category: string;
}

export type BarcodeMatchResult =
  | { kind: "existing-item"; item: Item }
  | { kind: "catalog-hit"; profile: ProductProfile; suggestion: CatalogSuggestion }
  | { kind: "not-found" };

export interface ProductLookupService {
  readonly id: string;
  readonly name: string;
  lookupByBarcode(barcode: string, items: Item[]): BarcodeMatchResult;
  listSampleBarcodes(): SampleBarcodeSummary[];
}

/**
 * Sample Open Food Facts-shaped product catalog for local demo, testing, and manual barcode entry.
 * Designed so a live Open Food Facts HTTP client can fulfill ProductLookupService without UI changes.
 */
export const SAMPLE_PRODUCT_CATALOG: readonly SampleCatalogEntry[] = [
  {
    profile: {
      barcode: "0041190468126",
      brand: "Clover Valley Creamery",
      packSize: { amount: 1, unit: "gallon", servings: 16 },
      nutrition: {
        nutriScore: "B",
        novaGroup: 1,
        allergens: ["Dairy"],
        ingredientsSummary: "Pasteurized grade A whole milk, vitamin D3.",
        caloriesPerServing: 150,
        proteinG: 8,
        sugarG: 12,
        fiberG: 0,
        sodiumMg: 125,
      },
    },
    suggestion: {
      name: "Whole Milk",
      category: "Dairy & Eggs",
      aisle: "Dairy & Eggs",
      unit: "gallon",
      standardPackUnits: 1,
      baselineDays: 7,
      scalesWithHousehold: true,
      estimatedPrice: 4.69,
      preferredStore: "Corner Market",
    },
  },
  {
    profile: {
      barcode: "0038000138416",
      brand: "Hearth & Grain",
      packSize: { amount: 14, unit: "oz", servings: 10 },
      nutrition: {
        nutriScore: "C",
        novaGroup: 4,
        allergens: ["Gluten", "Wheat"],
        ingredientsSummary: "Whole grain oats, wheat flour, brown sugar, cinnamon, salt.",
        caloriesPerServing: 140,
        proteinG: 3,
        sugarG: 9,
        fiberG: 3,
        sodiumMg: 160,
      },
    },
    suggestion: {
      name: "Cinnamon Oat Cereal",
      category: "Pantry",
      aisle: "Pantry",
      unit: "box",
      standardPackUnits: 1,
      baselineDays: 14,
      scalesWithHousehold: true,
      estimatedPrice: 4.99,
      preferredStore: "Corner Market",
    },
  },
  {
    profile: {
      barcode: "0737628064502",
      brand: "Cascade Soyworks",
      packSize: { amount: 14, unit: "oz", servings: 4 },
      nutrition: {
        nutriScore: "A",
        novaGroup: 1,
        allergens: ["Soy"],
        ingredientsSummary: "Filtered water, organic soybeans, calcium sulfate.",
        caloriesPerServing: 90,
        proteinG: 10,
        sugarG: 0,
        fiberG: 1,
        sodiumMg: 15,
      },
    },
    suggestion: {
      name: "Organic Extra Firm Tofu",
      category: "Dairy & Eggs",
      aisle: "Dairy & Eggs",
      unit: "block",
      standardPackUnits: 1,
      baselineDays: 10,
      scalesWithHousehold: true,
      estimatedPrice: 2.99,
      preferredStore: "Greenleaf Co-op",
    },
  },
  {
    profile: {
      barcode: "0041520893012",
      brand: "Meadow Vale",
      packSize: { amount: 64, unit: "fl oz", servings: 8 },
      nutrition: {
        nutriScore: "B",
        novaGroup: 3,
        allergens: ["Tree nuts"],
        ingredientsSummary: "Filtered water, roasted cashews, sea salt, gellan gum.",
        caloriesPerServing: 60,
        proteinG: 2,
        sugarG: 0,
        fiberG: 0,
        sodiumMg: 110,
      },
    },
    suggestion: {
      name: "Unsweetened Cashew Milk",
      category: "Beverages",
      aisle: "Beverages",
      unit: "carton",
      standardPackUnits: 1,
      baselineDays: 9,
      scalesWithHousehold: true,
      estimatedPrice: 4.29,
      preferredStore: "Greenleaf Co-op",
    },
  },
  {
    profile: {
      barcode: "0070470003016",
      brand: "Redwood Kettle",
      packSize: { amount: 8, unit: "oz", servings: 8 },
      nutrition: {
        nutriScore: "D",
        novaGroup: 3,
        allergens: [],
        ingredientsSummary: "Potatoes, expeller-pressed sunflower oil, sea salt.",
        caloriesPerServing: 150,
        proteinG: 2,
        sugarG: 0,
        fiberG: 1,
        sodiumMg: 140,
      },
    },
    suggestion: {
      name: "Sea Salt Kettle Chips",
      category: "Pantry",
      aisle: "Pantry",
      unit: "bag",
      standardPackUnits: 1,
      baselineDays: 12,
      scalesWithHousehold: true,
      estimatedPrice: 3.79,
      preferredStore: "Corner Market",
    },
  },
  {
    profile: {
      barcode: "0028400090896",
      brand: "Soleil Citrus",
      packSize: { amount: 6, unit: "cans", servings: 6 },
      nutrition: {
        nutriScore: "E",
        novaGroup: 4,
        allergens: [],
        ingredientsSummary: "Carbonated water, cane sugar, blood orange juice concentrate, citric acid.",
        caloriesPerServing: 130,
        proteinG: 0,
        sugarG: 31,
        fiberG: 0,
        sodiumMg: 20,
      },
    },
    suggestion: {
      name: "Blood Orange Sparkling Soda",
      category: "Beverages",
      aisle: "Beverages",
      unit: "6-pack",
      standardPackUnits: 1,
      baselineDays: 14,
      scalesWithHousehold: true,
      estimatedPrice: 5.99,
      preferredStore: "Corner Market",
    },
  },
  {
    profile: {
      barcode: "0036800412019",
      brand: "Sierra Orchard",
      packSize: { amount: 16, unit: "oz", servings: 14 },
      nutrition: {
        nutriScore: "B",
        novaGroup: 3,
        allergens: ["Tree nuts", "Almonds"],
        ingredientsSummary: "Dry roasted California almonds, sea salt.",
        caloriesPerServing: 190,
        proteinG: 7,
        sugarG: 1,
        fiberG: 3,
        sodiumMg: 65,
      },
    },
    suggestion: {
      name: "Roasted Almond Butter",
      category: "Pantry",
      aisle: "Pantry",
      unit: "jar",
      standardPackUnits: 1,
      baselineDays: 18,
      scalesWithHousehold: true,
      estimatedPrice: 8.49,
      preferredStore: "Greenleaf Co-op",
    },
  },
  {
    profile: {
      barcode: "0030000010402",
      brand: "Prairie Mill",
      packSize: { amount: 32, unit: "oz", servings: 22 },
      nutrition: {
        nutriScore: "A",
        novaGroup: 1,
        allergens: ["Gluten"],
        ingredientsSummary: "100% whole grain rolled oats.",
        caloriesPerServing: 150,
        proteinG: 5,
        sugarG: 1,
        fiberG: 4,
        sodiumMg: 0,
      },
    },
    suggestion: {
      name: "Rolled Oats",
      category: "Pantry",
      aisle: "Pantry",
      unit: "canister",
      standardPackUnits: 1,
      baselineDays: 21,
      scalesWithHousehold: true,
      estimatedPrice: 4.49,
      preferredStore: "Corner Market",
    },
  },
];

/** Strip formatting whitespace and hyphens from a barcode string. */
export function normalizeBarcode(barcode: string): string {
  return barcode.replace(/[\s-]+/g, "").trim();
}

function barcodesMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const normA = normalizeBarcode(a);
  const normB = normalizeBarcode(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  // Support 12-digit UPC-A vs 13-digit EAN-13 with leading zero
  if (normA.length === 12 && normB === `0${normA}`) return true;
  if (normB.length === 12 && normA === `0${normB}`) return true;
  return false;
}

function cloneProfile(profile: ProductProfile): ProductProfile {
  return {
    ...profile,
    packSize: profile.packSize ? { ...profile.packSize } : undefined,
    nutrition: profile.nutrition
      ? {
          ...profile.nutrition,
          allergens: profile.nutrition.allergens
            ? [...profile.nutrition.allergens]
            : undefined,
        }
      : undefined,
  };
}

/** Look up a barcode against existing tracked items first, then the sample catalog. */
export function lookupByBarcode(barcode: string, items: Item[]): BarcodeMatchResult {
  const normalized = normalizeBarcode(barcode);
  if (!normalized) {
    return { kind: "not-found" };
  }

  const existing = items.find((item) =>
    barcodesMatch(item.productProfile?.barcode, normalized)
  );
  if (existing) {
    return { kind: "existing-item", item: existing };
  }

  const catalogHit = SAMPLE_PRODUCT_CATALOG.find((entry) =>
    barcodesMatch(entry.profile.barcode, normalized)
  );
  if (catalogHit) {
    return {
      kind: "catalog-hit",
      profile: cloneProfile(catalogHit.profile),
      suggestion: { ...catalogHit.suggestion },
    };
  }

  return { kind: "not-found" };
}

/** Return summary metadata for all sample barcodes in the local catalog. */
export function listSampleBarcodes(): SampleBarcodeSummary[] {
  return SAMPLE_PRODUCT_CATALOG.filter((entry) => Boolean(entry.profile.barcode)).map(
    (entry) => ({
      barcode: entry.profile.barcode as string,
      name: entry.suggestion.name,
      brand: entry.profile.brand,
      category: entry.suggestion.category,
    })
  );
}

export const localProductLookupService: ProductLookupService = {
  id: "local-open-food-facts-sample",
  name: "Local Open Food Facts Catalog",
  lookupByBarcode,
  listSampleBarcodes,
};

const ALLERGEN_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["dairy", "milk", "lactose", "whey", "casein"],
  ["gluten", "wheat", "barley", "rye"],
  [
    "tree nuts",
    "tree nut",
    "almond",
    "almonds",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "hazelnut",
    "hazelnuts",
    "pistachio",
    "pistachios",
    "macadamia",
  ],
  ["peanut", "peanuts"],
  ["soy", "soybean", "soybeans", "soya"],
  ["egg", "eggs"],
  ["fish", "salmon", "tuna", "cod"],
  ["shellfish", "crustacean", "crustaceans", "shrimp", "crab", "lobster"],
  ["sesame", "sesame seeds"],
];

function normalizeAllergenToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]{2}:/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function getSynonymGroupIndex(token: string): number {
  for (let i = 0; i < ALLERGEN_SYNONYM_GROUPS.length; i += 1) {
    if (ALLERGEN_SYNONYM_GROUPS[i].includes(token)) {
      return i;
    }
  }
  return -1;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function allergenMatchesRestriction(
  itemAllergenRaw: string,
  restrictedRaw: string
): boolean {
  const itemNorm = normalizeAllergenToken(itemAllergenRaw);
  const restrictedNorm = normalizeAllergenToken(restrictedRaw);
  if (!itemNorm || !restrictedNorm) return false;

  if (itemNorm === restrictedNorm) return true;

  const itemGroup = getSynonymGroupIndex(itemNorm);
  const restrictedGroup = getSynonymGroupIndex(restrictedNorm);
  if (itemGroup !== -1 && itemGroup === restrictedGroup) {
    return true;
  }

  // Split composite strings like "Wheat / gluten" or "Tree nuts (Almonds)" into sub-tokens
  const subTokens = itemNorm
    .split(/[/,;()]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  for (const sub of subTokens) {
    if (sub === restrictedNorm) return true;
    const subGroup = getSynonymGroupIndex(sub);
    if (subGroup !== -1 && subGroup === restrictedGroup) {
      return true;
    }
  }

  // Whole-phrase match inside longer allergen notes (avoid "nut" matching "coconut" or "peanut" matching "tree nuts")
  const restrictedBoundary = new RegExp(`\\b${escapeRegExp(restrictedNorm)}\\b`);
  if (restrictedBoundary.test(itemNorm)) {
    if (restrictedNorm === "nut" || restrictedNorm === "nuts") {
      return !/\bpeanuts?\b/.test(itemNorm) && !/\bcoconuts?\b/.test(itemNorm);
    }
    return true;
  }

  return false;
}

/**
 * Return configured household restrictedAllergens that conflict with an item's
 * Open Food Facts nutrition allergen list (case-insensitive, deduplicated).
 */
export function getAllergenConflicts(
  item: Item,
  restrictedAllergens: string[]
): string[] {
  const itemAllergens = item.productProfile?.nutrition?.allergens;
  if (!itemAllergens || itemAllergens.length === 0) return [];
  if (!restrictedAllergens || restrictedAllergens.length === 0) return [];

  const matches: string[] = [];
  const seen = new Set<string>();

  for (const restriction of restrictedAllergens) {
    const trimmed = restriction.trim();
    if (!trimmed) continue;
    const key = normalizeAllergenToken(trimmed);
    if (seen.has(key)) continue;

    const hasConflict = itemAllergens.some((allergen) =>
      allergenMatchesRestriction(allergen, trimmed)
    );
    if (hasConflict) {
      seen.add(key);
      matches.push(trimmed);
    }
  }

  return matches;
}
