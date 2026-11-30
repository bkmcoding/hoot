import {
  addDays,
  clientPredictionProvider,
  startOfDay,
  toISODate,
} from "./prediction";
import { resolveTypicalPrice } from "./pricing";
import type {
  HouseholdConfig,
  InCartEntry,
  InCartSession,
  Item,
  PredictionProvider,
  PredictionResult,
  Purchase,
  TripBatch,
  UrgencyZone,
} from "./types";

export type ShopInclusionReason = "due" | "batch" | "pulled_in" | "staged";

export interface ShopRosterItem {
  item: Item;
  prediction: PredictionResult;
  aisle: string;
  inclusionReason: ShopInclusionReason;
  isBatchPinned: boolean;
  isPulledIn: boolean;
  isSkipped: boolean;
  isStaged: boolean;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  entry: InCartEntry | null;
}

export interface ShopRosterGroup {
  aisle: string;
  items: ShopRosterItem[];
  stagedCount: number;
  totalCount: number;
}

export interface ForecastEntry {
  item: Item;
  prediction: PredictionResult;
  estimatedSpend: number;
  store?: string;
}

export interface ForecastWeek {
  weekIndex: number;
  label: string;
  startDate: string;
  endDate: string;
  items: ForecastEntry[];
  itemCount: number;
  estimatedSpend: number;
  byStore: Record<string, ForecastEntry[]>;
}

export interface CommitShopRunResult {
  updatedItems: Item[];
  committedCount: number;
  totalSpend: number;
}

const URGENCY_RANK: Record<UrgencyZone, number> = {
  overdue: 0,
  dueSoon: 1,
  watch: 2,
  steady: 3,
  paused: 4,
};

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function sanitizeQuantity(value: unknown, fallback = 1): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.round(value * 100) / 100;
  }
  return fallback;
}

function sanitizePrice(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return roundCurrency(value);
  }
  return fallback;
}

function resolveAisle(item: Item): string {
  const aisle = item.aisle?.trim();
  if (aisle) return aisle;
  const category = item.category?.trim();
  if (category) return category;
  return "Other";
}

function isCompletedOneTime(item: Item): boolean {
  return Boolean(item.isOneTime && (item.completed || item.purchases.length > 0));
}

function compareRosterItems(a: ShopRosterItem, b: ShopRosterItem): number {
  const zoneDiff = URGENCY_RANK[a.prediction.zone] - URGENCY_RANK[b.prediction.zone];
  if (zoneDiff !== 0) return zoneDiff;
  const daysDiff = a.prediction.daysRemaining - b.prediction.daysRemaining;
  if (daysDiff !== 0) return daysDiff;
  return a.item.name.localeCompare(b.item.name);
}

/** Create a clean, empty staged shopping session. */
export function createEmptyInCartSession(): InCartSession {
  return {
    activeTripBatchId: null,
    entries: {},
    skippedItemIds: [],
    pulledInItemIds: [],
    startedAt: null,
  };
}

/** Toggle an item in or out of the staged in-cart state without mutating input session or items. */
export function toggleStagedItem(
  session: InCartSession,
  itemId: string,
  defaults: { quantity: number; price: number }
): InCartSession {
  const existing = session.entries[itemId];
  const nextChecked = existing ? !existing.checked : true;
  const nowIso = new Date().toISOString();

  const nextEntry: InCartEntry = existing
    ? {
        ...existing,
        checked: nextChecked,
        pulledIn: existing.pulledIn ?? session.pulledInItemIds.includes(itemId),
      }
    : {
        itemId,
        quantity: sanitizeQuantity(defaults.quantity, 1),
        unitPrice: sanitizePrice(defaults.price, 0),
        checked: true,
        pulledIn: session.pulledInItemIds.includes(itemId),
        addedAt: nowIso,
      };

  const nextSkipped = nextChecked
    ? session.skippedItemIds.filter((id) => id !== itemId)
    : [...session.skippedItemIds];

  return {
    ...session,
    entries: {
      ...session.entries,
      [itemId]: nextEntry,
    },
    skippedItemIds: nextSkipped,
    startedAt: nextChecked ? (session.startedAt ?? nowIso) : (session.startedAt ?? null),
  };
}

