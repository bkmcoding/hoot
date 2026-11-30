import { describe, expect, it } from "vitest";
import {
  addDays,
  clientPredictionProvider,
  depletionFor,
  horizonPositionFor,
  parseDate,
  startOfDay,
  toISODate,
} from "../../frontend/src/domain/prediction";
import type { HouseholdConfig, Item } from "../../frontend/src/domain/types";

const baseConfig: HouseholdConfig = {
  members: [{ id: "m1", name: "Alex", role: "adult" }],
  adults: 1,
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
    id: "item-milk",
    name: "Whole Milk",
    category: "Dairy & Eggs",
    unit: "gallon",
    standardPackUnits: 1,
    baselineDays: 12,
    scalesWithHousehold: true,
    purchases: [],
    ...overrides,
  };
}

describe("Date helpers", () => {
  it("normalizes and formats calendar dates without timezone drift", () => {
    const parsed = parseDate("2026-03-07");
    const sod = startOfDay(new Date(2026, 2, 7, 18, 45, 30));
    expect(toISODate(parsed)).toBe("2026-03-07");
    expect(toISODate(sod)).toBe("2026-03-07");
    // Crosses US spring-forward DST boundary cleanly
    expect(toISODate(addDays(parsed, 3))).toBe("2026-03-10");
  });
});

