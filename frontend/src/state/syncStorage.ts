import type { HootState } from "../domain/types";

/**
 * The last state that the server confirmed, and a flag that says local changes
 * still have to reach it. Both are scoped to a household so a switch cannot
 * reuse another household's base.
 */

const BASE_PREFIX = "hoot.sync.base.v1";
const PENDING_PREFIX = "hoot.sync.pending.v1";

export interface SyncBase {
  revision: number;
  state: HootState;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function baseKey(householdId: string): string {
  return `${BASE_PREFIX}:${householdId}`;
}

function pendingKey(householdId: string): string {
  return `${PENDING_PREFIX}:${householdId}`;
}

export function loadSyncBase(householdId: string): SyncBase | null {
  const raw = storage()?.getItem(baseKey(householdId));
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<SyncBase>;
    if (!parsed || typeof parsed !== "object" || !parsed.state) return null;
    const state = parsed.state as HootState;
    return {
      revision:
        typeof parsed.revision === "number"
          ? parsed.revision
          : state.revision ?? 0,
      state,
    };
  } catch {
    return null;
  }
}

export function saveSyncBase(householdId: string, state: HootState): void {
  try {
    storage()?.setItem(
      baseKey(householdId),
      JSON.stringify({ revision: state.revision ?? 0, state })
    );
  } catch {
    // Ignore quota and security errors.
  }
}

export function clearSyncBase(householdId: string): void {
  try {
    storage()?.removeItem(baseKey(householdId));
  } catch {
    // Ignore storage errors.
  }
}

export function hasPendingSync(householdId: string): boolean {
  try {
    return storage()?.getItem(pendingKey(householdId)) === "1";
  } catch {
    return false;
  }
}

export function markSyncPending(householdId: string): void {
  try {
    storage()?.setItem(pendingKey(householdId), "1");
  } catch {
    // Ignore storage errors.
  }
}

export function clearSyncPending(householdId: string): void {
  try {
    storage()?.removeItem(pendingKey(householdId));
  } catch {
    // Ignore storage errors.
  }
}
