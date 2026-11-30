import {
  createDefaultHousehold,
  createInitialState,
  HOOT_STATE_VERSION,
} from "../domain/seedData";
import type {
  ConfidenceStrictness,
  HootState,
  HouseholdConfig,
  InCartEntry,
  InCartSession,
  Item,
  Purchase,
  TripBatch,
} from "../domain/types";

export const HOOT_STORAGE_KEY = "hoot.state.v1";
export const CURRENT_STATE_VERSION = HOOT_STATE_VERSION;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isValidStrictness(value: unknown): value is ConfidenceStrictness {
  return value === "relaxed" || value === "balanced" || value === "strict";
}

function isValidPurchase(value: unknown): value is Purchase {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.date === "string" &&
    value.date.length > 0 &&
    typeof value.quantity === "number" &&
    Number.isFinite(value.quantity)
  );
}

function isValidItem(value: unknown): value is Item {
  if (!isRecord(value)) return false;
  if (
    typeof value.id !== "string" ||
    value.id.trim().length === 0 ||
    typeof value.name !== "string" ||
    value.name.trim().length === 0 ||
    typeof value.category !== "string" ||
    typeof value.unit !== "string" ||
    typeof value.standardPackUnits !== "number" ||
    !Number.isFinite(value.standardPackUnits) ||
    typeof value.baselineDays !== "number" ||
    !Number.isFinite(value.baselineDays) ||
    typeof value.scalesWithHousehold !== "boolean" ||
    !Array.isArray(value.purchases)
  ) {
    return false;
  }

  return value.purchases.every(isValidPurchase);
}

function sanitizeHousehold(raw: unknown): HouseholdConfig | null {
  if (!isRecord(raw)) return null;
  const fallback = createDefaultHousehold();

  const adults =
    typeof raw.adults === "number" && Number.isFinite(raw.adults) && raw.adults >= 0
      ? raw.adults
      : fallback.adults;
  const children =
    typeof raw.children === "number" && Number.isFinite(raw.children) && raw.children >= 0
      ? raw.children
      : fallback.children;
  const leadTimeBufferDays =
    typeof raw.leadTimeBufferDays === "number" &&
    Number.isFinite(raw.leadTimeBufferDays) &&
    raw.leadTimeBufferDays >= 0
      ? raw.leadTimeBufferDays
      : fallback.leadTimeBufferDays;
  const recencyWeight =
    typeof raw.recencyWeight === "number" &&
    Number.isFinite(raw.recencyWeight) &&
    raw.recencyWeight >= 0 &&
    raw.recencyWeight <= 1
      ? raw.recencyWeight
      : fallback.recencyWeight;

  return {
    members: fallback.members,
    adults,
    children,
    leadTimeBufferDays,
    restrictedAllergens: isStringArray(raw.restrictedAllergens)
      ? raw.restrictedAllergens
      : fallback.restrictedAllergens,
    advancedMode:
      typeof raw.advancedMode === "boolean" ? raw.advancedMode : fallback.advancedMode,
    recencyWeight,
    seasonalityEnabled:
      typeof raw.seasonalityEnabled === "boolean"
        ? raw.seasonalityEnabled
        : fallback.seasonalityEnabled,
    confidenceStrictness: isValidStrictness(raw.confidenceStrictness)
      ? raw.confidenceStrictness
      : fallback.confidenceStrictness,
    aisleOrder: isStringArray(raw.aisleOrder) ? raw.aisleOrder : fallback.aisleOrder,
    dietaryPreferences: isStringArray(raw.dietaryPreferences)
      ? raw.dietaryPreferences
      : fallback.dietaryPreferences,
  };
}

function isValidInCartEntry(value: unknown): value is InCartEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.itemId === "string" &&
    typeof value.quantity === "number" &&
    Number.isFinite(value.quantity) &&
    typeof value.checked === "boolean" &&
    typeof value.addedAt === "string"
  );
}

function sanitizeInCartSession(raw: unknown): InCartSession {
  const empty: InCartSession = {
    activeTripBatchId: null,
    entries: {},
    skippedItemIds: [],
    pulledInItemIds: [],
    startedAt: null,
  };
  if (!isRecord(raw)) return empty;

  const entries: Record<string, InCartEntry> = {};
  if (isRecord(raw.entries)) {
    for (const [key, entry] of Object.entries(raw.entries)) {
      if (isValidInCartEntry(entry)) {
        entries[key] = entry;
      }
    }
  }

  return {
    activeTripBatchId:
      typeof raw.activeTripBatchId === "string" ? raw.activeTripBatchId : null,
    entries,
    skippedItemIds: isStringArray(raw.skippedItemIds) ? raw.skippedItemIds : [],
    pulledInItemIds: isStringArray(raw.pulledInItemIds) ? raw.pulledInItemIds : [],
    store: typeof raw.store === "string" ? raw.store : undefined,
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : null,
  };
}

function isValidTripBatch(value: unknown): value is TripBatch {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.targetDate === "string" &&
    isStringArray(value.itemIds) &&
    typeof value.createdAt === "string"
  );
}

/**
 * Validate and migrate a parsed storage payload into a sound HootState.
 * Returns null if the version or core structure cannot be trusted.
 */
export function validateAndMigrateState(raw: unknown): HootState | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== CURRENT_STATE_VERSION) return null;
  if (!Array.isArray(raw.items)) return null;
  if (!raw.items.every(isValidItem)) return null;

  const household = sanitizeHousehold(raw.household);
  if (!household) return null;

  const inCartSession = sanitizeInCartSession(raw.inCartSession);
  const tripBatches = Array.isArray(raw.tripBatches)
    ? raw.tripBatches.filter(isValidTripBatch)
    : [];

  return {
    version: CURRENT_STATE_VERSION,
    items: raw.items,
    household,
    inCartSession,
    tripBatches,
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Load persisted HootState from localStorage, recovering cleanly to createInitialState()
 * when storage is unavailable, empty, corrupt JSON, or fails version/shape validation.
 */
export function loadState(referenceDate?: Date): HootState {
  const storage = getSafeStorage();
  if (!storage) {
    return createInitialState(referenceDate);
  }

  try {
    const raw = storage.getItem(HOOT_STORAGE_KEY);
    if (!raw) {
      return createInitialState(referenceDate);
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = validateAndMigrateState(parsed);
    if (!validated) {
      return createInitialState(referenceDate);
    }
    return validated;
  } catch {
    return createInitialState(referenceDate);
  }
}

/** Persist HootState to localStorage, ignoring storage unavailability or quota errors. */
export function saveState(state: HootState): void {
  const storage = getSafeStorage();
  if (!storage) return;

  try {
    storage.setItem(HOOT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Gracefully ignore QuotaExceededError or SecurityError
  }
}

/** Reset persisted state to a fresh seed dataset and return it. */
export function resetState(referenceDate?: Date): HootState {
  const fresh = createInitialState(referenceDate);
  saveState(fresh);
  return fresh;
}
