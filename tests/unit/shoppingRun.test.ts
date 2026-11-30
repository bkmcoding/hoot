import { describe, expect, it } from "vitest";
import { parseDate } from "../../frontend/src/domain/prediction";
import {
  deriveLatestPurchaseUnitPrice,
  resolveTypicalPrice,
} from "../../frontend/src/domain/pricing";
import {
  buildPullInCandidates,
  buildShopRoster,
  buildSkippedShopItems,
  buildWeeklyForecast,
  commitShopRun,
  createEmptyInCartSession,
  pullIntoTrip,
  skipForTrip,
  toggleStagedItem,
  updateStagedEntry,
} from "../../frontend/src/domain/shoppingRun";
import type {
  HouseholdConfig,
  InCartSession,
  Item,
  TripBatch,
} from "../../frontend/src/domain/types";

const baseConfig: HouseholdConfig = {
  members: [
    { id: "m1", name: "Alex", role: "adult" },
    { id: "m2", name: "Sam", role: "adult" },
  ],
  adults: 2,
  children: 0,
  leadTimeBufferDays: 2,
  restrictedAllergens: [],
  advancedMode: false,
  recencyWeight: 0.5,
  seasonalityEnabled: false,
  confidenceStrictness: "balanced",
  aisleOrder: ["Produce", "Dairy & Eggs", "Pantry", "Household"],
};

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item-base",
    name: "Base Item",
    category: "Pantry",
    unit: "unit",
    standardPackUnits: 1,
    baselineDays: 7,
    scalesWithHousehold: false,
    purchases: [],
    ...overrides,
  };
}

