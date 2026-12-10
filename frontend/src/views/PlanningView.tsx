import { useMemo, useState, type FormEvent } from "react";
import {
  AllergenBadge,
  formatCountdown,
  formatCurrency,
  formatShortDate,
  getUrgencyLabel,
  getUrgencyTagClass,
} from "../components/ItemInspector";
import { ItemMetaBadges } from "../components/ItemMetaBadges";
import { toISODate } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import { buildWeeklyForecast, type ForecastEntry } from "../domain/shoppingRun";
import { useHootStore } from "../state/useHootStore";

type ForecastGroupMode = "category" | "store";

interface ForecastSubgroup {
  name: string;
  entries: ForecastEntry[];
  estimatedSpend: number;
}

function groupWeekEntries(
  entries: ForecastEntry[],
  mode: ForecastGroupMode,
  aisleOrder: string[]
): ForecastSubgroup[] {
  const buckets = new Map<string, ForecastEntry[]>();

  for (const entry of entries) {
    const key =
      mode === "store"
        ? entry.store?.trim() || "Any store"
        : entry.item.category.trim() || "Other";
    const existing = buckets.get(key);
    if (existing) {
      existing.push(entry);
    } else {
      buckets.set(key, [entry]);
    }
  }

  const orderIndex = new Map<string, number>();
  if (mode === "category") {
    aisleOrder.forEach((aisle, idx) => {
      const normalized = aisle.trim().toLowerCase();
      if (normalized && !orderIndex.has(normalized)) {
        orderIndex.set(normalized, idx);
      }
    });
  }

  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => {
    if (mode === "category") {
      const idxA = orderIndex.get(a.toLowerCase());
      const idxB = orderIndex.get(b.toLowerCase());
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
    }
    return a.localeCompare(b);
  });

  return sortedKeys.map((name) => {
    const groupEntries = buckets.get(name) ?? [];
    const spend = groupEntries.reduce((sum, item) => sum + item.estimatedSpend, 0);
    return {
      name,
      entries: groupEntries,
      estimatedSpend: Math.round(spend * 100) / 100,
    };
  });
}