describe("clientPredictionProvider", () => {
  it("scales cold-start (< 3 purchases) baseline by adults + 0.5 * children and guards 0 household size to 1", () => {
    const ref = parseDate("2026-11-20");
    const item = makeItem({
      baselineDays: 12,
      scalesWithHousehold: true,
      purchases: [{ id: "p1", date: "2026-11-18", quantity: 1 }],
    });

    const singleAdult = clientPredictionProvider.predictItem(
      item,
      { ...baseConfig, adults: 1, children: 0 },
      ref
    );
    expect(singleAdult.modelBasis).toBe("cold_start");
    expect(singleAdult.householdMultiplier).toBe(1);
    expect(singleAdult.cycleDays).toBe(12);
    expect(singleAdult.predictedDate).toBe("2026-11-30");
    expect(singleAdult.confidence).toBe("low");

    const largerHousehold = clientPredictionProvider.predictItem(
      item,
      { ...baseConfig, adults: 2, children: 2 },
      ref
    );
    expect(largerHousehold.householdMultiplier).toBe(3);
    expect(largerHousehold.cycleDays).toBe(4);
    expect(largerHousehold.predictedDate).toBe("2026-11-22");
    expect(largerHousehold.daysRemaining).toBe(2);
    expect(largerHousehold.zone).toBe("dueSoon");

    const zeroHousehold = clientPredictionProvider.predictItem(
      item,
      { ...baseConfig, adults: 0, children: 0 },
      ref
    );
    expect(zeroHousehold.householdMultiplier).toBe(1);
    expect(zeroHousehold.cycleDays).toBe(12);
    expect(Number.isNaN(zeroHousehold.daysRemaining)).toBe(false);
    expect(zeroHousehold.predictedDate).toBe("2026-11-30");
  });

  it("ignores adults and children changes when scalesWithHousehold is false", () => {
    const ref = parseDate("2026-11-20");
    const petFood = makeItem({
      id: "item-cat-food",
      name: "Cat Kibble",
      category: "Pets",
      baselineDays: 20,
      scalesWithHousehold: false,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }],
    });

    const oneAdult = clientPredictionProvider.predictItem(
      petFood,
      { ...baseConfig, adults: 1, children: 0 },
      ref
    );
    const largeFamily = clientPredictionProvider.predictItem(
      petFood,
      { ...baseConfig, adults: 4, children: 4 },
      ref
    );

    expect(oneAdult.householdMultiplier).toBe(1);
    expect(largeFamily.householdMultiplier).toBe(1);
    expect(largeFamily.cycleDays).toBe(oneAdult.cycleDays);
    expect(largeFamily.predictedDate).toBe(oneAdult.predictedDate);
    expect(largeFamily.daysRemaining).toBe(oneAdult.daysRemaining);
  });

  it("normalizes learned intervals (>= 3 purchases) by quantity / standardPackUnits, applies recencyWeight, and excludes outliers", () => {
    const ref = parseDate("2026-11-20");
    const item = makeItem({
      id: "item-eggs",
      name: "Eggs",
      standardPackUnits: 12,
      baselineDays: 14,
      purchases: [
        // 24 eggs bought -> lasted 16 days => 8 days per standard 12-egg pack
        { id: "p1", date: "2026-10-01", quantity: 24 },
        // Outlier vacation spike should be excluded completely
        { id: "p-outlier", date: "2026-10-10", quantity: 12, isOutlier: true },
        // 12 eggs bought -> lasted 8 days => 8 days per standard pack
        { id: "p2", date: "2026-10-17", quantity: 12 },
        // 12 eggs bought -> lasted 16 days => 16 days per standard pack
        { id: "p3", date: "2026-10-25", quantity: 12 },
        // Latest: 12 eggs bought on Nov 10
        { id: "p4", date: "2026-11-10", quantity: 12 },
      ],
    });

    const uniform = clientPredictionProvider.predictItem(
      item,
      { ...baseConfig, recencyWeight: 0 },
      ref
    );
    const recencyHeavy = clientPredictionProvider.predictItem(
      item,
      { ...baseConfig, recencyWeight: 1 },
      ref
    );

    expect(uniform.modelBasis).toBe("learned");
    expect(uniform.excludedOutlierCount).toBe(1);
    expect(uniform.validPurchaseCount).toBe(4);
    expect(uniform.intervals).toHaveLength(3);
    // Uniform mean of [8, 8, 16] = 10.67 -> ~11 days
    expect(uniform.cycleDays).toBeCloseTo(10.67, 1);
    // Recency-heavy pulls strongly toward latest 16-day interval
    expect(recencyHeavy.cycleDays).toBeGreaterThan(uniform.cycleDays);
    expect(recencyHeavy.predictedDate > uniform.predictedDate).toBe(true);
    expect(uniform.windowStart <= uniform.predictedDate).toBe(true);
    expect(uniform.predictedDate <= uniform.windowEnd).toBe(true);
  });

  it("handles snoozedUntil deferral without mutating purchase history and records soft deferral signal", () => {
    const ref = parseDate("2026-11-20");
    const originalPurchases = [
      { id: "p1", date: "2026-10-01", quantity: 1 },
      { id: "p2", date: "2026-10-11", quantity: 1 },
      { id: "p3", date: "2026-10-21", quantity: 1 },
      { id: "p4", date: "2026-11-01", quantity: 1 },
    ];
    const item = makeItem({
      baselineDays: 10,
      snoozedUntil: "2026-11-26",
      purchases: originalPurchases.map((p) => ({ ...p })),
    });

    const result = clientPredictionProvider.predictItem(item, baseConfig, ref);

    expect(item.purchases).toEqual(originalPurchases);
    expect(result.isDeferred).toBe(true);
    expect(result.deferralDays).toBeGreaterThan(0);
    expect(result.predictedDate).toBe("2026-11-26");
    expect(result.daysRemaining).toBe(6);
    expect(result.basePredictedDate < result.predictedDate).toBe(true);
    expect(result.zone).toBe("steady");

    const shortSnooze = clientPredictionProvider.predictItem(
      { ...item, snoozedUntil: "2026-11-24" },
      baseConfig,
      ref
    );
    expect(shortSnooze.daysRemaining).toBe(4);
    expect(shortSnooze.zone).toBe("watch");
  });

  it("supports seasonalityEnabled weighting and confidenceStrictness bands", () => {
    const ref = parseDate("2026-07-15");
    const seasonalItem = makeItem({
      id: "item-iced-tea",
      name: "Iced Tea",
      baselineDays: 10,
      purchases: [
        // Winter: 20 days apart
        { id: "w1", date: "2026-01-01", quantity: 1 },
        { id: "w2", date: "2026-01-21", quantity: 1 },
        // Summer (near ref Jul 15): 6 days apart
        { id: "s1", date: "2026-07-03", quantity: 1 },
        { id: "s2", date: "2026-07-09", quantity: 1 },
      ],
    });

    const withoutSeasonality = clientPredictionProvider.predictItem(
      seasonalItem,
      { ...baseConfig, recencyWeight: 0, seasonalityEnabled: false },
      ref
    );
    const withSeasonality = clientPredictionProvider.predictItem(
      seasonalItem,
      { ...baseConfig, recencyWeight: 0, seasonalityEnabled: true },
      ref
    );
    expect(withSeasonality.cycleDays).toBeLessThan(withoutSeasonality.cycleDays);

    const steadyItem = makeItem({
      purchases: [
        { id: "p1", date: "2026-06-01", quantity: 1 },
        { id: "p2", date: "2026-06-11", quantity: 1 },
        { id: "p3", date: "2026-06-21", quantity: 1 },
      ],
    });
    const strict = clientPredictionProvider.predictItem(
      steadyItem,
      { ...baseConfig, confidenceStrictness: "strict" },
      parseDate("2026-06-25")
    );
    const relaxed = clientPredictionProvider.predictItem(
      steadyItem,
      { ...baseConfig, confidenceStrictness: "relaxed" },
      parseDate("2026-06-25")
    );
    expect(strict.confidence).toBe("medium");
    expect(relaxed.confidence).toBe("high");
  });

  it("handles paused, zero history, all-outlier, standardPackUnits <= 0, customCycleDays, and one-time edge cases without NaN", () => {
    const ref = parseDate("2026-11-20");

    const paused = clientPredictionProvider.predictItem(
      makeItem({ isPaused: true }),
      baseConfig,
      ref
    );
    expect(paused.zone).toBe("paused");
    expect(paused.status).toBe("paused");
    expect(paused.modelBasis).toBe("paused");
    expect(Number.isNaN(paused.daysRemaining)).toBe(false);

    const zeroHistory = clientPredictionProvider.predictItem(
      makeItem({ purchases: [], baselineDays: 14 }),
      baseConfig,
      ref
    );
    expect(zeroHistory.modelBasis).toBe("cold_start");
    expect(zeroHistory.confidence).toBe("low");
    expect(zeroHistory.intervals).toEqual([]);
    expect(Number.isNaN(zeroHistory.daysRemaining)).toBe(false);
    expect(zeroHistory.daysRemaining).toBe(14);

    const allOutliers = clientPredictionProvider.predictItem(
      makeItem({
        standardPackUnits: 0,
        baselineDays: 10,
        purchases: [
          { id: "o1", date: "2026-11-01", quantity: 1, isOutlier: true },
          { id: "o2", date: "2026-11-05", quantity: 1, isOutlier: true },
          { id: "o3", date: "2026-11-10", quantity: 1, isOutlier: true },
        ],
      }),
      baseConfig,
      ref
    );
    expect(allOutliers.excludedOutlierCount).toBe(3);
    expect(allOutliers.validPurchaseCount).toBe(0);
    expect(allOutliers.modelBasis).toBe("cold_start");
    expect(Number.isNaN(allOutliers.daysRemaining)).toBe(false);

    const customLocked = clientPredictionProvider.predictItem(
      makeItem({
        customCycleDays: 21,
        purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }],
      }),
      baseConfig,
      ref
    );
    expect(customLocked.modelBasis).toBe("custom_cycle");
    expect(customLocked.cycleDays).toBe(21);
    expect(customLocked.predictedDate).toBe("2026-12-01");

    const oneTimePending = clientPredictionProvider.predictItem(
      makeItem({ isOneTime: true, purchases: [] }),
      baseConfig,
      ref
    );
    expect(oneTimePending.modelBasis).toBe("one_time");
    expect(oneTimePending.zone).toBe("dueSoon");
    expect(oneTimePending.daysRemaining).toBe(0);
  });
});

