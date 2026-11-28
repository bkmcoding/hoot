import { useMemo, useState } from "react";
import { DueBar } from "../components/DueBar";
import {
  AllergenBadge,
  formatCountdown,
  formatCurrency,
  formatShortDate,
  getUrgencyLabel,
  getUrgencyTagClass,
  ItemInspector,
  resolveTypicalPrice,
} from "../components/ItemInspector";
import { ItemMetaBadges } from "../components/ItemMetaBadges";
import { depletionFor } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import type { Item, PredictionResult } from "../domain/types";
import { useHootStore } from "../state/useHootStore";

type PantryTypeFilter = "all" | "staples" | "oneTime" | "paused";

interface PantryEntry {
  item: Item;
  pred: PredictionResult;
  conflicts: string[];
}

function matchesPantrySearch(item: Item, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const hay = [
    item.name,
    item.category,
    item.aisle ?? "",
    item.preferredStore ?? "",
    item.productProfile?.brand ?? "",
    item.productProfile?.barcode ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function PantryView() {
  const {
    items,
    predictionsById,
    household,
    inCartSession,
    referenceDate,
    selectedItemId,
    setSelectedItemId,
    logPurchase,
    toggleCart,
    openAddDialog,
  } = useHootStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<PantryTypeFilter>("all");

  const refYear = referenceDate.getFullYear();
  const trimmedQuery = searchQuery.trim();

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const aisle of household.aisleOrder) {
      if (aisle.trim()) set.add(aisle.trim());
    }
    for (const item of items) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set);
  }, [household.aisleOrder, items]);

  const activeStapleCount = useMemo(
    () => items.filter((item) => !item.isOneTime && !item.isPaused).length,
    [items]
  );

  const filteredEntries = useMemo(() => {
    const entries: PantryEntry[] = [];

    for (const item of items) {
      if (categoryFilter !== "all" && item.category !== categoryFilter) continue;
      if (typeFilter === "staples" && (item.isOneTime || item.isPaused)) continue;
      if (typeFilter === "oneTime" && !item.isOneTime) continue;
      if (typeFilter === "paused" && !item.isPaused) continue;
      if (!matchesPantrySearch(item, trimmedQuery)) continue;

      const pred = predictionsById[item.id];
      if (!pred) continue;

      entries.push({
        item,
        pred,
        conflicts: getAllergenConflicts(item, household.restrictedAllergens),
      });
    }

    entries.sort((a, b) => a.item.name.localeCompare(b.item.name));
    return entries;
  }, [
    items,
    predictionsById,
    household.restrictedAllergens,
    categoryFilter,
    typeFilter,
    trimmedQuery,
  ]);

  const hasSelection = useMemo(
    () => Boolean(selectedItemId && items.some((item) => item.id === selectedItemId)),
    [items, selectedItemId]
  );

  return (
    <section
      className={`hoot-split-layout${hasSelection ? " has-selection" : ""}`}
      aria-labelledby="view-heading"
    >
      <div className="hoot-split-main">
        <div className="hoot-pantry">
          <header className="hoot-view-header">
            <div>
              <h1 id="view-heading" className="hoot-view-title">
                Pantry
              </h1>
              <p className="hoot-view-subtitle">
                <span className="tabular-nums">{items.length}</span> household items ·{" "}
                <span className="tabular-nums">{activeStapleCount}</span> active staples
              </p>
            </div>

            <div className="hoot-header-actions">
              <button
                type="button"
                className="hoot-btn-primary"
                onClick={() => openAddDialog({ targetRoute: "pantry" })}
              >
                + Add / Scan
              </button>
            </div>
          </header>

          <div className="hoot-pantry-toolbar">
            <div className="hoot-search-wrap">
              <label htmlFor="pantry-search-input" className="sr-only">
                Search Pantry items
              </label>
              <input
                id="pantry-search-input"
                type="search"
                className="hoot-input"
                placeholder="Search by item, brand, barcode, or store..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>

            <div className="hoot-pantry-select-wrap">
              <label htmlFor="pantry-category-select" className="sr-only">
                Filter by category
              </label>
              <select
                id="pantry-category-select"
                className="hoot-input"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="hoot-chip-row" role="group" aria-label="Filter by item type">
            {(
              [
                { id: "all", label: "All" },
                { id: "staples", label: "Staples" },
                { id: "oneTime", label: "One-time" },
                { id: "paused", label: "Paused" },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                className={`hoot-toggle-chip${
                  typeFilter === option.id ? " is-active" : ""
                }`}
                aria-pressed={typeFilter === option.id}
                onClick={() => setTypeFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {filteredEntries.length === 0 ? (
            <div className="hoot-empty-strip">
              <p className="hoot-empty-text">
                {trimmedQuery
                  ? `No pantry items matched "${trimmedQuery}".`
                  : "No pantry items match the active filters."}
              </p>
              <div className="hoot-header-actions">
                {(trimmedQuery || categoryFilter !== "all" || typeFilter !== "all") && (
                  <button
                    type="button"
                    className="hoot-btn-ghost"
                    onClick={() => {
                      setSearchQuery("");
                      setCategoryFilter("all");
                      setTypeFilter("all");
                    }}
                  >
                    Clear filters
                  </button>
                )}
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={() =>
                    openAddDialog({
                      name: trimmedQuery || undefined,
                      targetRoute: "pantry",
                    })
                  }
                >
                  {trimmedQuery ? `Add "${trimmedQuery}"` : "+ Add item"}
                </button>
              </div>
            </div>
          ) : (
            <ul className="hoot-stream-list">
              {filteredEntries.map(({ item, pred, conflicts }) => {
                const isSelected = selectedItemId === item.id;
                const inCart = Boolean(inCartSession.entries[item.id]?.checked);
                const typicalPrice = resolveTypicalPrice(item);

                const specParts = [
                  `${item.standardPackUnits} ${item.unit}`,
                  pred.cycleDays > 0 && !item.isOneTime
                    ? `${Math.round(pred.cycleDays)}d cycle`
                    : null,
                ];

                const depletion = depletionFor(item, pred, referenceDate);

                return (
                  <li
                    key={item.id}
                    className={`hoot-stream-row${isSelected ? " is-selected" : ""}`}
                    data-testid={`pantry-row-${item.id}`}
                  >
                    <div className="hoot-stream-primary">
                      <button
                        type="button"
                        className="hoot-stream-select"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedItemId(item.id)}
                      >
                        <div className="hoot-stream-title-line">
                          {item.isOneTime ? (
                            <span className="hoot-tag hoot-tag--neutral">
                              {item.completed || item.purchases.length > 0
                                ? "Completed"
                                : "One-time"}
                            </span>
                          ) : (
                            <span className={getUrgencyTagClass(pred.zone)}>
                              {getUrgencyLabel(pred.zone)}
                            </span>
                          )}
                          <span className="hoot-stream-name">{item.name}</span>
                          {pred.isDeferred && (
                            <span className="hoot-tag hoot-tag--neutral">Snoozed</span>
                          )}
                        </div>
                        <ItemMetaBadges
                          brand={item.productProfile?.brand}
                          aisle={item.aisle ?? item.category}
                          store={item.preferredStore}
                          specs={specParts}
                        />
                        <AllergenBadge conflicts={conflicts} />
                      </button>
                      <DueBar depletion={depletion} />
                    </div>

                    <div className="hoot-stream-timing tabular-nums">
                      <span className="hoot-stream-countdown">
                        {formatCountdown(item, pred)}
                      </span>
                      <span className="hoot-stream-date">
                        {typicalPrice !== undefined
                          ? formatCurrency(typicalPrice)
                          : item.isPaused || item.isOneTime
                            ? "—"
                            : formatShortDate(pred.predictedDate, refYear)}
                      </span>
                    </div>

                    <div className="hoot-stream-actions">
                      <button
                        type="button"
                        className="hoot-btn-ghost"
                        aria-label={`Log purchase for ${item.name}`}
                        onClick={() => logPurchase(item.id)}
                      >
                        Log
                      </button>
                      <button
                        type="button"
                        className={`hoot-btn-ghost${inCart ? " is-active" : ""}`}
                        aria-pressed={inCart}
                        aria-label={
                          inCart
                            ? `In cart — remove ${item.name} from shop cart`
                            : `+ Cart — add ${item.name} to shop cart`
                        }
                        onClick={() => toggleCart(item.id)}
                      >
                        {inCart ? "In cart" : "+ Cart"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <aside className="hoot-split-inspector" aria-label="Item inspector">
        <ItemInspector />
      </aside>
    </section>
  );
}
