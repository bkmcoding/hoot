import type {
  HootState,
  HouseholdConfig,
  HouseholdMember,
  Item,
  TripBatch,
} from "../domain/types";
import { HOOT_STATE_VERSION } from "../domain/seedData";
import { createEmptyInCartSession } from "../domain/shoppingRun";

export const HOOT_HOUSEHOLD_ID_KEY = "hoot.householdId.v1";
export const HOOT_API_URL_KEY = "hoot.apiUrl.v1";
export const DEFAULT_HOUSEHOLD_ID = "11111111-1111-1111-1111-111111111111";
// The API binds to loopback IPv4 in the runbook. Use the same address here so
// a normal app open reads PostgreSQL without a configured URL.
export const DEFAULT_API_BASE_URL = "http://127.0.0.1:5002";

export function isLocalOnlyMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    (window as unknown as { HOOT_OFFLINE?: boolean }).HOOT_OFFLINE === true
  );
}

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "conflict";

export interface HouseholdSummary {
  id: string;
  name: string;
  memberCount: number;
  itemCount: number;
  updatedAt: string;
}

export function getApiBaseUrl(): string {
  try {
    const win = window as unknown as { HOOT_API_BASE?: string };
    if (typeof window !== "undefined" && win.HOOT_API_BASE) {
      return win.HOOT_API_BASE;
    }
    const stored = window.localStorage?.getItem(HOOT_API_URL_KEY);
    if (stored) return stored;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_API_BASE_URL;
}

export function setApiBaseUrl(url: string): void {
  try {
    const trimmed = url.trim().replace(/\/+$/, "");
    if (trimmed) {
      window.localStorage?.setItem(HOOT_API_URL_KEY, trimmed);
    } else {
      window.localStorage?.removeItem(HOOT_API_URL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getActiveHouseholdId(): string {
  try {
    const stored = window.localStorage?.getItem(HOOT_HOUSEHOLD_ID_KEY);
    if (stored && stored.trim().length > 0) return stored.trim();
  } catch {
    // ignore storage errors
  }
  return DEFAULT_HOUSEHOLD_ID;
}

export function setActiveHouseholdId(householdId: string): void {
  try {
    if (householdId && householdId.trim().length > 0) {
      window.localStorage?.setItem(HOOT_HOUSEHOLD_ID_KEY, householdId.trim());
    }
  } catch {
    // ignore storage errors
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 2500
): Promise<Response | null> {
  if (typeof fetch !== "function") return null;
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function normalizeRemoteState(raw: unknown, fallbackHousehold: HouseholdConfig): HootState | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const rawHousehold = (record.household ?? {}) as Record<string, unknown>;

  const household: HouseholdConfig = {
    name:
      typeof rawHousehold.name === "string" && rawHousehold.name.trim().length > 0
        ? rawHousehold.name.trim()
        : fallbackHousehold.name,
    members: Array.isArray(rawHousehold.members)
      ? (rawHousehold.members as HouseholdMember[])
      : fallbackHousehold.members,
    activeMemberId:
      typeof rawHousehold.activeMemberId === "string"
        ? rawHousehold.activeMemberId
        : null,
    adults:
      typeof rawHousehold.adults === "number"
        ? rawHousehold.adults
        : fallbackHousehold.adults,
    children:
      typeof rawHousehold.children === "number"
        ? rawHousehold.children
        : fallbackHousehold.children,
    leadTimeBufferDays:
      typeof rawHousehold.leadTimeBufferDays === "number"
        ? rawHousehold.leadTimeBufferDays
        : fallbackHousehold.leadTimeBufferDays,
    restrictedAllergens: Array.isArray(rawHousehold.restrictedAllergens)
      ? (rawHousehold.restrictedAllergens as string[])
      : fallbackHousehold.restrictedAllergens,
    advancedMode:
      typeof rawHousehold.advancedMode === "boolean"
        ? rawHousehold.advancedMode
        : fallbackHousehold.advancedMode,
    recencyWeight:
      typeof rawHousehold.recencyWeight === "number"
        ? rawHousehold.recencyWeight
        : fallbackHousehold.recencyWeight,
    seasonalityEnabled:
      typeof rawHousehold.seasonalityEnabled === "boolean"
        ? rawHousehold.seasonalityEnabled
        : fallbackHousehold.seasonalityEnabled,
    confidenceStrictness:
      rawHousehold.confidenceStrictness === "relaxed" ||
      rawHousehold.confidenceStrictness === "strict" ||
      rawHousehold.confidenceStrictness === "balanced"
        ? rawHousehold.confidenceStrictness
        : fallbackHousehold.confidenceStrictness,
    aisleOrder: Array.isArray(rawHousehold.aisleOrder)
      ? (rawHousehold.aisleOrder as string[])
      : fallbackHousehold.aisleOrder,
    dietaryPreferences: Array.isArray(rawHousehold.dietaryPreferences)
      ? (rawHousehold.dietaryPreferences as string[])
      : fallbackHousehold.dietaryPreferences,
  };

  return {
    version:
      typeof record.version === "number" ? record.version : HOOT_STATE_VERSION,
    revision:
      typeof record.revision === "number" ? record.revision : 0,
    lastUpdated:
      typeof record.lastUpdated === "string"
        ? record.lastUpdated
        : new Date().toISOString(),
    household,
    items: Array.isArray(record.items) ? (record.items as Item[]) : [],
    tripBatches: Array.isArray(record.tripBatches)
      ? (record.tripBatches as TripBatch[])
      : [],
    inCartSession: createEmptyInCartSession(),
  };
}

export async function fetchRemoteState(
  householdId: string,
  fallbackHousehold: HouseholdConfig
): Promise<
  | { status: "ok"; state: HootState }
  | { status: "not_found" }
  | { status: "offline" }
> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/state`, {
    method: "GET",
    headers: {
      "X-Household-Id": householdId,
    },
  });

  if (!res) return { status: "offline" };
  if (res.status === 404) return { status: "not_found" };
  if (!res.ok) return { status: "offline" };

  try {
    const json = await res.json();
    const state = normalizeRemoteState(json, fallbackHousehold);
    if (!state) return { status: "offline" };
    return { status: "ok", state };
  } catch {
    return { status: "offline" };
  }
}

export type PushRemoteStateResult =
  | { status: "ok"; state: HootState }
  | { status: "conflict"; state: HootState }
  | { status: "offline" };

export async function pushRemoteState(
  householdId: string,
  state: HootState,
  householdName?: string
): Promise<PushRemoteStateResult> {
  const payload = {
    version: state.version ?? HOOT_STATE_VERSION,
    revision: state.revision ?? 0,
    lastUpdated: state.lastUpdated ?? new Date().toISOString(),
    household: {
      name: state.household.name ?? householdName ?? "My Household",
      ...state.household,
    },
    items: state.items.map((item) => ({
      ...item,
      isOneTime: Boolean(item.isOneTime),
      completed: Boolean(item.completed),
      isPaused: Boolean(item.isPaused),
      purchases: (item.purchases ?? []).map((p) => ({
        ...p,
        isOutlier: Boolean(p.isOutlier),
      })),
    })),
    tripBatches: state.tripBatches ?? [],
  };

  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/state`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Household-Id": householdId,
      },
      body: JSON.stringify(payload),
    },
    4000
  );

  if (!res) return { status: "offline" };

  if (res.status === 409) {
    try {
      const json = await res.json();
      const serverState = normalizeRemoteState(json, state.household);
      if (serverState) return { status: "conflict", state: serverState };
    } catch {
      // A conflict without a state cannot be merged.
    }
    return { status: "offline" };
  }

  if (!res.ok) return { status: "offline" };

  try {
    const json = await res.json();
    const serverState = normalizeRemoteState(json, state.household);
    if (serverState) return { status: "ok", state: serverState };
  } catch {
    // Fall back to the pushed copy with the next revision.
  }

  return { status: "ok", state: { ...state, revision: (state.revision ?? 0) + 1 } };
}

export async function listRemoteHouseholds(): Promise<HouseholdSummary[] | null> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/households`, {
    method: "GET",
  });
  if (!res || !res.ok) return null;
  try {
    const data = await res.json();
    return Array.isArray(data) ? (data as HouseholdSummary[]) : null;
  } catch {
    return null;
  }
}

export async function createRemoteHousehold(
  name: string,
  members?: HouseholdMember[]
): Promise<HouseholdSummary | null> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/api/households`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, members }),
  });
  if (!res || !res.ok) return null;
  try {
    return (await res.json()) as HouseholdSummary;
  } catch {
    return null;
  }
}
