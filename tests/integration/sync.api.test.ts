import { describe, expect, it } from "vitest";
import type { HootState, HouseholdConfig } from "../../frontend/src/domain/types";
import {
  fetchRemoteState,
  pushRemoteState,
} from "../../frontend/src/state/syncClient";

const apiUrl = process.env.HOOT_API_TEST_URL?.trim();

function household(name: string): HouseholdConfig {
  return {
    name,
    members: [{ id: "member-1", name: "Alex", role: "adult" }],
    activeMemberId: "member-1",
    adults: 1,
    children: 0,
    leadTimeBufferDays: 1,
    restrictedAllergens: [],
    advancedMode: false,
    recencyWeight: 0.7,
    seasonalityEnabled: false,
    confidenceStrictness: "balanced",
    aisleOrder: ["Produce"],
    dietaryPreferences: [],
  };
}

function emptyState(name: string): HootState {
  return {
    version: 1,
    revision: 0,
    household: household(name),
    items: [],
    inCartSession: {
      activeTripBatchId: null,
      entries: {},
      skippedItemIds: [],
      pulledInItemIds: [],
      startedAt: null,
    },
    tripBatches: [],
  };
}

function stateWithItem(name: string, itemName: string): HootState {
  const state = emptyState(name);
  state.items = [
    {
      id: `item-${itemName.toLowerCase()}`,
      name: itemName,
      category: "Pantry",
      unit: "bag",
      standardPackUnits: 1,
      baselineDays: 14,
      scalesWithHousehold: true,
      purchases: [],
    },
  ];
  return state;
}

describe.skipIf(!apiUrl)("live API sync", () => {
  it("round-trips state and rejects a stale write", async () => {
    (window as unknown as { HOOT_API_BASE?: string }).HOOT_API_BASE = apiUrl;
    const householdId = crypto.randomUUID();

    const before = await fetchRemoteState(householdId, household("Test"));
    expect(before.status).toBe("not_found");

    const first = await pushRemoteState(householdId, stateWithItem("First copy", "Oats"));
    expect(first.status).toBe("ok");
    if (first.status !== "ok") return;
    expect(first.state.revision).toBe(1);
    expect(first.state.items.map((item) => item.name)).toEqual(["Oats"]);

    const loaded = await fetchRemoteState(householdId, household("Test"));
    expect(loaded.status).toBe("ok");
    if (loaded.status !== "ok") return;
    expect(loaded.state.household.name).toBe("First copy");
    expect(loaded.state.revision).toBe(1);
    expect(loaded.state.items.map((item) => item.name)).toEqual(["Oats"]);

    const stale = await pushRemoteState(householdId, stateWithItem("Stale copy", "Coffee"));
    expect(stale.status).toBe("conflict");
    if (stale.status !== "conflict") return;
    expect(stale.state.household.name).toBe("First copy");
    expect(stale.state.items.map((item) => item.name)).toEqual(["Oats"]);

    const retry = stateWithItem("Second copy", "Tea");
    retry.revision = 1;
    const second = await pushRemoteState(householdId, retry);
    expect(second.status).toBe("ok");
    if (second.status !== "ok") return;
    expect(second.state.revision).toBe(2);
    expect(second.state.household.name).toBe("Second copy");
  }, 20_000);

  it("keeps two households apart", async () => {
    (window as unknown as { HOOT_API_BASE?: string }).HOOT_API_BASE = apiUrl;
    const firstId = crypto.randomUUID();
    const secondId = crypto.randomUUID();

    const first = await pushRemoteState(firstId, stateWithItem("House A", "Oats"));
    const second = await pushRemoteState(secondId, stateWithItem("House B", "Coffee"));
    expect(first.status).toBe("ok");
    expect(second.status).toBe("ok");

    const loadedFirst = await fetchRemoteState(firstId, household("A"));
    const loadedSecond = await fetchRemoteState(secondId, household("B"));
    expect(loadedFirst.status).toBe("ok");
    expect(loadedSecond.status).toBe("ok");
    if (loadedFirst.status !== "ok" || loadedSecond.status !== "ok") return;

    expect(loadedFirst.state.household.name).toBe("House A");
    expect(loadedFirst.state.items.map((item) => item.name)).toEqual(["Oats"]);
    expect(loadedSecond.state.household.name).toBe("House B");
    expect(loadedSecond.state.items.map((item) => item.name)).toEqual(["Coffee"]);
  }, 20_000);
});
