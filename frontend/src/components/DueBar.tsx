import type { DepletionInfo, UrgencyZone } from "../domain/types";

export interface DueBarProps {
  depletion: DepletionInfo | null;
  compact?: boolean;
  showLabel?: boolean;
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

export function DueBar({
  depletion,
  compact = true,
  showLabel = false,
}: DueBarProps) {
  if (!depletion) return null;

  const showNeedle =
    depletion.urgencyPercent > 2 && depletion.urgencyPercent < 98;
  const labelText = compact
    ? `${depletion.percentRemaining}% left`
    : depletion.phrase;

  return (
    <div
      className={`hoot-due-bar${compact ? " is-compact" : ""}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={depletion.urgencyPercent}
      aria-label={depletion.phrase}
      title={depletion.phrase}
      data-testid="due-bar"
      data-zone={depletion.zone}
    >
      <div className="hoot-due-track" aria-hidden="true">
        <div className="hoot-due-ticks">
          <span className="hoot-due-tick" />
          <span className="hoot-due-tick" />
          <span className="hoot-due-tick" />
          <span className="hoot-due-tick" />
        </div>
        <div className="hoot-due-clip">
          <div
            className={`hoot-due-fill ${getZoneClass(depletion.zone)}`}
            style={{ width: `${depletion.urgencyPercent}%` }}
          />
        </div>
        {showNeedle && (
          <span
            className="hoot-due-needle"
            style={{ left: `${depletion.urgencyPercent}%` }}
          />
        )}
      </div>
      {showLabel && (
        <span className="hoot-due-label tabular-nums">{labelText}</span>
      )}
    </div>
  );
}