/** Update quantity and/or unit price for a staged entry without mutating the session. */
export function updateStagedEntry(
  session: InCartSession,
  itemId: string,
  patch: { quantity?: number; price?: number }
): InCartSession {
  const existing = session.entries[itemId];
  const nextQuantity =
    patch.quantity !== undefined
      ? sanitizeQuantity(patch.quantity, existing?.quantity ?? 1)
      : (existing?.quantity ?? 1);
  const nextUnitPrice =
    patch.price !== undefined
      ? sanitizePrice(patch.price, existing?.unitPrice ?? 0)
      : existing?.unitPrice;

  const nextEntry: InCartEntry = existing
    ? {
        ...existing,
        quantity: nextQuantity,
        unitPrice: nextUnitPrice,
      }
    : {
        itemId,
        quantity: nextQuantity,
        unitPrice: nextUnitPrice,
        checked: false,
        pulledIn: session.pulledInItemIds.includes(itemId),
        addedAt: new Date().toISOString(),
      };

  return {
    ...session,
    entries: {
      ...session.entries,
      [itemId]: nextEntry,
    },
  };
}

/** Toggle per-trip skip for an item (skips out of active aisles, or restores on unskip). */
export function skipForTrip(session: InCartSession, itemId: string): InCartSession {
  const isCurrentlySkipped = session.skippedItemIds.includes(itemId);
  if (isCurrentlySkipped) {
    return {
      ...session,
      skippedItemIds: session.skippedItemIds.filter((id) => id !== itemId),
    };
  }

  const existing = session.entries[itemId];
  const nextEntries = existing
    ? {
        ...session.entries,
        [itemId]: { ...existing, checked: false },
      }
    : { ...session.entries };

  return {
    ...session,
    entries: nextEntries,
    skippedItemIds: [...session.skippedItemIds, itemId],
    pulledInItemIds: session.pulledInItemIds.filter((id) => id !== itemId),
  };
}

/** Toggle pulling an on-track item into the active Shop trip. */
export function pullIntoTrip(session: InCartSession, itemId: string): InCartSession {
  const isCurrentlyPulled = session.pulledInItemIds.includes(itemId);
  if (isCurrentlyPulled) {
    return {
      ...session,
      pulledInItemIds: session.pulledInItemIds.filter((id) => id !== itemId),
    };
  }

  return {
    ...session,
    pulledInItemIds: [...session.pulledInItemIds, itemId],
    skippedItemIds: session.skippedItemIds.filter((id) => id !== itemId),
  };
}

function classifyRosterItems(
  items: Item[],
  config: HouseholdConfig,
  session: InCartSession,
  activeBatch: TripBatch | null | undefined,
  referenceDate: Date,
  predictionProvider: PredictionProvider
): {
  activeItems: ShopRosterItem[];
  skippedItems: ShopRosterItem[];
  pullInCandidates: ShopRosterItem[];
} {
  const activeBatchIds = new Set(
    activeBatch && !activeBatch.completedAt ? activeBatch.itemIds : []
  );
  const skippedSet = new Set(session.skippedItemIds);
  const pulledInSet = new Set(session.pulledInItemIds);

  const activeItems: ShopRosterItem[] = [];
  const skippedItems: ShopRosterItem[] = [];
  const pullInCandidates: ShopRosterItem[] = [];

  for (const item of items) {
    const prediction = predictionProvider.predictItem(item, config, referenceDate);
    const entry = session.entries[item.id] ?? null;
    const isStaged = Boolean(entry?.checked);
    const isBatchPinned = activeBatchIds.has(item.id) && !isCompletedOneTime(item);
    const isPulledIn = pulledInSet.has(item.id);
    const isSkipped = skippedSet.has(item.id);
    const isDue =
      !item.isPaused &&
      !isCompletedOneTime(item) &&
      (prediction.zone === "overdue" || prediction.zone === "dueSoon");

    const isEligible = isDue || isBatchPinned || isPulledIn || isStaged;

    const quantity = entry
      ? sanitizeQuantity(entry.quantity, 1)
      : sanitizeQuantity(item.standardPackUnits, 1);
    const unitPrice =
      entry?.unitPrice !== undefined
        ? sanitizePrice(entry.unitPrice, 0)
        : resolveTypicalPrice(item) ?? 0;

    const inclusionReason: ShopInclusionReason = isPulledIn && !isDue
      ? "pulled_in"
      : isBatchPinned && !isDue
        ? "batch"
        : isDue
          ? "due"
          : "staged";

    const rosterItem: ShopRosterItem = {
      item,
      prediction,
      aisle: resolveAisle(item),
      inclusionReason,
      isBatchPinned,
      isPulledIn,
      isSkipped,
      isStaged,
      quantity,
      unitPrice,
      lineTotal: roundCurrency(quantity * unitPrice),
      entry,
    };

    if (isEligible && isSkipped) {
      skippedItems.push(rosterItem);
    } else if (isEligible) {
      activeItems.push(rosterItem);
    } else if (!item.isPaused && !isCompletedOneTime(item) && !isSkipped) {
      pullInCandidates.push(rosterItem);
    }
  }

  activeItems.sort(compareRosterItems);
  skippedItems.sort(compareRosterItems);
  pullInCandidates.sort(compareRosterItems);

  return { activeItems, skippedItems, pullInCandidates };
}