describe("shoppingRun staged in-cart engine", () => {
  it("stages and updates items in-cart without mutating items or purchases until commitShopRun", () => {
    const ref = parseDate("2026-11-20");
    const milk = makeItem({
      id: "item-milk",
      name: "Whole Milk",
      category: "Dairy & Eggs",
      aisle: "Dairy & Eggs",
      lastPrice: 4.69,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1, price: 4.69 }],
    });
    const items = [milk];
    const initialSession = createEmptyInCartSession();

    const staged = toggleStagedItem(initialSession, "item-milk", {
      quantity: 1,
      price: 4.69,
    });

    // Input session and items must remain untouched
    expect(initialSession.entries).toEqual({});
    expect(milk.purchases).toHaveLength(1);
    expect(staged.entries["item-milk"]?.checked).toBe(true);
    expect(staged.entries["item-milk"]?.quantity).toBe(1);
    expect(staged.entries["item-milk"]?.unitPrice).toBe(4.69);

    const edited = updateStagedEntry(staged, "item-milk", {
      quantity: 2,
      price: 5.0,
    });
    expect(staged.entries["item-milk"]?.quantity).toBe(1);
    expect(edited.entries["item-milk"]?.quantity).toBe(2);
    expect(edited.entries["item-milk"]?.unitPrice).toBe(5.0);

    const roster = buildShopRoster(items, baseConfig, edited, null, ref);
    expect(roster).toHaveLength(1);
    expect(roster[0].aisle).toBe("Dairy & Eggs");
    expect(roster[0].stagedCount).toBe(1);
    expect(roster[0].items[0].isStaged).toBe(true);
    expect(roster[0].items[0].quantity).toBe(2);
    expect(roster[0].items[0].unitPrice).toBe(5.0);
    expect(roster[0].items[0].lineTotal).toBe(10.0);

    // Toggling again unstages without wiping edited quantity/price
    const unstaged = toggleStagedItem(edited, "item-milk", {
      quantity: 1,
      price: 4.69,
    });
    expect(unstaged.entries["item-milk"]?.checked).toBe(false);

    const restaged = toggleStagedItem(unstaged, "item-milk", {
      quantity: 1,
      price: 4.69,
    });
    expect(restaged.entries["item-milk"]?.checked).toBe(true);
    expect(restaged.entries["item-milk"]?.quantity).toBe(2);
    expect(restaged.entries["item-milk"]?.unitPrice).toBe(5.0);
  });

  it("skips overdue items out of active aisles, exposes them in skipped roster, restores on unskip, and pulls on-track items in", () => {
    const ref = parseDate("2026-11-20");
    const overdueMilk = makeItem({
      id: "item-milk",
      name: "Whole Milk",
      category: "Dairy & Eggs",
      aisle: "Dairy & Eggs",
      baselineDays: 7,
      lastPrice: 4.5,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }],
    });
    const steadyOliveOil = makeItem({
      id: "item-oil",
      name: "Olive Oil",
      category: "Pantry",
      aisle: "Pantry",
      baselineDays: 30,
      lastPrice: 15.0,
      purchases: [{ id: "p1", date: "2026-11-18", quantity: 1 }],
    });
    const items = [overdueMilk, steadyOliveOil];
    const session = createEmptyInCartSession();

    const initialRoster = buildShopRoster(items, baseConfig, session, null, ref);
    expect(initialRoster.flatMap((g) => g.items.map((i) => i.item.id))).toEqual([
      "item-milk",
    ]);

    // Skip overdue milk
    const skippedSession = skipForTrip(session, "item-milk");
    expect(skippedSession.skippedItemIds).toEqual(["item-milk"]);
    // Skipping must not corrupt purchase history or snoozedUntil
    expect(overdueMilk.purchases).toHaveLength(1);
    expect(overdueMilk.snoozedUntil).toBeUndefined();

    const afterSkipRoster = buildShopRoster(
      items,
      baseConfig,
      skippedSession,
      null,
      ref
    );
    expect(afterSkipRoster).toEqual([]);

    // Implicit deferral exposure: skipped overdue item appears in skipped roster cleanly
    const skippedItems = buildSkippedShopItems(
      items,
      baseConfig,
      skippedSession,
      null,
      ref
    );
    expect(skippedItems).toHaveLength(1);
    expect(skippedItems[0].item.id).toBe("item-milk");
    expect(skippedItems[0].isSkipped).toBe(true);
    expect(skippedItems[0].prediction.zone).toBe("overdue");

    // Calling skipForTrip again restores it to active aisles
    const unskippedSession = skipForTrip(skippedSession, "item-milk");
    expect(unskippedSession.skippedItemIds).toEqual([]);
    const restoredRoster = buildShopRoster(
      items,
      baseConfig,
      unskippedSession,
      null,
      ref
    );
    expect(restoredRoster.flatMap((g) => g.items.map((i) => i.item.id))).toEqual([
      "item-milk",
    ]);

    // Pull on-track item into trip
    const pulledCandidatesBefore = buildPullInCandidates(
      items,
      baseConfig,
      unskippedSession,
      null,
      ref
    );
    expect(pulledCandidatesBefore.map((i) => i.item.id)).toEqual(["item-oil"]);

    const pulledSession = pullIntoTrip(unskippedSession, "item-oil");
    const pulledRoster = buildShopRoster(
      items,
      baseConfig,
      pulledSession,
      null,
      ref
    );
    expect(pulledRoster.flatMap((g) => g.items.map((i) => i.item.id))).toEqual([
      "item-milk",
      "item-oil",
    ]);
    const oilEntry = pulledRoster[1].items[0];
    expect(oilEntry.isPulledIn).toBe(true);
    expect(oilEntry.inclusionReason).toBe("pulled_in");

    // Calling pullIntoTrip again removes it
    const unpulledSession = pullIntoTrip(pulledSession, "item-oil");
    expect(unpulledSession.pulledInItemIds).toEqual([]);
  });

  it("commits staged tracked staples and one-off items immutably with totalSpend and zero/missing price safety", () => {
    const ref = parseDate("2026-11-20");
    const milk = makeItem({
      id: "item-milk",
      name: "Whole Milk",
      category: "Dairy & Eggs",
      lastPrice: 4.5,
      snoozedUntil: "2026-11-22",
      preferredStore: "Corner Market",
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1, price: 4.5 }],
    });
    const batteries = makeItem({
      id: "item-batteries",
      name: "9V Batteries",
      category: "Household",
      isOneTime: true,
      lastPrice: 9.99,
      purchases: [],
    });
    const freeBag = makeItem({
      id: "item-bag",
      name: "Reusable Bag",
      category: "Household",
      isOneTime: true,
      purchases: [],
    });
    const skippedBread = makeItem({
      id: "item-bread",
      name: "Sourdough",
      category: "Bakery",
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1, price: 5.0 }],
    });
    const items = [milk, batteries, freeBag, skippedBread];

    let session: InCartSession = {
      ...createEmptyInCartSession(),
      store: "Corner Market",
    };
    session = toggleStagedItem(session, "item-milk", { quantity: 1, price: 4.5 });
    session = updateStagedEntry(session, "item-milk", { quantity: 2, price: 4.75 });
    session = toggleStagedItem(session, "item-batteries", {
      quantity: 1,
      price: 9.99,
    });
    session = toggleStagedItem(session, "item-bag", { quantity: 1, price: 0 });
    // Stage then uncheck skippedBread — must not be committed
    session = toggleStagedItem(session, "item-bread", { quantity: 1, price: 5.0 });
    session = skipForTrip(session, "item-bread");

    const snapshotItems = JSON.stringify(items);
    const snapshotSession = JSON.stringify(session);

    const result = commitShopRun(items, session, ref);

    // Input items and session must never be mutated
    expect(JSON.stringify(items)).toBe(snapshotItems);
    expect(JSON.stringify(session)).toBe(snapshotSession);

    expect(result.committedCount).toBe(3);
    // 2 * 4.75 + 1 * 9.99 + 1 * 0 = 19.49
    expect(result.totalSpend).toBe(19.49);

    const updatedMilk = result.updatedItems.find((i) => i.id === "item-milk")!;
    expect(updatedMilk.purchases).toHaveLength(2);
    expect(updatedMilk.purchases[1]).toMatchObject({
      date: "2026-11-20",
      quantity: 2,
      price: 9.5,
      store: "Corner Market",
    });
    expect(updatedMilk.lastPrice).toBe(4.75);
    expect(updatedMilk.snoozedUntil).toBeNull();

    const updatedBatteries = result.updatedItems.find(
      (i) => i.id === "item-batteries"
    )!;
    expect(updatedBatteries.completed).toBe(true);
    expect(updatedBatteries.purchases).toHaveLength(1);
    expect(updatedBatteries.purchases[0]).toMatchObject({
      date: "2026-11-20",
      quantity: 1,
      price: 9.99,
    });

    const updatedBag = result.updatedItems.find((i) => i.id === "item-bag")!;
    expect(updatedBag.completed).toBe(true);
    expect(updatedBag.purchases).toHaveLength(1);
    expect(Number.isNaN(result.totalSpend)).toBe(false);

    const updatedBread = result.updatedItems.find((i) => i.id === "item-bread")!;
    expect(updatedBread.purchases).toHaveLength(1);
  });

  it("merges activeBatch items from Planning into the Shop roster and orders aisles by aisleOrder with alphabetical fallback", () => {
    const ref = parseDate("2026-11-20");
    const overdueMilk = makeItem({
      id: "item-milk",
      name: "Whole Milk",
      category: "Dairy & Eggs",
      aisle: "Dairy & Eggs",
      baselineDays: 7,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }],
    });
    const steadySnacks = makeItem({
      id: "item-snacks",
      name: "Pretzels",
      category: "Snacks",
      // intentionally omit aisle to verify category fallback + alphabetical fallback
      baselineDays: 30,
      purchases: [{ id: "p1", date: "2026-11-18", quantity: 1 }],
    });
    const steadyBakery = makeItem({
      id: "item-bagel",
      name: "Bagels",
      category: "Bakery",
      aisle: "Bakery",
      baselineDays: 30,
      purchases: [{ id: "p1", date: "2026-11-18", quantity: 1 }],
    });
    const dueApples = makeItem({
      id: "item-apples",
      name: "Apples",
      category: "Produce",
      aisle: "Produce",
      baselineDays: 7,
      purchases: [{ id: "p1", date: "2026-11-13", quantity: 1 }],
    });

    const activeBatch: TripBatch = {
      id: "batch-weekend",
      name: "Weekend Co-op Run",
      targetDate: "2026-11-21",
      itemIds: ["item-snacks", "item-bagel"],
      createdAt: "2026-11-20T10:00:00Z",
    };

    const roster = buildShopRoster(
      [overdueMilk, steadySnacks, steadyBakery, dueApples],
      baseConfig,
      createEmptyInCartSession(),
      activeBatch,
      ref
    );

    // Produce and Dairy & Eggs come from aisleOrder; Bakery and Snacks follow alphabetically
    expect(roster.map((g) => g.aisle)).toEqual([
      "Produce",
      "Dairy & Eggs",
      "Bakery",
      "Snacks",
    ]);

    const snacksRow = roster[3].items[0];
    expect(snacksRow.item.id).toBe("item-snacks");
    expect(snacksRow.isBatchPinned).toBe(true);
    expect(snacksRow.inclusionReason).toBe("batch");

    // Completed batch does not merge steady items
    const completedBatch: TripBatch = {
      ...activeBatch,
      completedAt: "2026-11-21T12:00:00Z",
    };
    const rosterWithoutBatch = buildShopRoster(
      [overdueMilk, steadySnacks, steadyBakery, dueApples],
      baseConfig,
      createEmptyInCartSession(),
      completedBatch,
      ref
    );
    expect(rosterWithoutBatch.map((g) => g.aisle)).toEqual([
      "Produce",
      "Dairy & Eggs",
    ]);
  });

  it("builds clean weekly forecast buckets (This week, Next week, Later) excluding paused and completed one-offs", () => {
    const ref = parseDate("2026-11-20");
    const items: Item[] = [
      makeItem({
        id: "item-milk",
        name: "Whole Milk",
        baselineDays: 7,
        lastPrice: 4.5,
        preferredStore: "Corner Market",
        purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }], // overdue -> This week
      }),
      makeItem({
        id: "item-oats",
        name: "Rolled Oats",
        baselineDays: 14,
        lastPrice: 4.0,
        preferredStore: "Corner Market",
        purchases: [{ id: "p1", date: "2026-11-16", quantity: 1 }], // due Nov 30 (+10d) -> Next week
      }),
      makeItem({
        id: "item-oil",
        name: "Olive Oil",
        baselineDays: 30,
        lastPrice: 16.0,
        preferredStore: "Greenleaf Co-op",
        purchases: [{ id: "p1", date: "2026-11-15", quantity: 1 }], // due Dec 15 (+25d) -> Later
      }),
      makeItem({
        id: "item-matcha",
        name: "Matcha",
        isPaused: true,
        baselineDays: 10,
        lastPrice: 18.0,
        purchases: [],
      }),
      makeItem({
        id: "item-batteries",
        name: "Batteries",
        isOneTime: true,
        completed: true,
        lastPrice: 9.99,
        purchases: [{ id: "p1", date: "2026-11-19", quantity: 1, price: 9.99 }],
      }),
    ];

    const forecast = buildWeeklyForecast(items, baseConfig, ref);
    expect(forecast.map((w) => w.label)).toEqual([
      "This week",
      "Next week",
      "Later",
    ]);
    expect(forecast[0].items.map((e) => e.item.id)).toEqual(["item-milk"]);
    expect(forecast[0].estimatedSpend).toBe(4.5);
    expect(forecast[1].items.map((e) => e.item.id)).toEqual(["item-oats"]);
    expect(forecast[1].estimatedSpend).toBe(4.0);
    expect(forecast[2].items.map((e) => e.item.id)).toEqual(["item-oil"]);
    expect(forecast[2].estimatedSpend).toBe(16.0);
  });

  it("prefers explicit lastPrice and falls back to latest non-outlier purchase price across shoppingRun", () => {
    const ref = parseDate("2026-11-20");
    const explicitItem = makeItem({
      id: "item-explicit",
      lastPrice: 5.25,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1, price: 4.5 }],
    });
    expect(resolveTypicalPrice(explicitItem)).toBe(5.25);

    const clearedItem = makeItem({
      id: "item-cleared",
      lastPrice: undefined,
      baselineDays: 7,
      purchases: [
        { id: "p1", date: "2026-11-05", quantity: 2, price: 9.0 }, // $4.50/unit
        { id: "p2", date: "2026-11-12", quantity: 1, price: 18.0, isOutlier: true },
      ],
    });
    expect(deriveLatestPurchaseUnitPrice(clearedItem.purchases)).toBe(4.5);
    expect(resolveTypicalPrice(clearedItem)).toBe(4.5);

    const roster = buildShopRoster(
      [clearedItem],
      baseConfig,
      createEmptyInCartSession(),
      null,
      ref
    );
    expect(roster[0].items[0].unitPrice).toBe(4.5);

    const forecast = buildWeeklyForecast([clearedItem], baseConfig, ref);
    expect(forecast[0].estimatedSpend).toBe(4.5);
  });
});
