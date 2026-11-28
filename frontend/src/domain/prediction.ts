import type {
  ConfidenceLevel,
  ConfidenceStrictness,
  DepletionInfo,
  HorizonPosition,
  HouseholdConfig,
  Item,
  ModelBasis,
  PredictionInterval,
  PredictionProvider,
  PredictionResult,
  Purchase,
  UrgencyZone,
} from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Normalize a Date to local midnight without mutating the input. */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Add whole calendar days in local time without DST drift. */
export function addDays(date: Date, days: number): Date {
  const result = startOfDay(date);
  result.setDate(result.getDate() + Math.round(days));
  return result;
}

/** Format a Date as a local calendar YYYY-MM-DD ISO string. */
export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Parse a YYYY-MM-DD string, ISO timestamp, or Date into local midnight. */
export function parseDate(input: string | Date): Date {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new Error("Invalid Date passed to parseDate");
    }
    return startOfDay(input);
  }

  const trimmed = input.trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const local = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      local.getFullYear() !== year ||
      local.getMonth() !== month - 1 ||
      local.getDate() !== day
    ) {
      throw new Error(`Invalid calendar date: ${input}`);
    }
    return local;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date string: ${input}`);
  }
  return startOfDay(parsed);
}

function tryParseDate(input: string | null | undefined): Date | null {
  if (!input) return null;
  try {
    return parseDate(input);
  } catch {
    return null;
  }
}

function diffDays(from: Date, to: Date): number {
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getFullYear(), 0, 1);
  const current = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((current - start) / MS_PER_DAY) + 1;
}

function computeSeasonalWeight(intervalDate: Date, refDate: Date): number {
  const delta = Math.abs(dayOfYear(intervalDate) - dayOfYear(refDate));
  const circularDelta = Math.min(delta, 365 - delta);
  const alignment = Math.cos((2 * Math.PI * circularDelta) / 365);
  return 1 + 0.5 * Math.max(0, alignment);
}

function computeHouseholdMultiplier(item: Item, config: HouseholdConfig): number {
  if (!item.scalesWithHousehold) return 1;
  const adults = Number.isFinite(config.adults) ? Math.max(0, config.adults) : 0;
  const children = Number.isFinite(config.children) ? Math.max(0, config.children) : 0;
  const weighted = adults + 0.5 * children;
  return weighted > 0 ? weighted : 1;
}

function strictnessScale(strictness: ConfidenceStrictness): number {
  switch (strictness) {
    case "relaxed":
      return 0.75;
    case "strict":
      return 1.35;
    case "balanced":
    default:
      return 1;
  }
}

function assessLearnedConfidence(
  cv: number,
  intervalCount: number,
  strictness: ConfidenceStrictness
): ConfidenceLevel {
  if (strictness === "strict") {
    if (cv <= 0.12 && intervalCount >= 4) return "high";
    if (cv <= 0.25 && intervalCount >= 2) return "medium";
    return "low";
  }
  if (strictness === "relaxed") {
    if (cv <= 0.25 && intervalCount >= 2) return "high";
    if (cv <= 0.45 && intervalCount >= 2) return "medium";
    return "low";
  }
  if (cv <= 0.18 && intervalCount >= 3) return "high";
  if (cv <= 0.35 && intervalCount >= 2) return "medium";
  return "low";
}

function classifyZone(
  daysRemaining: number,
  cycleDays: number,
  leadTimeBufferDays: number
): UrgencyZone {
  const buffer = Number.isFinite(leadTimeBufferDays)
    ? Math.max(0, leadTimeBufferDays)
    : 0;
  if (daysRemaining < 0) return "overdue";
  if (daysRemaining <= buffer) return "dueSoon";
  const watchHorizon = buffer + Math.max(3, Math.min(7, Math.round(cycleDays * 0.25)));
  if (daysRemaining <= watchHorizon) return "watch";
  return "steady";
}

function getSortedValidPurchases(purchases: Purchase[]): {
  valid: Array<{ purchase: Purchase; dateObj: Date }>;
  excludedOutlierCount: number;
} {
  let excludedOutlierCount = 0;
  const valid: Array<{ purchase: Purchase; dateObj: Date }> = [];

  for (const purchase of purchases) {
    if (purchase.isOutlier) {
      excludedOutlierCount += 1;
      continue;
    }
    const parsed = tryParseDate(purchase.date);
    if (!parsed) continue;
    valid.push({ purchase, dateObj: parsed });
  }

  valid.sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());
  return { valid, excludedOutlierCount };
}

function applySnoozeDeferral(
  baseDate: Date,
  baseWindowStart: Date,
  baseWindowEnd: Date,
  snoozedUntil: string | null | undefined
): {
  effectiveDate: Date;
  windowStart: Date;
  windowEnd: Date;
  isDeferred: boolean;
  deferralDays: number;
} {
  const snoozeDate = tryParseDate(snoozedUntil);
  if (snoozeDate) {
    const deferralDays = diffDays(baseDate, snoozeDate);
    if (deferralDays > 0) {
      return {
        effectiveDate: snoozeDate,
        windowStart: addDays(baseWindowStart, deferralDays),
        windowEnd: addDays(baseWindowEnd, deferralDays),
        isDeferred: true,
        deferralDays,
      };
    }
  }
  return {
    effectiveDate: baseDate,
    windowStart: baseWindowStart,
    windowEnd: baseWindowEnd,
    isDeferred: false,
    deferralDays: 0,
  };
}

/**
 * Client-side statistical restock prediction model fulfilling PredictionProvider.
 * Designed so a backend Survival Analysis or LightGBM service can replace it cleanly.
 */
export const clientPredictionProvider: PredictionProvider = {
  id: "client-statistical-v1",
  name: "Client Statistical Rhythm Model",

  predictItem(
    item: Item,
    config: HouseholdConfig,
    referenceDate: Date = new Date()
  ): PredictionResult {
    const refDay = startOfDay(referenceDate);
    const refIso = toISODate(refDay);
    const safePackUnits =
      Number.isFinite(item.standardPackUnits) && item.standardPackUnits > 0
        ? item.standardPackUnits
        : 1;
    const safeBaseline =
      Number.isFinite(item.baselineDays) && item.baselineDays > 0
        ? item.baselineDays
        : 7;
    const householdMultiplier = computeHouseholdMultiplier(item, config);
    const { valid, excludedOutlierCount } = getSortedValidPurchases(
      item.purchases ?? []
    );

    if (item.isPaused) {
      const cycleDays =
        item.customCycleDays && item.customCycleDays > 0
          ? item.customCycleDays
          : Math.max(1, Math.round((safeBaseline / householdMultiplier) * 100) / 100);
      return {
        itemId: item.id,
        predictedDate: refIso,
        basePredictedDate: refIso,
        windowStart: refIso,
        windowEnd: refIso,
        daysRemaining: 0,
        cycleDays,
        confidence: "low",
        zone: "paused",
        status: "paused",
        modelBasis: "paused",
        intervals: [],
        validPurchaseCount: valid.length,
        excludedOutlierCount,
        householdMultiplier,
        isDeferred: false,
        deferralDays: 0,
      };
    }

    if (item.isOneTime) {
      if (valid.length > 0) {
        const lastIso = toISODate(valid[valid.length - 1].dateObj);
        return {
          itemId: item.id,
          predictedDate: lastIso,
          basePredictedDate: lastIso,
          windowStart: lastIso,
          windowEnd: lastIso,
          daysRemaining: 0,
          cycleDays: 0,
          confidence: "high",
          zone: "steady",
          status: "steady",
          modelBasis: "one_time",
          intervals: [],
          validPurchaseCount: valid.length,
          excludedOutlierCount,
          householdMultiplier,
          isDeferred: false,
          deferralDays: 0,
        };
      }

      const deferred = applySnoozeDeferral(refDay, refDay, refDay, item.snoozedUntil);
      const daysRemaining = diffDays(refDay, deferred.effectiveDate);
      const zone = deferred.isDeferred
        ? classifyZone(daysRemaining, 7, config.leadTimeBufferDays)
        : "dueSoon";
      return {
        itemId: item.id,
        predictedDate: toISODate(deferred.effectiveDate),
        basePredictedDate: refIso,
        windowStart: toISODate(deferred.windowStart),
        windowEnd: toISODate(deferred.windowEnd),
        daysRemaining,
        cycleDays: 0,
        confidence: "high",
        zone,
        status: zone,
        modelBasis: "one_time",
        intervals: [],
        validPurchaseCount: 0,
        excludedOutlierCount,
        householdMultiplier,
        isDeferred: deferred.isDeferred,
        deferralDays: deferred.deferralDays,
      };
    }

    let cycleDays: number;
    let modelBasis: ModelBasis;
    let confidence: ConfidenceLevel;
    let baseDate: Date;
    let halfWindowDays: number;
    const intervals: PredictionInterval[] = [];

    const hasCustomCycle =
      item.customCycleDays != null &&
      Number.isFinite(item.customCycleDays) &&
      item.customCycleDays > 0;

    if (hasCustomCycle) {
      cycleDays = item.customCycleDays as number;
      modelBasis = "custom_cycle";
      confidence = "high";
      if (valid.length > 0) {
        const last = valid[valid.length - 1];
        const qty = last.purchase.quantity > 0 ? last.purchase.quantity : safePackUnits;
        const packRatio = qty / safePackUnits;
        baseDate = addDays(
          last.dateObj,
          Math.max(1, Math.round(cycleDays * packRatio))
        );
      } else {
        baseDate = addDays(refDay, Math.max(1, Math.round(cycleDays)));
      }
      halfWindowDays = Math.max(1, Math.round(cycleDays * 0.1));
    } else if (valid.length >= 3) {
      modelBasis = "learned";
      const rw = clamp(config.recencyWeight, 0, 1);
      const decayBase = 1 - 0.75 * rw;
      const n = valid.length;
      let weightSum = 0;
      let weightedMeanSum = 0;

      for (let i = 1; i < n; i += 1) {
        const prev = valid[i - 1];
        const curr = valid[i];
        const rawDays = Math.max(1, diffDays(prev.dateObj, curr.dateObj));
        const prevQty =
          prev.purchase.quantity > 0 ? prev.purchase.quantity : safePackUnits;
        const packRatio = prevQty / safePackUnits;
        const normalizedDays = rawDays / packRatio;
        const recencyFactor = Math.pow(decayBase, n - 1 - i);
        const midpoint = addDays(prev.dateObj, Math.round(rawDays / 2));
        const seasonalFactor = config.seasonalityEnabled
          ? computeSeasonalWeight(midpoint, refDay)
          : 1;
        const weight = recencyFactor * seasonalFactor;

        intervals.push({
          fromDate: toISODate(prev.dateObj),
          toDate: toISODate(curr.dateObj),
          rawDays,
          normalizedDays: Math.round(normalizedDays * 100) / 100,
          quantity: prevQty,
          weight: Math.round(weight * 1000) / 1000,
        });

        weightSum += weight;
        weightedMeanSum += weight * normalizedDays;
      }

      const rawMean = weightSum > 0 ? weightedMeanSum / weightSum : safeBaseline;
      cycleDays = Math.max(1, Math.round(rawMean * 100) / 100);

      let varianceSum = 0;
      for (const interval of intervals) {
        const delta = interval.normalizedDays - rawMean;
        varianceSum += interval.weight * delta * delta;
      }
      const stdDev = weightSum > 0 ? Math.sqrt(varianceSum / weightSum) : 0;
      const cv = rawMean > 0 ? stdDev / rawMean : 1;

      confidence = assessLearnedConfidence(
        cv,
        intervals.length,
        config.confidenceStrictness
      );
      const scale = strictnessScale(config.confidenceStrictness);
      halfWindowDays = clamp(
        Math.round(Math.max(1, stdDev) * scale),
        1,
        Math.max(2, Math.round(cycleDays * 0.5))
      );

      const last = valid[n - 1];
      const lastQty =
        last.purchase.quantity > 0 ? last.purchase.quantity : safePackUnits;
      const lastPackRatio = lastQty / safePackUnits;
      baseDate = addDays(
        last.dateObj,
        Math.max(1, Math.round(rawMean * lastPackRatio))
      );
    } else {
      modelBasis = "cold_start";
      confidence = "low";
      const scaledCycle = safeBaseline / householdMultiplier;
      cycleDays = Math.max(1, Math.round(scaledCycle * 100) / 100);

      if (valid.length > 0) {
        const last = valid[valid.length - 1];
        const lastQty =
          last.purchase.quantity > 0 ? last.purchase.quantity : safePackUnits;
        const lastPackRatio = lastQty / safePackUnits;
        baseDate = addDays(
          last.dateObj,
          Math.max(1, Math.round(scaledCycle * lastPackRatio))
        );
      } else {
        baseDate = addDays(refDay, Math.max(1, Math.round(scaledCycle)));
      }

      const scale = strictnessScale(config.confidenceStrictness);
      halfWindowDays = Math.max(1, Math.round(cycleDays * 0.25 * scale));
    }

    const baseWindowStart = addDays(baseDate, -halfWindowDays);
    const baseWindowEnd = addDays(baseDate, halfWindowDays);
    const deferred = applySnoozeDeferral(
      baseDate,
      baseWindowStart,
      baseWindowEnd,
      item.snoozedUntil
    );

    const daysRemaining = diffDays(refDay, deferred.effectiveDate);
    const zone = classifyZone(daysRemaining, cycleDays, config.leadTimeBufferDays);

    return {
      itemId: item.id,
      predictedDate: toISODate(deferred.effectiveDate),
      basePredictedDate: toISODate(baseDate),
      windowStart: toISODate(deferred.windowStart),
      windowEnd: toISODate(deferred.windowEnd),
      daysRemaining,
      cycleDays,
      confidence,
      zone,
      status: zone,
      modelBasis,
      intervals,
      validPurchaseCount: valid.length,
      excludedOutlierCount,
      householdMultiplier,
      isDeferred: deferred.isDeferred,
      deferralDays: deferred.deferralDays,
    };
  },
};

export function depletionFor(
  item: Item,
  prediction: PredictionResult,
  referenceDate: Date = startOfDay(new Date())
): DepletionInfo | null {
  if (item.isOneTime || item.isPaused || prediction.zone === "paused") {
    return null;
  }

  const today = startOfDay(referenceDate);
  const validPurchases = item.purchases
    .filter((p) => !p.isOutlier)
    .map((p) => parseDate(p.date))
    .sort((a, b) => a.getTime() - b.getTime());

  const latestPurchaseDate = validPurchases.length
    ? validPurchases[validPurchases.length - 1]
    : null;
  const predictedDate = parseDate(prediction.predictedDate);
  const cycleTotalDays = latestPurchaseDate
    ? Math.max(1, diffDays(latestPurchaseDate, predictedDate))
    : Math.max(1, Math.round(prediction.cycleDays));
  const daysRemaining = diffDays(today, predictedDate);

  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      percentRemaining: 0,
      urgencyPercent: 100,
      zone: prediction.zone,
      phrase: `0% left · ${overdueDays}d overdue`,
      cycleTotalDays,
      daysRemaining,
    };
  }

  const ratio = clamp(daysRemaining / cycleTotalDays, 0, 1);
  const percentRemaining = Math.round(ratio * 100);
  const urgencyPercent = clamp(100 - percentRemaining, 10, 100);
  const phrase =
    daysRemaining === 0
      ? "Due today"
      : `${percentRemaining}% left · ${daysRemaining}d left`;

  return {
    percentRemaining,
    urgencyPercent,
    zone: prediction.zone,
    phrase,
    cycleTotalDays,
    daysRemaining,
  };
}

export function horizonPositionFor(
  daysRemaining: number,
  leadTimeBufferDays = 2
): HorizonPosition {
  const safeBuffer = Math.max(1, Math.round(leadTimeBufferDays));
  const watchEndDays = Math.max(safeBuffer + 4, 7);
  const todayPercent = 32;

  let positionPercent: number;
  if (daysRemaining < 0) {
    const clampedOverdue = clamp((daysRemaining + 7) / 7, 0, 1);
    positionPercent = 4 + clampedOverdue * (todayPercent - 4);
  } else if (daysRemaining <= safeBuffer) {
    positionPercent = todayPercent + (daysRemaining / safeBuffer) * 20;
  } else if (daysRemaining <= watchEndDays) {
    const watchSpan = Math.max(1, watchEndDays - safeBuffer);
    positionPercent = 52 + ((daysRemaining - safeBuffer) / watchSpan) * 20;
  } else {
    const steadySpan = 21;
    const progress = clamp((daysRemaining - watchEndDays) / steadySpan, 0, 1);
    positionPercent = 72 + progress * 24;
  }

  return {
    positionPercent: Math.round(positionPercent * 100) / 100,
    todayPercent,
    watchEndDays,
  };
}
