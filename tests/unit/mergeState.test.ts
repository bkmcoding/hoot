import { describe, expect, it } from "vitest";
import { mergeStates } from "../../frontend/src/state/mergeState";
import type { HootState, HouseholdConfig, Item } from "../../frontend/src/domain/types";

function item(id: string, name: string, purchases: Item["purchases"] = []): Item {
  return {
    id,
    name,
    category: "Pantry",
    unit: "unit",
    standardPackUnits: 1,
    baselineDays: 7,
    scalesWithHousehold: true,
    purchases,
  };
}

function household(overrides: Partial<HouseholdConfig> = {}): HouseholdConfig {
  return {
    name: "Test House",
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
    ...overrides,
  };
}

function state(items: Item[], overrides: Partial<HootState> = {}): HootState {
  return {
    version: 1,
    revision: 3,
    items,
    household: household(),
    inCartSession: {
      activeTripBatchId: null,
      entries: {},
      skippedItemIds: [],
      pulledInItemIds: [],
      startedAt: null,
    },
    tripBatches: [],
    ...overrides,
  };
}

describe("mergeStates", () => {
  it("merges changes to different items", () => {
    const base = state([item("a", "Oats"), item("b", "Coffee")]);
    const local = state([item("a", "Steel cut oats"), item("b", "Coffee")]);
    const remote = state([item("a", "Oats"), item("b", "Espresso")]);

    const result = mergeStates(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.items.find((entry) => entry.id === "a")?.name).toBe(
      "Steel cut oats"
    );
    expect(result.state.items.find((entry) => entry.id === "b")?.name).toBe("Espresso");
  });

  it("reports a conflict when both sides change the same field", () => {
    const base = state([item("a", "Oats")]);
    const local = state([item("a", "Steel cut oats")]);
    const remote = state([item("a", "Rolled oats")]);

    const result = mergeStates(base, local, remote);

    expect(result.conflicts).toContain("items.a.name");
    expect(result.state.items[0].name).toBe("Steel cut oats");
  });

  it("keeps items added on either side", () => {
    const base = state([item("a", "Oats")]);
    const local = state([item("a", "Oats"), item("b", "Coffee")]);
    const remote = state([item("a", "Oats"), item("c", "Tea")]);

    const result = mergeStates(base, local, remote);
    const ids = result.state.items.map((entry) => entry.id).sort();

    expect(result.conflicts).toEqual([]);
    expect(ids).toEqual(["a", "b", "c"]);
  });

  it("drops an item deleted locally when the server did not change it", () => {
    const base = state([item("a", "Oats"), item("b", "Coffee")]);
    const local = state([item("a", "Oats")]);
    const remote = state([item("a", "Oats"), item("b", "Coffee")]);

    const result = mergeStates(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.items.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("reports a conflict when one side deletes and the other edits", () => {
    const base = state([item("a", "Oats"), item("b", "Coffee")]);
    const local = state([item("a", "Oats")]);
    const remote = state([item("a", "Oats"), item("b", "Espresso")]);

    const result = mergeStates(base, local, remote);

    expect(result.conflicts).toContain("items.b.deleted");
    expect(result.state.items.find((entry) => entry.id === "b")?.name).toBe("Espresso");
  });

  it("keeps purchases added on both sides without a price conflict", () => {
    const base = state([item("a", "Oats")]);
    const local = state([
      item("a", "Oats", [{ id: "p1", date: "2026-12-01", quantity: 1, price: 4 }]),
    ]);
    local.items[0].lastPrice = 4;
    local.items[0].updatedAt = "2026-12-01";
    const remote = state([
      item("a", "Oats", [{ id: "p2", date: "2026-12-05", quantity: 1, price: 6 }]),
    ]);
    remote.items[0].lastPrice = 6;
    remote.items[0].updatedAt = "2026-12-05";

    const result = mergeStates(base, local, remote);
    const mergedItem = result.state.items[0];

    expect(result.conflicts).toEqual([]);
    expect(mergedItem.purchases.map((purchase) => purchase.id).sort()).toEqual(["p1", "p2"]);
    expect(mergedItem.lastPrice).toBe(6);
  });

  it("merges household settings changed on different fields", () => {
    const base = state([]);
    const local = state([], { household: household({ leadTimeBufferDays: 3 }) });
    const remote = state([], {
      household: household({ recencyWeight: 0.9, name: "Lake House" }),
    });

    const result = mergeStates(base, local, remote);

    expect(result.conflicts).toEqual([]);
    expect(result.state.household.leadTimeBufferDays).toBe(3);
    expect(result.state.household.recencyWeight).toBe(0.9);
    expect(result.state.household.name).toBe("Lake House");
  });

  it("takes the revision from the server copy", () => {
    const result = mergeStates(state([]), state([], { revision: 4 }), state([], { revision: 9 }));
    expect(result.state.revision).toBe(9);
  });

  it("does not merge without a base", () => {
    const result = mergeStates(null, state([]), state([]));
    expect(result.conflicts).toEqual(["sync-base"]);
  });
});