describe("depletionFor and horizonPositionFor", () => {
  it("computes depletion percentages and urgency fill across overdue, due-today, and mid-cycle states", () => {
    const item = makeItem({
      baselineDays: 10,
      purchases: [{ id: "p1", date: "2026-11-10", quantity: 1 }],
    });

    const midRef = parseDate("2026-11-15");
    const midPred = clientPredictionProvider.predictItem(item, baseConfig, midRef);
    const midDep = depletionFor(item, midPred, midRef);
    expect(midDep).not.toBeNull();
    expect(midDep?.percentRemaining).toBe(50);
    expect(midDep?.urgencyPercent).toBe(50);
    expect(midDep?.phrase).toBe("5d left");

    const dueRef = parseDate("2026-11-20");
    const duePred = clientPredictionProvider.predictItem(item, baseConfig, dueRef);
    const dueDep = depletionFor(item, duePred, dueRef);
    expect(dueDep?.percentRemaining).toBe(0);
    expect(dueDep?.urgencyPercent).toBe(100);
    expect(dueDep?.phrase).toBe("Due today");

    const lateRef = parseDate("2026-11-23");
    const latePred = clientPredictionProvider.predictItem(item, baseConfig, lateRef);
    const lateDep = depletionFor(item, latePred, lateRef);
    expect(lateDep?.percentRemaining).toBe(0);
    expect(lateDep?.urgencyPercent).toBe(100);
    expect(lateDep?.phrase).toBe("3d overdue");
  });

  it("returns null depletion for paused and one-time items", () => {
    const ref = parseDate("2026-11-20");
    const paused = makeItem({ isPaused: true });
    const oneTime = makeItem({ isOneTime: true });
    expect(
      depletionFor(paused, clientPredictionProvider.predictItem(paused, baseConfig, ref), ref)
    ).toBeNull();
    expect(
      depletionFor(oneTime, clientPredictionProvider.predictItem(oneTime, baseConfig, ref), ref)
    ).toBeNull();
  });

  it("maps daysRemaining cleanly across the 4 horizon segments", () => {
    const overdue = horizonPositionFor(-4, 2);
    const dueToday = horizonPositionFor(0, 2);
    const watch = horizonPositionFor(5, 2);
    const steady = horizonPositionFor(18, 2);

    expect(overdue.positionPercent).toBeLessThan(overdue.todayPercent);
    expect(dueToday.positionPercent).toBe(dueToday.todayPercent);
    expect(watch.positionPercent).toBeGreaterThan(52);
    expect(watch.positionPercent).toBeLessThanOrEqual(72);
    expect(steady.positionPercent).toBeGreaterThan(72);
    expect(steady.positionPercent).toBeLessThanOrEqual(96);
  });
});
