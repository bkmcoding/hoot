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

function getZoneClass(zone: UrgencyZone): string {
  switch (zone) {
    case "overdue":
      return "is-overdue";
    case "dueSoon":
      return "is-soon";
    case "watch":
      return "is-watch";
    case "steady":
    case "paused":
      return "is-steady";
  }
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
  const recentIntervals = prediction.intervals.slice(-Math.max(0, recentPurchases.length - 1));
  const projectedDays = Math.max(1, Math.round(prediction.cycleDays));

  return (
    <div
      className="hoot-rhythm-track"
      data-testid="rhythm-track"
      role="region"
      aria-label="Purchase rhythm interval track"
    >
      <div className="hoot-rhythm-header">
        <span className="hoot-rhythm-heading">Restock rhythm</span>
        {prediction.excludedOutlierCount > 0 ? (
          <span className="hoot-rhythm-outlier-note tabular-nums">
            {prediction.excludedOutlierCount} outlier
            {prediction.excludedOutlierCount === 1 ? "" : "s"} excluded
          </span>
        ) : (
          <span className="hoot-rhythm-outlier-note tabular-nums">
            {prediction.intervals.length > 0
              ? `${projectedDays}d avg cycle`
              : `${projectedDays}d baseline`}
          </span>
        )}
      </div>

      <ol className="hoot-rhythm-steps tabular-nums">
        {recentPurchases.map(({ purchase }, index) => {
          const gap = index > 0 ? recentIntervals[index - 1] : undefined;
          return (
            <li key={purchase.id} className="hoot-rhythm-step">
              {index > 0 && (
                <span className="hoot-rhythm-connector" aria-hidden="true">
                  <span className="hoot-rhythm-connector-line" />
                  {gap && (
                    <span className="hoot-rhythm-gap-pill">{gap.rawDays}d</span>
                  )}
                </span>
              )}
              <div
                className="hoot-rhythm-node"
                title={`Purchased ${formatTrackDate(purchase.date, refYear)} (${purchase.quantity} ${purchase.unit ?? item.unit})`}
              >
                <span className="hoot-rhythm-dot-circle" aria-hidden="true" />
                <span className="hoot-rhythm-node-date">
                  {formatTrackDate(purchase.date, refYear)}
                </span>
              </div>
            </li>
          );
        })}

        <li className="hoot-rhythm-step">
          {recentPurchases.length > 0 && (
            <span className="hoot-rhythm-connector is-projected" aria-hidden="true">
              <span className="hoot-rhythm-connector-line" />
              <span className="hoot-rhythm-gap-pill is-projected">
                ~{projectedDays}d
              </span>
            </span>
          )}
          <div
            className={`hoot-rhythm-node is-target ${getZoneClass(prediction.zone)}`}
            title={`Target restock: ${formatTrackDate(prediction.predictedDate, refYear)}`}
          >
            <span className="hoot-rhythm-dot-circle" aria-hidden="true" />
            <span className="hoot-rhythm-node-date">
              {formatTrackDate(prediction.predictedDate, refYear)}
            </span>
          </div>
        </li>
      </ol>

      <div className="hoot-rhythm-legend tabular-nums">
        <span>
          Window: {formatTrackDate(prediction.windowStart, refYear)} –{" "}
          {formatTrackDate(prediction.windowEnd, refYear)}
        </span>
        <span>Today: {formatTrackDate(toISODate(today), refYear)}</span>
      </div>
    </div>
  );
}
