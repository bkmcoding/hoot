import { parseDate, startOfDay, toISODate } from "../domain/prediction";
import type { Item, PredictionResult, UrgencyZone } from "../domain/types";

export interface RhythmTrackProps {
  item: Item;
  prediction: PredictionResult;
  referenceDate: Date;
}

function formatTrackDate(iso: string, refYear: number): string {
  try {
    const parsed = parseDate(iso);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      ...(parsed.getFullYear() !== refYear ? { year: "numeric" } : {}),
    }).format(parsed);
  } catch {
    return iso;
  }
}

function getWindowZoneClass(zone: UrgencyZone): string {
  switch (zone) {
    case "overdue":
      return "hoot-rhythm-window--overdue";
    case "dueSoon":
      return "hoot-rhythm-window--soon";
    case "watch":
      return "hoot-rhythm-window--watch";
    case "steady":
    case "paused":
      return "hoot-rhythm-window--steady";
  }
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(97, Math.max(3, value));
}

export function RhythmTrack({ item, prediction, referenceDate }: RhythmTrackProps) {
  const refYear = referenceDate.getFullYear();

  if (item.isPaused) {
    return (
      <div
        className="hoot-rhythm-track"
        data-testid="rhythm-track"
        role="region"
        aria-label="Purchase rhythm interval track"
      >
        <p className="hoot-rhythm-empty">
          Tracking is paused. Resume tracking to project the next restock window.
        </p>
      </div>
    );
  }

  if (item.isOneTime) {
    return (
      <div
        className="hoot-rhythm-track"
        data-testid="rhythm-track"
        role="region"
        aria-label="Purchase rhythm interval track"
      >
        <p className="hoot-rhythm-empty">
          One-time need — does not track a repeating purchase cycle.
        </p>
      </div>
    );
  }

  const validPurchases = item.purchases
    .filter((purchase) => !purchase.isOutlier)
    .map((purchase) => {
      try {
        return { purchase, dateObj: parseDate(purchase.date) };
      } catch {
        return null;
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

  const recentPurchases = validPurchases.slice(-4);
  const today = startOfDay(referenceDate);
  const windowStart = parseDate(prediction.windowStart);
  const predictedDate = parseDate(prediction.predictedDate);
  const windowEnd = parseDate(prediction.windowEnd);

  const anchors = [
    ...recentPurchases.map((entry) => entry.dateObj.getTime()),
    today.getTime(),
    windowStart.getTime(),
    predictedDate.getTime(),
    windowEnd.getTime(),
  ];

  const rawMin = Math.min(...anchors);
  const rawMax = Math.max(...anchors);
  const minSpanMs = Math.max(7, Math.round(prediction.cycleDays)) * 86_400_000;
  const spanMs = Math.max(rawMax - rawMin, minSpanMs);
  const paddedMin = rawMin - spanMs * 0.05;
  const paddedSpan = spanMs * 1.1;

  const toPct = (ms: number): number =>
    clampPercent(((ms - paddedMin) / paddedSpan) * 100);

  const winStartPct = toPct(windowStart.getTime());
  const winEndPct = toPct(windowEnd.getTime());
  const predPct = toPct(predictedDate.getTime());
  const todayPct = toPct(today.getTime());
  const todayAlign =
    todayPct <= 14 ? "left" : todayPct >= 86 ? "right" : "center";

  const recentIntervals = prediction.intervals.slice(-4);

  return (
    <div
      className="hoot-rhythm-track"
      data-testid="rhythm-track"
      role="region"
      aria-label="Purchase rhythm interval track"
    >
      <div className="hoot-rhythm-header">
        <span className="hoot-rhythm-heading">Restock rhythm</span>
        {prediction.excludedOutlierCount > 0 && (
          <span className="hoot-rhythm-outlier-note tabular-nums">
            {prediction.excludedOutlierCount} outlier
            {prediction.excludedOutlierCount === 1 ? "" : "s"} excluded
          </span>
        )}
      </div>

      <div className="hoot-rhythm-bar-wrap">
        <div className="hoot-rhythm-bar">
          <div
            className={`hoot-rhythm-window ${getWindowZoneClass(prediction.zone)}`}
            style={{
              left: `${winStartPct}%`,
              width: `${Math.max(4, winEndPct - winStartPct)}%`,
            }}
            title={`Predicted window: ${formatTrackDate(prediction.windowStart, refYear)} – ${formatTrackDate(prediction.windowEnd, refYear)}`}
          />

          <div
            className="hoot-rhythm-predicted"
            style={{ left: `${predPct}%` }}
            title={`Target restock: ${formatTrackDate(prediction.predictedDate, refYear)}`}
          />

          <div
            className="hoot-rhythm-today"
            data-align={todayAlign}
            style={{ left: `${todayPct}%` }}
            title={`Today: ${formatTrackDate(toISODate(today), refYear)}`}
          >
            <span className="hoot-rhythm-today-label">Today</span>
          </div>

          {recentPurchases.map(({ purchase, dateObj }) => (
            <span
              key={purchase.id}
              role="img"
              className="hoot-rhythm-dot"
              style={{ left: `${toPct(dateObj.getTime())}%` }}
              title={`Purchased ${formatTrackDate(purchase.date, refYear)} (${purchase.quantity} ${purchase.unit ?? item.unit})`}
              aria-label={`Purchased ${purchase.date}`}
            />
          ))}
        </div>
      </div>

      <div className="hoot-rhythm-gaps tabular-nums">
        {recentIntervals.length > 0 ? (
          <>
            <span className="hoot-rhythm-gaps-label">Recent gaps:</span>
            <span className="hoot-rhythm-gap-list">
              {recentIntervals.map((interval, idx) => (
                <span
                  key={`${interval.fromDate}-${interval.toDate}-${idx}`}
                  className="hoot-tag hoot-tag--neutral"
                >
                  {interval.rawDays}d
                </span>
              ))}
            </span>
          </>
        ) : (
          <span className="hoot-rhythm-gaps-label">
            Cold-start baseline ({Math.round(prediction.cycleDays)}d cycle ·{" "}
            {prediction.validPurchaseCount} logged)
          </span>
        )}
      </div>

      <div className="hoot-rhythm-legend tabular-nums">
        <span>
          Window: {formatTrackDate(prediction.windowStart, refYear)} –{" "}
          {formatTrackDate(prediction.windowEnd, refYear)}
        </span>
        <span>Target: {formatTrackDate(prediction.predictedDate, refYear)}</span>
      </div>
    </div>
  );
}
