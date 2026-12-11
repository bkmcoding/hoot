import { deriveLatestPurchaseUnitPrice } from "../domain/pricing";
import type {
  HootState,
  HouseholdConfig,
  HouseholdMember,
  Item,
  Purchase,
  TripBatch,
} from "../domain/types";

/**
 * Three-way merge for the household state. `base` is the last copy that the
 * server confirmed, `local` is the current device copy, and `remote` is the
 * newer server copy. Fields that only one side changed are merged. Fields that
 * both sides changed differently are reported as conflicts, and the local
 * value is kept until the user chooses a side.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonical(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonical);
  if (isRecord(value)) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) result[key] = canonical(value[key]);
    }
    return result;
  }
  return value;
}

export function deepEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
}

function mergeValue<T>(
  base: T | undefined,
  local: T,
  remote: T,
  conflicts: string[],
  path: string
): T {
  if (deepEqual(local, remote)) return local;
  if (deepEqual(base, local)) return remote;
  if (deepEqual(base, remote)) return local;
  conflicts.push(path);
  return local;
}

function mergeRecord<T extends object>(
  base: T | undefined,
  local: T,
  remote: T,
  skip: string[],
  conflicts: string[],
  path: string
): T {
  const result: Record<string, unknown> = {};
  const keys = new Set<string>([
    ...Object.keys(base ?? {}),
    ...Object.keys(local),
    ...Object.keys(remote),
  ]);

  for (const key of keys) {
    if (skip.includes(key)) continue;
    result[key] = mergeValue(
      (base as Record<string, unknown> | undefined)?.[key],
      (local as Record<string, unknown>)[key],
      (remote as Record<string, unknown>)[key],
      conflicts,
      `${path}.${key}`
    );
  }

  return result as T;
}

function indexById<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

function mergeById<T extends { id: string }>(
  base: T[],
  local: T[],
  remote: T[],
  merge: (base: T | undefined, local: T, remote: T, path: string) => T,
  conflicts: string[],
  path: string
): T[] {
  const baseById = indexById(base);
  const localById = indexById(local);
  const remoteById = indexById(remote);
  const ids = new Set([
    ...baseById.keys(),
    ...localById.keys(),
    ...remoteById.keys(),
  ]);
  const result: T[] = [];

  for (const id of ids) {
    const baseRow = baseById.get(id);
    const localRow = localById.get(id);
    const remoteRow = remoteById.get(id);
    const rowPath = `${path}.${id}`;

    if (!localRow && !remoteRow) continue;

    if (!localRow && remoteRow) {
      // Added on the server, or deleted here.
      if (!baseRow) {
        result.push(remoteRow);
        continue;
      }
      if (deepEqual(baseRow, remoteRow)) continue;
      conflicts.push(`${rowPath}.deleted`);
      result.push(remoteRow);
      continue;
    }

    if (localRow && !remoteRow) {
      // Added here, or deleted on the server.
      if (!baseRow) {
        result.push(localRow);
        continue;
      }
      if (deepEqual(baseRow, localRow)) continue;
      conflicts.push(`${rowPath}.deleted`);
      result.push(localRow);
      continue;
    }

    result.push(merge(baseRow, localRow as T, remoteRow as T, rowPath));
  }

  return result;
}

function mergePurchase(
  base: Purchase | undefined,
  local: Purchase,
  remote: Purchase,
  conflicts: string[],
  path: string
): Purchase {
  return mergeRecord(base, local, remote, [], conflicts, path);
}

function mergeItem(
  base: Item | undefined,
  local: Item,
  remote: Item,
  conflicts: string[],
  path: string
): Item {
  const merged = mergeRecord(
    base,
    local,
    remote,
    ["purchases", "lastPrice", "updatedAt"],
    conflicts,
    path
  );
  merged.purchases = mergeById(
    base?.purchases ?? [],
    local.purchases ?? [],
    remote.purchases ?? [],
    (basePurchase, localPurchase, remotePurchase, purchasePath) =>
      mergePurchase(basePurchase, localPurchase, remotePurchase, conflicts, purchasePath),
    conflicts,
    `${path}.purchases`
  );

  // The last price follows the merged purchase history, so two devices that
  // each log a purchase do not create a false conflict.
  const derivedPrice = deriveLatestPurchaseUnitPrice(merged.purchases);
  if (
    derivedPrice !== undefined &&
    (derivedPrice === local.lastPrice || derivedPrice === remote.lastPrice)
  ) {
    merged.lastPrice = derivedPrice;
  } else {
    merged.lastPrice = mergeValue(
      base?.lastPrice,
      local.lastPrice,
      remote.lastPrice,
      conflicts,
      `${path}.lastPrice`
    );
  }

  // Updated time is metadata for the server copy; it is not a user edit.
  merged.updatedAt = remote.updatedAt ?? local.updatedAt;
  return merged;
}

function mergeMember(
  base: HouseholdMember | undefined,
  local: HouseholdMember,
  remote: HouseholdMember,
  conflicts: string[],
  path: string
): HouseholdMember {
  return mergeRecord(base, local, remote, [], conflicts, path);
}

function mergeHousehold(
  base: HouseholdConfig,
  local: HouseholdConfig,
  remote: HouseholdConfig,
  conflicts: string[]
): HouseholdConfig {
  const merged = mergeRecord(
    base,
    local,
    remote,
    ["members", "adults", "children"],
    conflicts,
    "household"
  );
  merged.members = mergeById(
    base.members ?? [],
    local.members ?? [],
    remote.members ?? [],
    (baseMember, localMember, remoteMember, memberPath) =>
      mergeMember(baseMember, localMember, remoteMember, conflicts, memberPath),
    conflicts,
    "household.members"
  );
  merged.adults = merged.members.filter((member) => member.role !== "child").length;
  merged.children = merged.members.filter((member) => member.role === "child").length;
  return merged;
}

function mergeTripBatch(
  base: TripBatch | undefined,
  local: TripBatch,
  remote: TripBatch,
  conflicts: string[],
  path: string
): TripBatch {
  return mergeRecord(base, local, remote, [], conflicts, path);
}

export interface StateMergeResult {
  state: HootState;
  conflicts: string[];
}

export function mergeStates(
  base: HootState | null,
  local: HootState,
  remote: HootState
): StateMergeResult {
  if (!base) {
    return { state: local, conflicts: ["sync-base"] };
  }

  const conflicts: string[] = [];

  const household = mergeHousehold(base.household, local.household, remote.household, conflicts);

  const items = mergeById(
    base.items,
    local.items,
    remote.items,
    (baseItem, localItem, remoteItem, path) =>
      mergeItem(baseItem, localItem, remoteItem, conflicts, path),
    conflicts,
    "items"
  );

  const tripBatches = mergeById(
    base.tripBatches ?? [],
    local.tripBatches ?? [],
    remote.tripBatches ?? [],
    (baseBatch, localBatch, remoteBatch, path) =>
      mergeTripBatch(baseBatch, localBatch, remoteBatch, conflicts, path),
    conflicts,
    "tripBatches"
  );

  return {
    state: {
      ...remote,
      revision: remote.revision ?? 0,
      lastUpdated: new Date().toISOString(),
      household,
      items,
      tripBatches,
      inCartSession: local.inCartSession,
      version: Math.max(local.version ?? 1, remote.version ?? 1),
    },
    conflicts,
  };
}
