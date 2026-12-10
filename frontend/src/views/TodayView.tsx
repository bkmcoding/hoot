import { useEffect, useMemo, useState } from "react";
import { DueBar } from "../components/DueBar";
import {
  AllergenBadge,
  formatCountdown,
  formatShortDate,
  getUrgencyLabel,
  getUrgencyTagClass,
  ItemInspector,
} from "../components/ItemInspector";
import { ItemMetaBadges } from "../components/ItemMetaBadges";
import { depletionFor } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import type { Item, PredictionResult } from "../domain/types";
import { useHootStore } from "../state/useHootStore";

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
  referenceDate: Date;
  refYear: number;
  isSelected: boolean;
  inCart: boolean;
  onSelect: (id: string | null) => void;
  onLog: (id: string) => void;
  onSnooze: (id: string) => void;
  onToggleCart: (id: string) => void;
}

function TodayItemRow({
  entry,
  referenceDate,
  refYear,
  isSelected,
  inCart,
  onSelect,
  onLog,
  onSnooze,
  onToggleCart,
}: TodayRowProps) {
  const { item, pred, conflicts } = entry;
  const { household, snoozeItem, upsertItem } = useHootStore();

  const depletion = depletionFor(item, pred, referenceDate);
  const assignedMember = item.assignedToMemberId
    ? household.members.find((m) => m.id === item.assignedToMemberId)
    : undefined;

  return (
    <li
      className={`hoot-stream-row${isSelected ? " is-selected" : ""}`}
      data-testid={`today-row-${item.id}`}
    >
      <div className="hoot-stream-primary">
        <button
          type="button"
          className="hoot-stream-select"
          aria-pressed={isSelected}
          onClick={() => onSelect(isSelected ? null : item.id)}
        >
          <div className="hoot-stream-title-line">
            <span className={getUrgencyTagClass(pred.zone)}>
              {getUrgencyLabel(pred.zone)}
            </span>
            <span className="hoot-stream-name">{item.name}</span>
            {pred.isDeferred && <span className="hoot-tag hoot-tag--neutral">Snoozed</span>}
            {item.isOneTime && <span className="hoot-tag hoot-tag--neutral">One-time</span>}
          </div>
          <ItemMetaBadges
            aisle={item.aisle ?? item.category}
            store={item.preferredStore}
            member={assignedMember?.name}
            memberAvatarUrl={assignedMember?.avatarUrl}
            memberAvatarPreset={assignedMember?.avatarPreset}
          />
          <AllergenBadge conflicts={conflicts} />
        </button>
        <DueBar depletion={depletion} />
      </div>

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
          className={`hoot-stream-cart-btn${inCart ? " is-active" : ""}`}
          aria-pressed={inCart}
          aria-label={
            inCart
              ? `In cart — remove ${item.name} from shop cart`
              : `+ Cart — add ${item.name} to shop cart`
          }
          onClick={() => onToggleCart(item.id)}
        >
          {inCart ? "In cart" : "+ Cart"}
        </button>
        <details className="hoot-row-menu">
          <summary
            className="hoot-row-menu-trigger"
            aria-label={`More actions for ${item.name}`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="3.5" cy="8" r="1.25" fill="currentColor" />
              <circle cx="8" cy="8" r="1.25" fill="currentColor" />
              <circle cx="12.5" cy="8" r="1.25" fill="currentColor" />
            </svg>
          </summary>
          <div className="hoot-row-menu-popover">
            <span className="hoot-row-menu-group-label">Restock</span>
            <button
              type="button"
              className="hoot-row-menu-item"
              aria-label={`Log purchase for ${item.name}`}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onLog(item.id);
              }}
            >
              <span>Log purchase</span>
              <span className="hoot-row-menu-meta">Today</span>
            </button>
            <button
              type="button"
              className="hoot-row-menu-item"
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onSelect(item.id);
              }}
            >
              <span>Inspect &amp; edit</span>
            </button>
            <div className="hoot-row-menu-divider" aria-hidden="true" />
            <span className="hoot-row-menu-group-label">Schedule</span>
            <button
              type="button"
              className="hoot-row-menu-item"
              aria-label={`+3d — snooze ${item.name} 3 days`}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                onSnooze(item.id);
              }}
            >
              <span>Still have some</span>
              <span className="hoot-row-menu-meta tabular-nums">+3d</span>
            </button>
            <button
              type="button"
              className="hoot-row-menu-item"
              aria-label={`Snooze ${item.name} 7 days`}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                snoozeItem(item.id, 7);
              }}
            >
              <span>Push to next week</span>
              <span className="hoot-row-menu-meta tabular-nums">+7d</span>
            </button>
            <button
              type="button"
              className="hoot-row-menu-item hoot-row-menu-item--muted"
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                upsertItem({ ...item, isPaused: true });
              }}
            >
              <span>Pause tracking</span>
            </button>
          </div>
        </details>
      </div>
    </li>
  );
}