/** Build aisle-grouped active Shop roster ordered by household aisleOrder with alphabetical fallback. */
export function buildShopRoster(
  items: Item[],
  config: HouseholdConfig,
  session: InCartSession,
  activeBatch: TripBatch | null = null,
  referenceDate: Date = new Date(),
  predictionProvider: PredictionProvider = clientPredictionProvider
): ShopRosterGroup[] {
  const { activeItems } = classifyRosterItems(
    items,
    config,
    session,
    activeBatch,
    referenceDate,
    predictionProvider
  );

  const grouped = new Map<string, ShopRosterItem[]>();
  for (const entry of activeItems) {
    const existing = grouped.get(entry.aisle);
    if (existing) {
      existing.push(entry);
    } else {
      grouped.set(entry.aisle, [entry]);
    }
  }

  const orderIndex = new Map<string, number>();
  config.aisleOrder.forEach((aisle, index) => {
    const normalized = aisle.trim().toLowerCase();
    if (normalized && !orderIndex.has(normalized)) {
      orderIndex.set(normalized, index);
    }
  });

  const sortedAisles = Array.from(grouped.keys()).sort((a, b) => {
    const idxA = orderIndex.get(a.toLowerCase());
    const idxB = orderIndex.get(b.toLowerCase());
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return a.localeCompare(b);
  });

  return sortedAisles.map((aisle) => {
    const aisleItems = grouped.get(aisle) ?? [];
    const stagedCount = aisleItems.filter((entry) => entry.isStaged).length;
    return {
      aisle,
      items: aisleItems,
      stagedCount,
      totalCount: aisleItems.length,
    };
  });
}

/** Expose skipped due/pinned items separately so Shop UI can show implicit deferrals and unskip controls cleanly. */
export function buildSkippedShopItems(
  items: Item[],
  config: HouseholdConfig,
  session: InCartSession,
  activeBatch: TripBatch | null = null,
  referenceDate: Date = new Date(),
  predictionProvider: PredictionProvider = clientPredictionProvider
): ShopRosterItem[] {
  return classifyRosterItems(
    items,
    config,
    session,
    activeBatch,
    referenceDate,
    predictionProvider
  ).skippedItems;
}

/** Return non-due, non-paused items eligible to pull into the current Shop trip. */
export function buildPullInCandidates(
  items: Item[],
  config: HouseholdConfig,
  session: InCartSession,
  activeBatch: TripBatch | null = null,
  referenceDate: Date = new Date(),
  predictionProvider: PredictionProvider = clientPredictionProvider
): ShopRosterItem[] {
  return classifyRosterItems(
    items,
    config,
    session,
    activeBatch,
    referenceDate,
    predictionProvider
  ).pullInCandidates;
}

/**
 * Commit all checked staged entries as purchases (and mark staged one-off items completed)
 * without mutating input items or session.
 */
