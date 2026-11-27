import { useMemo, useState } from "react";
import { parseDate } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import type { Item, PredictionResult, UrgencyZone } from "../domain/types";
import { useHootStore } from "../state/useHootStore";

function formatShortDate(iso: string, refYear: number): string {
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

function formatCountdown(item: Item, pred: PredictionResult): string {
  if (item.isOneTime && item.purchases.length === 0 && !pred.isDeferred) {
    return "One-time";
  }
  if (pred.daysRemaining < 0) {
    return `${Math.abs(pred.daysRemaining)}d overdue`;
  }
  if (pred.daysRemaining === 0) {
    return "Due today";
  }
  return `In ${pred.daysRemaining}d`;
}

function getUrgencyLabel(zone: UrgencyZone): string {
  switch (zone) {
    case "overdue":
      return "Overdue";
    case "dueSoon":
      return "Due Soon";
    case "watch":
      return "Watch";
    case "steady":
      return "On Track";
    case "paused":
      return "Paused";
  }
}

function getUrgencyTagClass(zone: UrgencyZone): string {
  switch (zone) {
    case "overdue":
      return "hoot-tag hoot-tag--overdue";
    case "dueSoon":
      return "hoot-tag hoot-tag--soon";
    case "watch":
      return "hoot-tag hoot-tag--watch";
    case "steady":
      return "hoot-tag hoot-tag--steady";
    case "paused":
      return "hoot-tag hoot-tag--neutral";
  }
}

interface StreamEntry {
  item: Item;
  pred: PredictionResult;
  conflicts: string[];
}

function matchesSearch(item: Item, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const haystack = [
    item.name,
    item.category,
    item.aisle ?? "",
    item.preferredStore ?? "",
    item.productProfile?.brand ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function compareEntries(a: StreamEntry, b: StreamEntry): number {
  if (a.pred.daysRemaining !== b.pred.daysRemaining) {
    return a.pred.daysRemaining - b.pred.daysRemaining;
  }
  return a.item.name.localeCompare(b.item.name);
}

interface TodayRowProps {
  entry: StreamEntry;
  refYear: number;
  isSelected: boolean;
  inCart: boolean;
  onSelect: (id: string) => void;
  onLog: (id: string) => void;
  onSnooze: (id: string) => void;
  onToggleCart: (id: string) => void;
}

function TodayItemRow({
  entry,
  refYear,
  isSelected,
  inCart,
  onSelect,
  onLog,
  onSnooze,
  onToggleCart,
}: TodayRowProps) {
  const { item, pred, conflicts } = entry;
  const metaParts = [
    item.aisle ?? item.category,
    item.preferredStore,
    `${item.standardPackUnits} ${item.unit}`,
  ].filter(Boolean);

  if (pred.cycleDays > 0 && !item.isOneTime) {
    metaParts.push(`${Math.round(pred.cycleDays)}d cycle`);
  }

  return (
    <li
      className={`hoot-stream-row${isSelected ? " is-selected" : ""}`}
      data-testid={`today-row-${item.id}`}
    >
      <button
        type="button"
        className="hoot-stream-select"
        aria-pressed={isSelected}
        onClick={() => onSelect(item.id)}
      >
        <div className="hoot-stream-title-line">
          <span className={getUrgencyTagClass(pred.zone)}>
            {getUrgencyLabel(pred.zone)}
          </span>
          <span className="hoot-stream-name">{item.name}</span>
          {pred.isDeferred && <span className="hoot-tag hoot-tag--neutral">Snoozed</span>}
          {item.isOneTime && <span className="hoot-tag hoot-tag--neutral">One-time</span>}
        </div>
        <div className="hoot-stream-meta">{metaParts.join(" · ")}</div>
        {conflicts.length > 0 && (
          <div className="hoot-allergen-flag" role="note">
            <svg
              className="hoot-allergen-icon"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M8 2.25L14.25 13.25H1.75L8 2.25Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path
                d="M8 6.25V9.25M8 11.25V11.35"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span>Allergen: {conflicts.join(", ")}</span>
          </div>
        )}
      </button>

      <div
        className="hoot-stream-timing tabular-nums"
        data-testid={`today-timing-${item.id}`}
      >
        <span className="hoot-stream-countdown">{formatCountdown(item, pred)}</span>
        <span className="hoot-stream-date">
          {formatShortDate(pred.predictedDate, refYear)}
        </span>
      </div>

      <div className="hoot-stream-actions">
        <button
          type="button"
          className="hoot-btn-ghost"
          aria-label={`Log purchase for ${item.name}`}
          onClick={() => onLog(item.id)}
        >
          Log
        </button>
        <button
          type="button"
          className="hoot-btn-ghost"
          aria-label={`Snooze ${item.name} 3 days`}
          onClick={() => onSnooze(item.id)}
        >
          +3d
        </button>
        <button
          type="button"
          className={`hoot-btn-ghost${inCart ? " is-active" : ""}`}
          aria-pressed={inCart}
          aria-label={
            inCart
              ? `Remove ${item.name} from shop cart`
              : `Add ${item.name} to shop cart`
          }
          onClick={() => onToggleCart(item.id)}
        >
          {inCart ? "In cart" : "+ Cart"}
        </button>
      </div>
    </li>
  );
}

export function TodayView() {
  const {
    items,
    predictionsById,
    household,
    inCartSession,
    referenceDate,
    selectedItemId,
    setSelectedItemId,
    logPurchase,
    snoozeItem,
    toggleCart,
    setActiveRoute,
    openAddDialog,
  } = useHootStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [showWatchUpfront, setShowWatchUpfront] = useState(false);
  const [onTrackExpanded, setOnTrackExpanded] = useState(false);

  const refYear = referenceDate.getFullYear();
  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const { overdue, dueSoon, watch, steady } = useMemo(() => {
    const groups: Record<"overdue" | "dueSoon" | "watch" | "steady", StreamEntry[]> = {
      overdue: [],
      dueSoon: [],
      watch: [],
      steady: [],
    };

    for (const item of items) {
      if (item.isPaused) continue;
      if (item.isOneTime && (item.completed || item.purchases.length > 0)) continue;
      if (!matchesSearch(item, trimmedQuery)) continue;

      const pred = predictionsById[item.id];
      if (!pred || pred.zone === "paused") continue;

      const entry: StreamEntry = {
        item,
        pred,
        conflicts: getAllergenConflicts(item, household.restrictedAllergens),
      };

      if (pred.zone === "overdue") groups.overdue.push(entry);
      else if (pred.zone === "dueSoon") groups.dueSoon.push(entry);
      else if (pred.zone === "watch") groups.watch.push(entry);
      else groups.steady.push(entry);
    }

    groups.overdue.sort(compareEntries);
    groups.dueSoon.sort(compareEntries);
    groups.watch.sort(compareEntries);
    groups.steady.sort(compareEntries);

    return groups;
  }, [items, predictionsById, household.restrictedAllergens, trimmedQuery]);

  const stagedCount = useMemo(
    () => Object.values(inCartSession.entries).filter((entry) => entry.checked).length,
    [inCartSession.entries]
  );

  const onTrackEntries = useMemo(
    () => (showWatchUpfront ? steady : [...watch, ...steady]),
    [showWatchUpfront, watch, steady]
  );

  const visibleOnTrack = isSearching ? steady : onTrackEntries;
  const dueTotal = overdue.length + dueSoon.length;
  const showOnTrackList = isSearching || onTrackExpanded;

  return (
    <section className="hoot-today" aria-labelledby="view-heading">
      <header className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            Today
          </h1>
          <p className="hoot-view-subtitle">
            <span className="tabular-nums">{dueTotal}</span> due now
            {stagedCount > 0 && (
              <>
                {" · "}
                <span className="tabular-nums">{stagedCount}</span> staged in cart
              </>
            )}
          </p>
        </div>

        <div className="hoot-header-actions">
          <button
            type="button"
            className="hoot-btn-primary"
            onClick={() => setActiveRoute("shop")}
          >
            Start shop run
          </button>
        </div>
      </header>

      <div className="hoot-stream-toolbar">
        <div className="hoot-search-wrap">
          <label htmlFor="today-search-input" className="sr-only">
            Search Today items
          </label>
          <input
            id="today-search-input"
            type="search"
            className="hoot-input"
            placeholder="Filter Today by item, aisle, or store..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>

        {watch.length > 0 && !isSearching && (
          <button
            type="button"
            className={`hoot-toggle-chip${showWatchUpfront ? " is-active" : ""}`}
            aria-pressed={showWatchUpfront}
            onClick={() => setShowWatchUpfront((prev) => !prev)}
          >
            Watch (<span className="tabular-nums">{watch.length}</span>)
          </button>
        )}
      </div>

      {overdue.length === 0 &&
        dueSoon.length === 0 &&
        (!showWatchUpfront || watch.length === 0) &&
        !isSearching && (
          <div className="hoot-empty-strip">
            <p className="hoot-empty-text">
              Nothing overdue or due within your{" "}
              <span className="tabular-nums">{household.leadTimeBufferDays}d</span> lead
              buffer.
            </p>
            <button
              type="button"
              className="hoot-btn-outline"
              onClick={() => openAddDialog({ targetRoute: "today" })}
            >
              + Add or scan item
            </button>
          </div>
        )}

      {overdue.length > 0 && (
        <div className="hoot-stream-group" aria-labelledby="today-overdue-heading">
          <div className="hoot-group-header">
            <h2 id="today-overdue-heading" className="hoot-group-title">
              Overdue
            </h2>
            <span className="hoot-group-count tabular-nums">{overdue.length}</span>
          </div>
          <ul className="hoot-stream-list">
            {overdue.map((entry) => (
              <TodayItemRow
                key={entry.item.id}
                entry={entry}
                refYear={refYear}
                isSelected={selectedItemId === entry.item.id}
                inCart={Boolean(inCartSession.entries[entry.item.id]?.checked)}
                onSelect={setSelectedItemId}
                onLog={logPurchase}
                onSnooze={(id) => snoozeItem(id, 3)}
                onToggleCart={toggleCart}
              />
            ))}
          </ul>
        </div>
      )}

      {dueSoon.length > 0 && (
        <div className="hoot-stream-group" aria-labelledby="today-duesoon-heading">
          <div className="hoot-group-header">
            <h2 id="today-duesoon-heading" className="hoot-group-title">
              Due Soon
            </h2>
            <span className="hoot-group-count tabular-nums">{dueSoon.length}</span>
          </div>
          <ul className="hoot-stream-list">
            {dueSoon.map((entry) => (
              <TodayItemRow
                key={entry.item.id}
                entry={entry}
                refYear={refYear}
                isSelected={selectedItemId === entry.item.id}
                inCart={Boolean(inCartSession.entries[entry.item.id]?.checked)}
                onSelect={setSelectedItemId}
                onLog={logPurchase}
                onSnooze={(id) => snoozeItem(id, 3)}
                onToggleCart={toggleCart}
              />
            ))}
          </ul>
        </div>
      )}

      {watch.length > 0 && (showWatchUpfront || isSearching) && (
        <div className="hoot-stream-group" aria-labelledby="today-watch-heading">
          <div className="hoot-group-header">
            <h2 id="today-watch-heading" className="hoot-group-title">
              Watch
            </h2>
            <span className="hoot-group-count tabular-nums">{watch.length}</span>
          </div>
          <ul className="hoot-stream-list">
            {watch.map((entry) => (
              <TodayItemRow
                key={entry.item.id}
                entry={entry}
                refYear={refYear}
                isSelected={selectedItemId === entry.item.id}
                inCart={Boolean(inCartSession.entries[entry.item.id]?.checked)}
                onSelect={setSelectedItemId}
                onLog={logPurchase}
                onSnooze={(id) => snoozeItem(id, 3)}
                onToggleCart={toggleCart}
              />
            ))}
          </ul>
        </div>
      )}

      {visibleOnTrack.length > 0 && (
        <div className="hoot-stream-group hoot-stream-group--quiet">
          {!isSearching ? (
            <button
              type="button"
              className="hoot-collapse-toggle"
              aria-expanded={onTrackExpanded}
              onClick={() => setOnTrackExpanded((prev) => !prev)}
            >
              <span className="hoot-group-title">
                On Track (<span className="tabular-nums">{visibleOnTrack.length}</span>)
              </span>
              <span className="hoot-collapse-hint">
                {onTrackExpanded ? "Hide" : "Show"}
              </span>
            </button>
          ) : (
            <div className="hoot-group-header">
              <h2 className="hoot-group-title">On Track</h2>
              <span className="hoot-group-count tabular-nums">
                {visibleOnTrack.length}
              </span>
            </div>
          )}

          {showOnTrackList && (
            <ul className="hoot-stream-list">
              {visibleOnTrack.map((entry) => (
                <TodayItemRow
                  key={entry.item.id}
                  entry={entry}
                  refYear={refYear}
                  isSelected={selectedItemId === entry.item.id}
                  inCart={Boolean(inCartSession.entries[entry.item.id]?.checked)}
                  onSelect={setSelectedItemId}
                  onLog={logPurchase}
                  onSnooze={(id) => snoozeItem(id, 3)}
                  onToggleCart={toggleCart}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      {isSearching &&
        overdue.length === 0 &&
        dueSoon.length === 0 &&
        watch.length === 0 &&
        steady.length === 0 && (
          <div className="hoot-empty-strip">
            <p className="hoot-empty-text">
              No active items matched "{trimmedQuery}".
            </p>
            <button
              type="button"
              className="hoot-btn-outline"
              onClick={() => openAddDialog({ name: trimmedQuery })}
            >
              Add "{trimmedQuery}"
            </button>
          </div>
        )}
    </section>
  );
}