export function PlanningView() {
  const {
    items,
    household,
    inCartSession,
    tripBatches,
    referenceDate,
    saveTripBatch,
    deleteTripBatch,
    setActiveBatch,
    setActiveRoute,
  } = useHootStore();

  const [groupMode, setGroupMode] = useState<ForecastGroupMode>("category");
  const [storeFilter, setStoreFilter] = useState("all");
  const [batchName, setBatchName] = useState("");
  const [batchDate, setBatchDate] = useState(() => toISODate(referenceDate));
  const [batchStore, setBatchStore] = useState("");
  const [selectedBatchItemIds, setSelectedBatchItemIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const refYear = referenceDate.getFullYear();

  const knownStores = useMemo(() => {
    const stores = new Set<string>();
    for (const item of items) {
      const store = item.preferredStore?.trim();
      if (store) stores.add(store);
    }
    return Array.from(stores).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredSourceItems = useMemo(() => {
    if (storeFilter === "all") return items;
    return items.filter(
      (item) => (item.preferredStore?.trim() || "Any store") === storeFilter
    );
  }, [items, storeFilter]);

  const forecastWeeks = useMemo(
    () => buildWeeklyForecast(filteredSourceItems, household, referenceDate, 3),
    [filteredSourceItems, household, referenceDate]
  );

  const totalForecastItems = useMemo(
    () => forecastWeeks.reduce((sum, week) => sum + week.itemCount, 0),
    [forecastWeeks]
  );

  const totalForecastSpend = useMemo(
    () =>
      Math.round(
        forecastWeeks.reduce((sum, week) => sum + week.estimatedSpend, 0) * 100
      ) / 100,
    [forecastWeeks]
  );

  const itemNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      map.set(item.id, item.name);
    }
    return map;
  }, [items]);

  const selectedSet = useMemo(
    () => new Set(selectedBatchItemIds),
    [selectedBatchItemIds]
  );

  const toggleBatchItem = (itemId: string) => {
    setFormError(null);
    setSelectedBatchItemIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  const selectThisWeekItems = () => {
    setFormError(null);
    const weekZeroIds = forecastWeeks[0]?.items.map((entry) => entry.item.id) ?? [];
    setSelectedBatchItemIds((prev) => {
      const next = new Set(prev);
      for (const id of weekZeroIds) next.add(id);
      return Array.from(next);
    });
  };

  const handleSaveBatch = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = batchName.trim();
    if (!trimmedName) {
      setFormError("Enter a trip name (for example, Weekend Run).");
      return;
    }
    if (selectedBatchItemIds.length === 0) {
      setFormError("Select at least one forecast item to include in this trip.");
      return;
    }

    const saved = saveTripBatch({
      name: trimmedName,
      targetDate: batchDate.trim() || toISODate(referenceDate),
      store: batchStore.trim() || undefined,
      itemIds: selectedBatchItemIds,
      completedAt: null,
    });

    setActiveBatch(saved.id);
    setBatchName("");
    setBatchStore("");
    setSelectedBatchItemIds([]);
    setFormError(null);
  };

  const sortedBatches = useMemo(
    () =>
      [...tripBatches].sort((a, b) => {
        const aDone = Boolean(a.completedAt);
        const bDone = Boolean(b.completedAt);
        if (aDone !== bDone) return aDone ? 1 : -1;
        return a.targetDate.localeCompare(b.targetDate);
      }),
    [tripBatches]
  );

  return (
    <section className="hoot-planning" aria-labelledby="view-heading">
      <header className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            Planning
          </h1>
          <p className="hoot-view-subtitle">
            <span className="tabular-nums">{totalForecastItems}</span> projected items ·{" "}
            <span className="tabular-nums">{formatCurrency(totalForecastSpend)}</span>{" "}
            multi-week estimate
          </p>
        </div>

        <div className="hoot-header-actions">
          <button
            type="button"
            className="hoot-btn-outline"
            onClick={() => setActiveRoute("shop")}
          >
            Go to Shop
          </button>
        </div>
      </header>

      <div className="hoot-metrics-strip tabular-nums" data-testid="planning-summary-strip">
        {forecastWeeks.map((week) => (
          <div key={week.weekIndex} className="hoot-metric-cell">
            <span className="hoot-metric-label">{week.label}</span>
            <span className="hoot-metric-value">
              {week.itemCount} {week.itemCount === 1 ? "item" : "items"} ·{" "}
              {formatCurrency(week.estimatedSpend)}
            </span>
          </div>
        ))}
      </div>

      <div className="hoot-planning-workbench">
        <div className="hoot-planning-forecast">
          <div className="hoot-planning-toolbar">
            <div className="hoot-chip-row" role="group" aria-label="Group forecast by">
              <button
                type="button"
                className={`hoot-toggle-chip${
                  groupMode === "category" ? " is-active" : ""
                }`}
                aria-pressed={groupMode === "category"}
                onClick={() => setGroupMode("category")}
              >
                By category
              </button>
              <button
                type="button"
                className={`hoot-toggle-chip${
                  groupMode === "store" ? " is-active" : ""
                }`}
                aria-pressed={groupMode === "store"}
                onClick={() => setGroupMode("store")}
              >
                By store
              </button>
            </div>

            <div className="hoot-pantry-select-wrap">
              <label htmlFor="planning-store-filter" className="sr-only">
                Filter forecast by store
              </label>
              <select
                id="planning-store-filter"
                className="hoot-input"
                value={storeFilter}
                onChange={(event) => setStoreFilter(event.target.value)}
              >
                <option value="all">All stores</option>
                {knownStores.map((store) => (
                  <option key={store} value={store}>
                    {store}
                  </option>
                ))}
                <option value="Any store">Any store</option>
              </select>
            </div>
          </div>

          <div className="hoot-forecast-weeks">
            {forecastWeeks.map((week) => {
              const subgroups = groupWeekEntries(
                week.items,
                groupMode,
                household.aisleOrder
              );
              const headingId = `forecast-week-heading-${week.weekIndex}`;

              return (
                <section
                  key={week.weekIndex}
                  className="hoot-forecast-week"
                  aria-labelledby={headingId}
                  data-testid={`forecast-week-${week.weekIndex}`}
                >
                  <div className="hoot-group-header">
                    <div className="hoot-forecast-week-title-wrap">
                      <h2 id={headingId} className="hoot-group-title">
                        {week.label}
                      </h2>
                      <span className="hoot-forecast-week-dates tabular-nums">
                        {formatShortDate(week.startDate, refYear)} –{" "}
                        {formatShortDate(week.endDate, refYear)}
                      </span>
                    </div>
                    <span className="hoot-group-count tabular-nums">
                      {week.itemCount} · {formatCurrency(week.estimatedSpend)}
                    </span>
                  </div>

                  {subgroups.length === 0 ? (
                    <p className="hoot-inspector-muted">
                      No restocks projected for this window.
                    </p>
                  ) : (
                    <div className="hoot-forecast-subgroups">
                      {subgroups.map((subgroup) => (
                        <div key={subgroup.name} className="hoot-forecast-subgroup">
                          <div className="hoot-forecast-subgroup-head">
                            <span className="hoot-forecast-subgroup-name">
                              {subgroup.name}
                            </span>
                            <span className="hoot-forecast-subgroup-meta tabular-nums">
                              {subgroup.entries.length} ·{" "}
                              {formatCurrency(subgroup.estimatedSpend)}
                            </span>
                          </div>

                          <ul className="hoot-stream-list">
                            {subgroup.entries.map((entry) => {
                              const { item, prediction, estimatedSpend, store } = entry;
                              const isIncluded = selectedSet.has(item.id);
                              const conflicts = getAllergenConflicts(
                                item,
                                household.restrictedAllergens
                              );

                              const specParts = [
                                `${item.standardPackUnits} ${item.unit}`,
                                formatCountdown(item, prediction),
                                formatShortDate(prediction.predictedDate, refYear),
                              ];

                              return (
                                <li
                                  key={item.id}
                                  className={`hoot-forecast-row${
                                    isIncluded ? " is-selected" : ""
                                  }`}
                                  data-testid={`forecast-item-${item.id}`}
                                >
                                  <label className="hoot-shop-check-hit">
                                    <input
                                      type="checkbox"
                                      className="hoot-shop-checkbox"
                                      checked={isIncluded}
                                      aria-label={`Include ${item.name} in trip batch`}
                                      onChange={() => toggleBatchItem(item.id)}
                                    />
                                    <span
                                      className="hoot-shop-check-box"
                                      aria-hidden="true"
                                    >
                                      {isIncluded && (
                                        <svg
                                          viewBox="0 0 14 14"
                                          fill="none"
                                          className="hoot-shop-check-icon"
                                        >
                                          <path
                                            d="M2.5 7.25L5.5 10.25L11.5 3.75"
                                            stroke="currentColor"
                                            strokeWidth="1.8"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          />
                                        </svg>
                                      )}
                                    </span>
                                  </label>

                                  <div className="hoot-forecast-info">
                                    <div className="hoot-stream-title-line">
                                      <span className={getUrgencyTagClass(prediction.zone)}>
                                        {getUrgencyLabel(prediction.zone)}
                                      </span>
                                      <span className="hoot-stream-name">
                                        {item.name}
                                      </span>
                                    </div>
                                    <ItemMetaBadges
                                      aisle={
                                        groupMode === "store" ? item.category : undefined
                                      }
                                      store={
                                        groupMode === "category"
                                          ? store || "Any store"
                                          : undefined
                                      }
                                      specs={specParts}
                                    />
                                    <AllergenBadge conflicts={conflicts} />
                                  </div>

                                  <div className="hoot-forecast-spend tabular-nums">
                                    {estimatedSpend > 0
                                      ? formatCurrency(estimatedSpend)
                                      : "—"}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        <aside className="hoot-planning-batches" aria-label="Trip batching">
          <form className="hoot-batch-builder" onSubmit={handleSaveBatch}>
            <div className="hoot-group-header">
              <h2 className="hoot-group-title">Stage trip batch</h2>
              <span className="hoot-group-count tabular-nums">
                {selectedBatchItemIds.length} selected
              </span>
            </div>

            <div className="hoot-field">
              <label htmlFor="batch-name-input" className="hoot-label">
                Trip name
              </label>
              <input
                id="batch-name-input"
                type="text"
                className="hoot-input"
                placeholder="Weekend Run"
                value={batchName}
                onChange={(event) => {
                  setBatchName(event.target.value);
                  setFormError(null);
                }}
              />
            </div>

            <div className="hoot-form-grid">
              <div className="hoot-field">
                <label htmlFor="batch-date-input" className="hoot-label">
                  Target date
                </label>
                <input
                  id="batch-date-input"
                  type="date"
                  className="hoot-input tabular-nums"
                  value={batchDate}
                  onChange={(event) => setBatchDate(event.target.value)}
                />
              </div>

              <div className="hoot-field">
                <label htmlFor="batch-store-input" className="hoot-label">
                  Store (optional)
                </label>
                <input
                  id="batch-store-input"
                  type="text"
                  list="planning-store-suggestions"
                  className="hoot-input"
                  placeholder="Any store"
                  value={batchStore}
                  onChange={(event) => setBatchStore(event.target.value)}
                />
                <datalist id="planning-store-suggestions">
                  {knownStores.map((store) => (
                    <option key={store} value={store} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="hoot-batch-selection-bar">
              <button
                type="button"
                className="hoot-btn-ghost"
                disabled={(forecastWeeks[0]?.itemCount ?? 0) === 0}
                onClick={selectThisWeekItems}
              >
                Select this week
              </button>
              {selectedBatchItemIds.length > 0 && (
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  onClick={() => setSelectedBatchItemIds([])}
                >
                  Clear selection
                </button>
              )}
            </div>

            {selectedBatchItemIds.length > 0 && (
              <div className="hoot-batch-selected-preview">
                {selectedBatchItemIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="hoot-sample-chip is-active"
                    aria-label={`Remove ${itemNameById.get(id) ?? id} from batch`}
                    onClick={() => toggleBatchItem(id)}
                  >
                    {itemNameById.get(id) ?? id} ×
                  </button>
                ))}
              </div>
            )}

            {formError && (
              <p className="hoot-form-error" role="alert">
                {formError}
              </p>
            )}

            <button type="submit" className="hoot-btn-primary">
              Save trip batch
            </button>
          </form>

          <div
            className="hoot-inspector-section"
            data-testid="planning-saved-batches"
          >
            <div className="hoot-group-header">
              <h2 className="hoot-group-title">Saved trip batches</h2>
              <span className="hoot-group-count tabular-nums">
                {sortedBatches.length}
              </span>
            </div>

            {sortedBatches.length === 0 ? (
              <p className="hoot-inspector-muted">
                Check items in the forecast to stage an upcoming trip into Shop.
              </p>
            ) : (
              <ul className="hoot-batch-list">
                {sortedBatches.map((batch) => {
                  const isActive =
                    inCartSession.activeTripBatchId === batch.id && !batch.completedAt;
                  const isCompleted = Boolean(batch.completedAt);
                  const previewNames = batch.itemIds
                    .slice(0, 4)
                    .map((id) => itemNameById.get(id) ?? id);
                  const remainingCount = batch.itemIds.length - previewNames.length;

                  return (
                    <li
                      key={batch.id}
                      className={`hoot-batch-card${isActive ? " is-active" : ""}`}
                      data-testid={`trip-batch-${batch.id}`}
                    >
                      <div className="hoot-batch-card-head">
                        <div className="hoot-stream-title-line">
                          <span className="hoot-stream-name">{batch.name}</span>
                          {isActive && (
                            <span className="hoot-tag hoot-tag--steady">
                              Active in Shop
                            </span>
                          )}
                          {isCompleted && (
                            <span className="hoot-tag hoot-tag--neutral">
                              Completed
                            </span>
                          )}
                        </div>
                        <span className="hoot-stream-meta tabular-nums">
                          {batch.itemIds.length}{" "}
                          {batch.itemIds.length === 1 ? "item" : "items"} ·{" "}
                          {formatShortDate(batch.targetDate, refYear)}
                          {batch.store ? ` · ${batch.store}` : ""}
                        </span>
                      </div>

                      {previewNames.length > 0 && (
                        <p className="hoot-batch-preview">
                          {previewNames.join(", ")}
                          {remainingCount > 0 ? ` +${remainingCount} more` : ""}
                        </p>
                      )}

                      <div className="hoot-batch-actions">
                        {!isCompleted && (
                          <>
                            <button
                              type="button"
                              className="hoot-btn-outline"
                              onClick={() => {
                                setActiveBatch(batch.id);
                                setActiveRoute("shop");
                              }}
                            >
                              Open in Shop
                            </button>
                            <button
                              type="button"
                              className={`hoot-btn-ghost${isActive ? " is-active" : ""}`}
                              onClick={() =>
                                setActiveBatch(isActive ? null : batch.id)
                              }
                            >
                              {isActive ? "Unpin" : "Pin to Shop"}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="hoot-btn-ghost"
                          aria-label={`Delete batch ${batch.name}`}
                          onClick={() => deleteTripBatch(batch.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
