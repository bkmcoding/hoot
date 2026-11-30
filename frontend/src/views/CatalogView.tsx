import { useMemo, useState } from "react";
import { ItemInspector } from "../components/ItemInspector";
import { useHootStore } from "../state/useHootStore";

type CatalogTypeFilter = "all" | "staples" | "oneTime" | "paused";

function matchesCatalogSearch(
  name: string,
  category: string,
  aisle: string | undefined,
  preferredStore: string | undefined,
  brand: string | undefined,
  barcode: string | undefined,
  query: string
): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const hay = [name, category, aisle ?? "", preferredStore ?? "", brand ?? "", barcode ?? ""]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export function CatalogView() {
  const {
    items,
    predictionsById,
    household,
    selectedItemId,
    setSelectedItemId,
    openAddDialog,
  } = useHootStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<CatalogTypeFilter>("all");

  const trimmedQuery = searchQuery.trim();
  const hasSelection = Boolean(selectedItemId);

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

  const assignedCount = useMemo(
    () => items.filter((item) => Boolean(item.assignedToMemberId)).length,
    [items]
  );

  const filteredItems = useMemo(
    () =>
      items
        .filter((item) => {
          if (categoryFilter !== "all" && item.category !== categoryFilter) {
            return false;
          }
          if (typeFilter === "staples" && (item.isOneTime || item.isPaused)) {
            return false;
          }
          if (typeFilter === "oneTime" && !item.isOneTime) return false;
          if (typeFilter === "paused" && !item.isPaused) return false;
          return matchesCatalogSearch(
            item.name,
            item.category,
            item.aisle,
            item.preferredStore,
            item.productProfile?.brand,
            item.productProfile?.barcode,
            trimmedQuery
          );
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [categoryFilter, items, trimmedQuery, typeFilter]
  );

  return (
    <section aria-labelledby="catalog-heading" className="hoot-catalog">
      <header className="hoot-page-header">
        <div>
          <h1 id="catalog-heading" className="hoot-page-title">
            Catalog
          </h1>
          <p className="hoot-page-subtitle tabular-nums">
            {items.length} household items · {assignedCount} assigned
          </p>
        </div>

        <button
          type="button"
          className="hoot-btn-primary"
          onClick={() => openAddDialog({ targetRoute: "catalog" })}
        >
          + Add item
        </button>
      </header>

      <div className="hoot-catalog-toolbar">
        <div className="hoot-search-wrap">
          <label htmlFor="catalog-search-input" className="sr-only">
            Search Catalog items
          </label>
          <input
            id="catalog-search-input"
            type="search"
            className="hoot-search-input"
            placeholder="Search by name, brand, store, aisle, or barcode..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>

        <div className="hoot-catalog-select-wrap">
          <label htmlFor="catalog-category-select" className="sr-only">
            Filter by category
          </label>
          <select
            id="catalog-category-select"
            className="hoot-select"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        <div className="hoot-filter-group" role="group" aria-label="Item type filter">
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
              className={`hoot-filter-chip${typeFilter === option.id ? " is-active" : ""}`}
              aria-pressed={typeFilter === option.id}
              onClick={() => setTypeFilter(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="hoot-empty-state">
          <p className="hoot-empty-title">No catalog items matched.</p>
        </div>
      ) : (
        <div className="hoot-catalog-table-wrap">
          <table className="hoot-catalog-table" aria-label="Household catalog">
            <tbody>
              {filteredItems.map((item) => {
                const pred = predictionsById[item.id];
                return (
                  <tr key={item.id} data-testid={`catalog-row-${item.id}`}>
                    <td>
                      <button
                        type="button"
                        className="hoot-btn-ghost"
                        onClick={() => setSelectedItemId(item.id)}
                      >
                        {item.name}
                      </button>
                      {pred && <span className="sr-only">{pred.zone}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {hasSelection && (
        <div
          className="hoot-drawer-backdrop"
          onClick={() => setSelectedItemId(null)}
        >
          <div
            className="hoot-catalog-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Inspect catalog item"
            onClick={(event) => event.stopPropagation()}
          >
            <ItemInspector />
          </div>
        </div>
      )}
    </section>
  );
}