export function commitShopRun(
  items: Item[],
  session: InCartSession,
  referenceDate: Date = new Date()
): CommitShopRunResult {
  const refIso = toISODate(startOfDay(referenceDate));
  const skippedSet = new Set(session.skippedItemIds);
  let committedCount = 0;
  let totalSpendRaw = 0;

  const updatedItems = items.map((item) => {
    const entry = session.entries[item.id];
    if (!entry || !entry.checked || skippedSet.has(item.id)) {
      return {
        ...item,
        purchases: [...item.purchases],
      };
    }

    const quantity = sanitizeQuantity(
      entry.quantity,
      sanitizeQuantity(item.standardPackUnits, 1)
    );
    const hasExplicitUnitPrice = entry.unitPrice !== undefined;
    const fallbackTypical = resolveTypicalPrice(item);
    const unitPrice = hasExplicitUnitPrice
      ? sanitizePrice(entry.unitPrice, 0)
      : fallbackTypical ?? 0;
    const lineTotal = roundCurrency(quantity * unitPrice);
    const hasKnownPrice = hasExplicitUnitPrice || fallbackTypical !== undefined;

    const newPurchase: Purchase = {
      id: `pur-${item.id}-${refIso}-${item.purchases.length + 1}`,
      date: refIso,
      quantity,
      unit: item.unit,
      ...(hasKnownPrice ? { price: lineTotal } : {}),
      ...(session.store || item.preferredStore
        ? { store: session.store ?? item.preferredStore }
        : {}),
    };

    committedCount += 1;
    totalSpendRaw += lineTotal;

    return {
      ...item,
      purchases: [...item.purchases, newPurchase],
      lastPrice: unitPrice > 0 ? unitPrice : item.lastPrice,
      snoozedUntil: null,
      updatedAt: refIso,
      ...(item.isOneTime ? { completed: true } : {}),
    };
  });

  return {
    updatedItems,
    committedCount,
    totalSpend: roundCurrency(totalSpendRaw),
  };
}

function getForecastWeekLabel(weekIndex: number, totalWeeks: number): string {
  if (weekIndex === 0) return "This week";
  if (weekIndex === 1) return "Next week";
  if (weekIndex === totalWeeks - 1) return "Later";
  return `In ${weekIndex} weeks`;
}

/** Build multi-week restock forecast buckets ("This week", "Next week", "Later") for Planning. */
export function buildWeeklyForecast(
  items: Item[],
  config: HouseholdConfig,
  referenceDate: Date = new Date(),
  weeks = 3,
  predictionProvider: PredictionProvider = clientPredictionProvider
): ForecastWeek[] {
  const refDay = startOfDay(referenceDate);
  const weekCount = Number.isFinite(weeks) && weeks >= 1 ? Math.floor(weeks) : 3;

  const buckets: ForecastWeek[] = Array.from({ length: weekCount }, (_, idx) => ({
    weekIndex: idx,
    label: getForecastWeekLabel(idx, weekCount),
    startDate: toISODate(addDays(refDay, idx * 7)),
    endDate: toISODate(addDays(refDay, idx * 7 + 6)),
    items: [],
    itemCount: 0,
    estimatedSpend: 0,
    byStore: {},
  }));

  for (const item of items) {
    if (item.isPaused || isCompletedOneTime(item)) continue;

    const prediction = predictionProvider.predictItem(item, config, refDay);
    const bucketIdx =
      prediction.daysRemaining <= 6
        ? 0
        : Math.min(weekCount - 1, Math.floor(prediction.daysRemaining / 7));

    const estimatedSpend = resolveTypicalPrice(item) ?? 0;
    const store = item.preferredStore?.trim() || "Any store";
    const entry: ForecastEntry = {
      item,
      prediction,
      estimatedSpend,
      store,
    };

    const bucket = buckets[bucketIdx];
    bucket.items.push(entry);
    bucket.itemCount += 1;
    bucket.estimatedSpend = roundCurrency(bucket.estimatedSpend + estimatedSpend);
    if (!bucket.byStore[store]) {
      bucket.byStore[store] = [];
    }
    bucket.byStore[store].push(entry);
  }

  for (const bucket of buckets) {
    bucket.items.sort((a, b) => {
      const daysDiff = a.prediction.daysRemaining - b.prediction.daysRemaining;
      if (daysDiff !== 0) return daysDiff;
      return a.item.name.localeCompare(b.item.name);
    });
    for (const storeEntries of Object.values(bucket.byStore)) {
      storeEntries.sort((a, b) => {
        const daysDiff = a.prediction.daysRemaining - b.prediction.daysRemaining;
        if (daysDiff !== 0) return daysDiff;
        return a.item.name.localeCompare(b.item.name);
      });
    }
  }

  return buckets;
}