const INSPECTOR_TRANSITION_MS = 240;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
    addDialogPrefill,
    logPurchase,
    snoozeItem,
    toggleCart,
    setActiveRoute,
    openAddDialog,
  } = useHootStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [showWatchUpfront, setShowWatchUpfront] = useState(false);
  const [onTrackExpanded, setOnTrackExpanded] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const isAddDialogOpen = Boolean(addDialogPrefill);

  const activeMember = useMemo(
    () =>
      household.members.find((m) => m.id === household.activeMemberId) ??
      household.members[0] ??
      null,
    [household.activeMemberId, household.members]
  );

  const effectiveAllergens = useMemo(() => {
    const memberAllergens = activeMember?.allergens ?? [];
    if (memberAllergens.length === 0) return household.restrictedAllergens;
    return Array.from(new Set([...household.restrictedAllergens, ...memberAllergens]));
  }, [household.restrictedAllergens, activeMember?.allergens]);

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
      if (onlyMine && activeMember && item.assignedToMemberId !== activeMember.id) {
        continue;
      }
      if (!matchesSearch(item, trimmedQuery)) continue;

      const pred = predictionsById[item.id];
      if (!pred || pred.zone === "paused") continue;

      const entry: StreamEntry = {
        item,
        pred,
        conflicts: getAllergenConflicts(item, effectiveAllergens),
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
  }, [items, predictionsById, effectiveAllergens, trimmedQuery, onlyMine, activeMember]);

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

  const selectedItem = useMemo(
    () =>
      selectedItemId
        ? items.find((item) => item.id === selectedItemId) ?? null
        : null,
    [items, selectedItemId]
  );

  const [renderedItemId, setRenderedItemId] = useState<string | null>(
    selectedItem?.id ?? null
  );

  useEffect(() => {
    if (selectedItem) {
      setRenderedItemId(selectedItem.id);
      return;
    }

    if (!renderedItemId) {
      return;
    }

    const stillExists = items.some((item) => item.id === renderedItemId);
    if (!stillExists || prefersReducedMotion()) {
      setRenderedItemId(null);
      return;
    }

    const timer = window.setTimeout(() => {
      setRenderedItemId(null);
    }, INSPECTOR_TRANSITION_MS);

    return () => window.clearTimeout(timer);
  }, [items, renderedItemId, selectedItem]);

  const renderedItem = useMemo(
    () =>
      renderedItemId
        ? items.find((item) => item.id === renderedItemId) ?? null
        : null,
    [items, renderedItemId]
  );

  const displayItem = selectedItem ?? renderedItem;
  const hasSelection = Boolean(selectedItem);
  const isClosing = Boolean(!hasSelection && displayItem);

  useEffect(() => {
    if (!hasSelection || isAddDialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[data-testid="profile-menu-popover"]')) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(
          "details.hoot-row-menu[open], details.hoot-inspector-menu[open]"
        )
      ) {
        return;
      }
      event.preventDefault();
      setSelectedItemId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasSelection, isAddDialogOpen, setSelectedItemId]);

  return (
    <section
      className={`hoot-split-layout${hasSelection ? " has-selection" : ""}${
        isClosing ? " is-closing" : ""
      }`}
      aria-labelledby="view-heading"
    >
      <div className="hoot-split-main">
        <div className="hoot-today">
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

        {activeMember && (
          <button
            type="button"
            className="hoot-btn-ghost"
            aria-pressed={onlyMine}
            onClick={() => setOnlyMine((prev) => !prev)}
          >
            {onlyMine ? `Assigned to ${activeMember.name}` : "My items"}
          </button>
        )}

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
                referenceDate={referenceDate}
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
                referenceDate={referenceDate}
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
                referenceDate={referenceDate}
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
                  referenceDate={referenceDate}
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
        </div>
      </div>

      <aside
        className={`hoot-split-inspector${isClosing ? " is-closing" : ""}`}
        aria-label="Item inspector"
        aria-hidden={!hasSelection || undefined}
        inert={!hasSelection || isClosing ? true : undefined}
      >
        {displayItem && (
          <div className="hoot-split-inspector-inner">
            <ItemInspector
              item={displayItem}
              onClose={() => setSelectedItemId(null)}
            />
          </div>
        )}
      </aside>
    </section>
  );
}
