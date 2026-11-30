import { useEffect, useMemo, useState } from "react";
import { CatalogRow } from "../components/CatalogRow";
import { ItemInspector } from "../components/ItemInspector";
import { resolveTypicalPrice } from "../domain/pricing";
import { useHootStore } from "../state/useHootStore";

type CatalogTypeFilter = "all" | "staples" | "oneTime" | "paused";
type CatalogSortBy = "name" | "category" | "owner" | "price" | "cycle";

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
  const hay = [
    name,
    category,
    aisle ?? "",
    preferredStore ?? "",
    brand ?? "",
    barcode ?? "",
  ]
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
    upsertItem,
    deleteItem,
    openAddDialog,
  } = useHootStore();

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [memberFilter, setMemberFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<CatalogTypeFilter>("all");
  const [sortBy, setSortBy] = useState<CatalogSortBy>("name");

  const trimmedQuery = searchQuery.trim();
  const hasSelection = Boolean(selectedItemId);

  useEffect(() => {
    if (!hasSelection) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedItemId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasSelection, setSelectedItemId]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const aisle of household.aisleOrder) {
      if (aisle.trim()) set.add(aisle.trim());
    }
    for (const item of items) {
      const value = (item.aisle ?? item.category).trim();
      if (value) set.add(value);
    }
    return Array.from(set);
  }, [household.aisleOrder, items]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of household.members) {
      map.set(member.id, member.name);
    }
    return map;
  }, [household.members]);

  useEffect(() => {
    if (
      memberFilter !== "all" &&
      memberFilter !== "shared" &&
      !memberNameById.has(memberFilter)
    ) {
      setMemberFilter("all");
    }
  }, [memberFilter, memberNameById]);

  const assignedCount = useMemo(
    () =>
      items.filter(
        (item) =>
          item.assignedToMemberId && memberNameById.has(item.assignedToMemberId)
      ).length,
    [items, memberNameById]
  );

  const visibleItems = useMemo(() => {
    const filtered = items.filter((item) => {
      const itemAisle = item.aisle ?? item.category;
      if (categoryFilter !== "all" && itemAisle !== categoryFilter) {
        return false;
      }
      if (memberFilter === "shared" && item.assignedToMemberId) {
        return false;
      }
      if (
        memberFilter !== "all" &&
        memberFilter !== "shared" &&
        item.assignedToMemberId !== memberFilter
      ) {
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
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case "category": {
          const catCmp = (a.aisle ?? a.category).localeCompare(
            b.aisle ?? b.category
          );
          return catCmp !== 0 ? catCmp : a.name.localeCompare(b.name);
        }
        case "owner": {
          const ownerA = a.assignedToMemberId
            ? memberNameById.get(a.assignedToMemberId) ?? "Shared"
            : "Shared";
          const ownerB = b.assignedToMemberId
            ? memberNameById.get(b.assignedToMemberId) ?? "Shared"
            : "Shared";
          if (ownerA !== ownerB) {
            if (ownerA === "Shared") return 1;
            if (ownerB === "Shared") return -1;
            return ownerA.localeCompare(ownerB);
          }
          return a.name.localeCompare(b.name);
        }
        case "price": {
          const priceA = resolveTypicalPrice(a) ?? -1;
          const priceB = resolveTypicalPrice(b) ?? -1;
          if (priceA !== priceB) return priceB - priceA;
          return a.name.localeCompare(b.name);
        }
        case "cycle": {
          const cycleA = a.isOneTime
            ? Number.POSITIVE_INFINITY
            : predictionsById[a.id]?.cycleDays ?? a.baselineDays;
          const cycleB = b.isOneTime
            ? Number.POSITIVE_INFINITY
            : predictionsById[b.id]?.cycleDays ?? b.baselineDays;
          if (cycleA !== cycleB) return cycleA - cycleB;
          return a.name.localeCompare(b.name);
        }
        case "name":
        default: {
          const nameCmp = a.name.localeCompare(b.name);
          return nameCmp !== 0 ? nameCmp : a.id.localeCompare(b.id);
        }
      }
    });

    return sorted;
  }, [
    categoryFilter,
    items,
    memberFilter,
    memberNameById,
    predictionsById,
    sortBy,
    trimmedQuery,
    typeFilter,
  ]);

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

        <div className="hoot-catalog-select-wrap">
          <label htmlFor="catalog-member-select" className="sr-only">
            Filter by member
          </label>
          <select
            id="catalog-member-select"
            className="hoot-select"
            value={memberFilter}
            onChange={(event) => setMemberFilter(event.target.value)}
          >
            <option value="all">All members</option>
            <option value="shared">Shared only</option>
            {household.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </div>

        <div className="hoot-catalog-select-wrap">
          <label htmlFor="catalog-sort-select" className="sr-only">
            Sort catalog
          </label>
          <select
            id="catalog-sort-select"
            className="hoot-select"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as CatalogSortBy)}
          >
            <option value="name">Sort: Name A–Z</option>
            <option value="category">Sort: Category</option>
            <option value="owner">Sort: Member</option>
            <option value="price">Sort: Price high–low</option>
            <option value="cycle">Sort: Cycle</option>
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

      {visibleItems.length === 0 ? (
        <div className="hoot-empty-state">
          <p className="hoot-empty-title">
            {trimmedQuery
              ? `No catalog items matched "${trimmedQuery}".`
              : "No catalog items match the active filters."}
          </p>
          <p className="hoot-empty-body">
            Clear active filters or add a new item directly to your household
            catalog.
          </p>
          <button
            type="button"
            className="hoot-btn-outline"
            onClick={() => {
              setSearchQuery("");
              setCategoryFilter("all");
              setMemberFilter("all");
              setTypeFilter("all");
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="hoot-catalog-table-wrap">
          <table className="hoot-catalog-table" aria-label="Household catalog">
            <colgroup>
              <col className="hoot-col-item" />
              <col className="hoot-col-aisle" />
              <col className="hoot-col-store" />
              <col className="hoot-col-pack" />
              <col className="hoot-col-price" />
              <col className="hoot-col-cycle" />
              <col className="hoot-col-member" />
              <col className="hoot-col-flags" />
              <col className="hoot-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Aisle</th>
                <th scope="col">Store</th>
                <th scope="col">Pack</th>
                <th scope="col">Price</th>
                <th scope="col">Cycle</th>
                <th scope="col">Member</th>
                <th scope="col">Flags</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <CatalogRow
                  key={item.id}
                  item={item}
                  prediction={predictionsById[item.id]}
                  household={household}
                  aisleOptions={categories}
                  isSelected={selectedItemId === item.id}
                  onUpdate={(next) => upsertItem(next)}
                  onInspect={(id) => setSelectedItemId(id)}
                  onDelete={(id) => deleteItem(id)}
                />
              ))}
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
