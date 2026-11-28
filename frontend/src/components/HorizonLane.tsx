import { horizonPositionFor } from "../domain/prediction";
import type { Item, PredictionResult, UrgencyZone } from "../domain/types";

export interface HorizonLaneProps {
  item: Item;
  prediction: PredictionResult;
  leadTimeBufferDays: number;
}

function getHorizonZoneClass(zone: UrgencyZone): string {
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

function formatMarkerText(daysRemaining: number): string {
  if (daysRemaining < 0) return `${Math.abs(daysRemaining)}d late`;
  if (daysRemaining === 0) return "Today";
  return `In ${daysRemaining}d`;
}

export function HorizonLane({
  item,
  prediction,
  leadTimeBufferDays,
}: HorizonLaneProps) {
  if (item.isOneTime || item.isPaused || prediction.zone === "paused") {
    return null;
  }

  const { positionPercent, todayPercent } = horizonPositionFor(
    prediction.daysRemaining,
    leadTimeBufferDays
  );
  const align =
    positionPercent < 14 ? "left" : positionPercent > 86 ? "right" : "center";

  return (
    <div
      className={`hoot-horizon-lane ${getHorizonZoneClass(prediction.zone)}`}
      data-testid="horizon-lane"
      role="group"
      aria-label={`${item.name} horizon position: ${formatMarkerText(prediction.daysRemaining)}`}
    >
      <div className="hoot-horizon-rail" aria-hidden="true">
        <span className="hoot-horizon-seg seg-overdue" />
        <span className="hoot-horizon-seg seg-soon" />
        <span className="hoot-horizon-seg seg-watch" />
        <span className="hoot-horizon-seg seg-steady" />
        <span
          className="hoot-horizon-today"
          style={{ left: `${todayPercent}%` }}
          title="Today"
        />
        <span
          className="hoot-horizon-pointer"
          data-align={align}
          style={{ left: `${positionPercent}%` }}
        >
          <span className="hoot-horizon-pointer-tag tabular-nums">
            {formatMarkerText(prediction.daysRemaining)}
          </span>
        </span>
      </div>
      <div className="hoot-horizon-labels" aria-hidden="true">
        <span>Overdue</span>
        <span>Due Soon</span>
        <span>Watch</span>
        <span>On Track</span>
      </div>
    </div>
  );
}
