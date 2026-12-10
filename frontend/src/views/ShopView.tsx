import { useEffect, useMemo, useState } from "react";
import { ItemMetaBadges } from "../components/ItemMetaBadges";
import { parseDate } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import {
  buildPullInCandidates,
  buildShopRoster,
  buildSkippedShopItems,
  type ShopRosterItem,
} from "../domain/shoppingRun";
import type { UrgencyZone } from "../domain/types";
import { useHootStore } from "../state/useHootStore";

interface ReceiptLine {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

interface TripReceipt {
  committedCount: number;
  totalSpend: number;
  dateLabel: string;
  store?: string;
  batchName?: string;
  lines: ReceiptLine[];
  undoRevisionAtCommit: number;
}

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`;
}

function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
}

function formatFullDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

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

function getZoneTag(
  zone: UrgencyZone,
  inclusionReason: ShopRosterItem["inclusionReason"]
): { label: string; className: string } {
  if (zone === "overdue") {
    return { label: "Overdue", className: "hoot-tag hoot-tag--overdue" };
  }
  if (zone === "dueSoon") {
    return { label: "Due Soon", className: "hoot-tag hoot-tag--soon" };
  }
  if (inclusionReason === "batch") {
    return { label: "Batch", className: "hoot-tag hoot-tag--watch" };
  }
  if (inclusionReason === "pulled_in") {
    return { label: "Pulled in", className: "hoot-tag hoot-tag--steady" };
  }
  if (zone === "watch") {
    return { label: "Watch", className: "hoot-tag hoot-tag--watch" };
  }
  return { label: "On Track", className: "hoot-tag hoot-tag--steady" };
}

function AllergenBadge({ conflicts }: { conflicts: string[] }) {
  if (conflicts.length === 0) return null;
  return (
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
  );
}

interface InlineCartEditorProps {
  itemId: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  onUpdate: (itemId: string, patch: { quantity?: number; price?: number }) => void;
  onClose: () => void;
}

function InlineCartEditor({
  itemId,
  itemName,
  unit,
  quantity,
  unitPrice,
  onUpdate,
  onClose,
}: InlineCartEditorProps) {
  const [qtyDraft, setQtyDraft] = useState(() => String(quantity));
  const [priceDraft, setPriceDraft] = useState(() => unitPrice.toFixed(2));

  const handleQtyChange = (raw: string) => {
    setQtyDraft(raw);
    const parsed = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(parsed) && parsed > 0) {
      const parsedPrice = Number(priceDraft);
      const currentPrice =
        priceDraft.trim() !== "" && Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? parsedPrice
          : unitPrice;
      onUpdate(itemId, { quantity: parsed, price: currentPrice });
    }
  };

  const handlePriceChange = (raw: string) => {
    setPriceDraft(raw);
    const parsed = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
      const parsedQty = Number(qtyDraft);
      const currentQty =
        qtyDraft.trim() !== "" && Number.isFinite(parsedQty) && parsedQty > 0
          ? parsedQty
          : quantity;
      onUpdate(itemId, { quantity: currentQty, price: parsed });
    }
  };

  return (
    <div className="hoot-shop-editor" data-testid={`shop-editor-${itemId}`}>
      <div className="hoot-shop-editor-field">
        <label className="hoot-label" htmlFor={`shop-qty-${itemId}`}>
          Qty ({unit})
        </label>
        <input
          id={`shop-qty-${itemId}`}
          type="number"
          min="0.25"
          step="any"
          inputMode="decimal"
          className="hoot-input tabular-nums"
          aria-label={`Quantity for ${itemName}`}
          value={qtyDraft}
          onChange={(event) => handleQtyChange(event.target.value)}
        />
      </div>

      <div className="hoot-shop-editor-field">
        <label className="hoot-label" htmlFor={`shop-price-${itemId}`}>
          Unit price ($)
        </label>
        <input
          id={`shop-price-${itemId}`}
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          className="hoot-input tabular-nums"
          aria-label={`Unit price for ${itemName}`}
          value={priceDraft}
          onChange={(event) => handlePriceChange(event.target.value)}
        />
      </div>

      <button type="button" className="hoot-btn-ghost" onClick={onClose}>
        Done
      </button>
    </div>
  );
}

interface ShopRowProps {
  entry: ShopRosterItem;
  conflicts: string[];
  isEditing: boolean;
  onToggleCart: (itemId: string) => void;
  onToggleEdit: (itemId: string) => void;
  onUpdateCartEntry: (
    itemId: string,
    patch: { quantity?: number; price?: number }
  ) => void;
  onSkip: (itemId: string) => void;
}

function ShopItemRow({
  entry,
  conflicts,
  isEditing,
  onToggleCart,
  onToggleEdit,
  onUpdateCartEntry,
  onSkip,
}: ShopRowProps) {
  const { item, prediction, inclusionReason, isStaged, quantity, unitPrice, lineTotal } =
    entry;
  const tag = getZoneTag(prediction.zone, inclusionReason);

  const specParts = [
    `${formatQuantity(quantity)} ${item.unit}`,
    unitPrice > 0 ? `${formatCurrency(unitPrice)} / ${item.unit}` : null,
  ];

  return (
    <li
      className={`hoot-shop-row${isStaged ? " is-staged" : ""}`}
      data-testid={`shop-row-${item.id}`}
    >
      <div className="hoot-shop-row-main">
        <label className="hoot-shop-check-hit">
          <input
            type="checkbox"
            className="hoot-shop-checkbox"
            checked={isStaged}
            aria-label={`Stage ${item.name} in cart`}
            onChange={() => onToggleCart(item.id)}
          />
          <span className="hoot-shop-check-box" aria-hidden="true">
            {isStaged && (
              <svg viewBox="0 0 14 14" fill="none" className="hoot-shop-check-icon">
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

        <div className="hoot-shop-info">
          <div className="hoot-stream-title-line">
            <span className={tag.className}>{tag.label}</span>
            <span className="hoot-shop-name">{item.name}</span>
            {item.isOneTime && <span className="hoot-tag hoot-tag--neutral">One-time</span>}
          </div>
          <ItemMetaBadges store={item.preferredStore} specs={specParts} />
          <AllergenBadge conflicts={conflicts} />
        </div>

        <div className="hoot-shop-total tabular-nums">
          <span className="hoot-shop-line-total">{formatCurrency(lineTotal)}</span>
          <span className="hoot-shop-qty-caption">
            {formatQuantity(quantity)} {item.unit}
          </span>
        </div>

        <div className="hoot-shop-actions">
          <button
            type="button"
            className={`hoot-btn-ghost${isEditing ? " is-active" : ""}`}
            aria-expanded={isEditing}
            aria-label={`Edit quantity and price for ${item.name}`}
            onClick={() => onToggleEdit(item.id)}
          >
            Edit
          </button>
          <button
            type="button"
            className="hoot-btn-ghost"
            aria-label={`Skip ${item.name} for this trip`}
            onClick={() => onSkip(item.id)}
          >
            Skip
          </button>
        </div>
      </div>

      {isEditing && (
        <InlineCartEditor
          itemId={item.id}
          itemName={item.name}
          unit={item.unit}
          quantity={quantity}
          unitPrice={unitPrice}
          onUpdate={onUpdateCartEntry}
          onClose={() => onToggleEdit(item.id)}
        />
      )}
    </li>
  );
}

export function ShopView() {
  const {
    items,
    household,
    inCartSession,
    tripBatches,
    referenceDate,
    undoRevision,
    toggleCart,
    updateCartEntry,
    skipItemForTrip,
    pullItemIntoTrip,
    commitTrip,
    discardTrip,
    setActiveBatch,
    setActiveRoute,
  } = useHootStore();

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [skippedExpanded, setSkippedExpanded] = useState(false);
  const [pullInExpanded, setPullInExpanded] = useState(false);
  const [pullInQuery, setPullInQuery] = useState("");
  const [receipt, setReceipt] = useState<TripReceipt | null>(null);

  useEffect(() => {
    if (receipt && undoRevision !== receipt.undoRevisionAtCommit) {
      setReceipt(null);
    }
  }, [receipt, undoRevision]);

  const activeReceipt =
    receipt && receipt.undoRevisionAtCommit === undoRevision ? receipt : null;

  const refYear = referenceDate.getFullYear();

  const activeBatch = useMemo(
    () =>
      tripBatches.find(
        (batch) => batch.id === inCartSession.activeTripBatchId && !batch.completedAt
      ) ?? null,
    [tripBatches, inCartSession.activeTripBatchId]
  );

  const rosterGroups = useMemo(
    () =>
      buildShopRoster(items, household, inCartSession, activeBatch, referenceDate),
    [items, household, inCartSession, activeBatch, referenceDate]
  );

  const skippedItems = useMemo(
    () =>
      buildSkippedShopItems(
        items,
        household,
        inCartSession,
        activeBatch,
        referenceDate
      ),
    [items, household, inCartSession, activeBatch, referenceDate]
  );

  const pullInCandidates = useMemo(
    () =>
      buildPullInCandidates(
        items,
        household,
        inCartSession,
        activeBatch,
        referenceDate
      ),
    [items, household, inCartSession, activeBatch, referenceDate]
  );

  const filteredPullInCandidates = useMemo(() => {
    const q = pullInQuery.trim().toLowerCase();
    if (!q) return pullInCandidates;
    return pullInCandidates.filter((candidate) => {
      const hay = [
        candidate.item.name,
        candidate.aisle,
        candidate.item.preferredStore ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [pullInCandidates, pullInQuery]);

  const { stagedCount, totalRosterCount, stagedSubtotal, estimatedTotal } = useMemo(() => {
    let staged = 0;
    let total = 0;
    let stagedSum = 0;
    let fullSum = 0;

    for (const group of rosterGroups) {
      for (const entry of group.items) {
        total += 1;
        fullSum += entry.lineTotal;
        if (entry.isStaged) {
          staged += 1;
          stagedSum += entry.lineTotal;
        }
      }
    }

    return {
      stagedCount: staged,
      totalRosterCount: total,
      stagedSubtotal: Math.round(stagedSum * 100) / 100,
      estimatedTotal: Math.round(fullSum * 100) / 100,
    };
  }, [rosterGroups]);

  const hasSessionActivity =
    stagedCount > 0 ||
    skippedItems.length > 0 ||
    inCartSession.pulledInItemIds.length > 0 ||
    Object.keys(inCartSession.entries).length > 0;

  const handleToggleEdit = (itemId: string) => {
    setEditingItemId((prev) => (prev === itemId ? null : itemId));
  };

  const handleSkipItem = (itemId: string) => {
    if (editingItemId === itemId) {
      setEditingItemId(null);
    }
    skipItemForTrip(itemId);
  };

  const handleFinishTrip = () => {
    if (stagedCount === 0) return;

    const stagedLines: ReceiptLine[] = [];
    for (const group of rosterGroups) {
      for (const entry of group.items) {
        if (!entry.isStaged) continue;
        stagedLines.push({
          id: entry.item.id,
          name: entry.item.name,
          quantity: entry.quantity,
          unit: entry.item.unit,
          unitPrice: entry.unitPrice,
          lineTotal: entry.lineTotal,
        });
      }
    }

    const tripStore = activeBatch?.store ?? inCartSession.store;
    const result = commitTrip(tripStore ? { store: tripStore } : {});
    if (result.committedCount === 0) return;

    setEditingItemId(null);
    setSkippedExpanded(false);
    setPullInExpanded(false);
    setReceipt({
      committedCount: result.committedCount,
      totalSpend: result.totalSpend,
      dateLabel: formatFullDate(referenceDate),
      store: tripStore,
      batchName: activeBatch?.name,
      lines: stagedLines,
      undoRevisionAtCommit: undoRevision,
    });
  };

  const handleDiscardRun = () => {
    setEditingItemId(null);
    discardTrip();
  };

  if (activeReceipt) {
    return (
      <section
        className="hoot-shop"
        aria-labelledby="view-heading"
        data-testid="shop-trip-receipt"
      >
        <header className="hoot-view-header">
          <div>
            <h1 id="view-heading" className="hoot-view-title">
              Trip complete
            </h1>
            <p className="hoot-view-subtitle">
              Logged{" "}
              <span className="tabular-nums">
                {activeReceipt.committedCount} item
                {activeReceipt.committedCount === 1 ? "" : "s"}
              </span>{" "}
              on {activeReceipt.dateLabel}
              {activeReceipt.store ? ` · ${activeReceipt.store}` : ""}
            </p>
          </div>

          <div className="hoot-header-actions">
            <button
              type="button"
              className="hoot-btn-ghost"
              onClick={() => setReceipt(null)}
            >
              New shop run
            </button>
            <button
              type="button"
              className="hoot-btn-primary"
              onClick={() => {
                setReceipt(null);
                setActiveRoute("today");
              }}
            >
              Back to Today
            </button>
          </div>
        </header>

        <div className="hoot-metrics-strip tabular-nums">
          <div className="hoot-metric-cell">
            <span className="hoot-metric-label">Items logged</span>
            <span className="hoot-metric-value">{activeReceipt.committedCount}</span>
          </div>
          <div className="hoot-metric-cell">
            <span className="hoot-metric-label">Total spend</span>
            <span className="hoot-metric-value">
              {formatCurrency(activeReceipt.totalSpend)}
            </span>
          </div>
          <div className="hoot-metric-cell">
            <span className="hoot-metric-label">Trip date</span>
            <span className="hoot-metric-value">{activeReceipt.dateLabel}</span>
          </div>
        </div>

        <div className="hoot-stream-group" aria-labelledby="receipt-items-heading">
          <div className="hoot-group-header">
            <h2 id="receipt-items-heading" className="hoot-group-title">
              Receipt summary
            </h2>
            <span className="hoot-group-count tabular-nums">
              {formatCurrency(activeReceipt.totalSpend)}
            </span>
          </div>
          <ul className="hoot-receipt-list">
            {activeReceipt.lines.map((line) => (
              <li key={line.id} className="hoot-receipt-row">
                <span className="hoot-receipt-name">{line.name}</span>
                <span className="hoot-receipt-qty tabular-nums">
                  {formatQuantity(line.quantity)} {line.unit}
                </span>
                <span className="hoot-receipt-price tabular-nums">
                  {formatCurrency(line.lineTotal)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    );
  }

  return (
    <section className="hoot-shop" aria-labelledby="view-heading">
      <header className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            Shop
          </h1>
          <p className="hoot-view-subtitle">
            <span className="tabular-nums">{stagedCount}</span> in cart ·{" "}
            <span className="tabular-nums">{totalRosterCount}</span> on list
          </p>
        </div>

        <div className="hoot-header-actions">
          {hasSessionActivity && (
            <button
              type="button"
              className="hoot-btn-ghost"
              onClick={handleDiscardRun}
            >
              Discard run
            </button>
          )}
          <button
            type="button"
            className="hoot-btn-primary"
            disabled={stagedCount === 0}
            onClick={handleFinishTrip}
          >
            {stagedCount > 0 ? `Finish trip (${stagedCount})` : "Finish trip"}
          </button>
        </div>
      </header>

      <div className="hoot-metrics-strip tabular-nums" data-testid="shop-summary-strip">
        <div className="hoot-metric-cell">
          <span className="hoot-metric-label">Staged in cart</span>
          <span className="hoot-metric-value">
            {stagedCount} / {totalRosterCount}
          </span>
        </div>
        <div className="hoot-metric-cell">
          <span className="hoot-metric-label">Cart subtotal</span>
          <span className="hoot-metric-value">{formatCurrency(stagedSubtotal)}</span>
        </div>
        <div className="hoot-metric-cell">
          <span className="hoot-metric-label">List estimate</span>
          <span className="hoot-metric-value">{formatCurrency(estimatedTotal)}</span>
        </div>
      </div>

      {activeBatch && (
        <div className="hoot-shop-batch-banner">
          <div className="hoot-inline-note">
            Staged trip batch: <strong>{activeBatch.name}</strong>
            {activeBatch.store ? ` · ${activeBatch.store}` : ""}
            {activeBatch.targetDate
              ? ` · Target ${formatShortDate(activeBatch.targetDate, refYear)}`
              : ""}
          </div>
          <button
            type="button"
            className="hoot-btn-ghost"
            onClick={() => setActiveBatch(null)}
          >
            Clear batch
          </button>
        </div>
      )}

      {rosterGroups.length === 0 ? (
        <div className="hoot-empty-strip">
          <p className="hoot-empty-text">
            No due or staged items in this shopping run right now.
          </p>
          <div className="hoot-header-actions">
            {pullInCandidates.length > 0 && (
              <button
                type="button"
                className="hoot-btn-outline"
                onClick={() => setPullInExpanded(true)}
              >
                Pull in items
              </button>
            )}
            <button
              type="button"
              className="hoot-btn-ghost"
              onClick={() => setActiveRoute("today")}
            >
              Back to Today
            </button>
          </div>
        </div>
      ) : (
        <div className="hoot-shop-aisles">
          {rosterGroups.map((group) => {
            const headingId = `shop-aisle-${group.aisle
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")}`;
            return (
              <div
                key={group.aisle}
                className="hoot-stream-group"
                aria-labelledby={headingId}
              >
                <div className="hoot-group-header">
                  <h2 id={headingId} className="hoot-group-title">
                    {group.aisle}
                  </h2>
                  <span className="hoot-group-count tabular-nums">
                    {group.stagedCount}/{group.totalCount}
                  </span>
                </div>
                <ul className="hoot-stream-list">
                  {group.items.map((entry) => (
                    <ShopItemRow
                      key={entry.item.id}
                      entry={entry}
                      conflicts={getAllergenConflicts(
                        entry.item,
                        household.restrictedAllergens
                      )}
                      isEditing={editingItemId === entry.item.id}
                      onToggleCart={toggleCart}
                      onToggleEdit={handleToggleEdit}
                      onUpdateCartEntry={updateCartEntry}
                      onSkip={handleSkipItem}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {skippedItems.length > 0 && (
        <div className="hoot-stream-group hoot-stream-group--quiet">
          <button
            type="button"
            className="hoot-collapse-toggle"
            aria-expanded={skippedExpanded}
            onClick={() => setSkippedExpanded((prev) => !prev)}
          >
            <span className="hoot-group-title">
              Skipped for this trip (
              <span className="tabular-nums">{skippedItems.length}</span>)
            </span>
            <span className="hoot-collapse-hint">
              {skippedExpanded ? "Hide" : "Show"}
            </span>
          </button>

          {skippedExpanded && (
            <ul className="hoot-stream-list">
              {skippedItems.map((entry) => {
                const tag = getZoneTag(entry.prediction.zone, entry.inclusionReason);
                return (
                  <li
                    key={entry.item.id}
                    className="hoot-shop-subrow"
                    data-testid={`shop-skipped-${entry.item.id}`}
                  >
                    <div className="hoot-shop-info">
                      <div className="hoot-stream-title-line">
                        <span className={tag.className}>{tag.label}</span>
                        <span className="hoot-stream-name">{entry.item.name}</span>
                      </div>
                      <ItemMetaBadges
                        aisle={entry.aisle}
                        store={entry.item.preferredStore}
                        specs={[`${formatQuantity(entry.quantity)} ${entry.item.unit}`]}
                      />
                    </div>
                    <button
                      type="button"
                      className="hoot-btn-ghost"
                      aria-label={`Unskip ${entry.item.name}`}
                      onClick={() => skipItemForTrip(entry.item.id)}
                    >
                      Unskip
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {pullInCandidates.length > 0 && (
        <div className="hoot-stream-group hoot-stream-group--quiet">
          <button
            type="button"
            className="hoot-collapse-toggle"
            aria-expanded={pullInExpanded}
            onClick={() => setPullInExpanded((prev) => !prev)}
          >
            <span className="hoot-group-title">
              Pull in on-track items (
              <span className="tabular-nums">{pullInCandidates.length}</span>)
            </span>
            <span className="hoot-collapse-hint">
              {pullInExpanded ? "Hide" : "Show"}
            </span>
          </button>

          {pullInExpanded && (
            <div className="hoot-pullin-panel">
              <div className="hoot-search-wrap">
                <label htmlFor="shop-pullin-search" className="sr-only">
                  Filter on-track items to pull in
                </label>
                <input
                  id="shop-pullin-search"
                  type="search"
                  className="hoot-input"
                  placeholder="Filter on-track items..."
                  value={pullInQuery}
                  onChange={(event) => setPullInQuery(event.target.value)}
                />
              </div>

              <ul className="hoot-stream-list">
                {filteredPullInCandidates.map((candidate) => {
                  const tag = getZoneTag(candidate.prediction.zone, "due");
                  const conflicts = getAllergenConflicts(
                    candidate.item,
                    household.restrictedAllergens
                  );
                  return (
                    <li
                      key={candidate.item.id}
                      className="hoot-shop-subrow"
                      data-testid={`shop-pullin-${candidate.item.id}`}
                    >
                      <div className="hoot-shop-info">
                        <div className="hoot-stream-title-line">
                          <span className={tag.className}>{tag.label}</span>
                          <span className="hoot-stream-name">
                            {candidate.item.name}
                          </span>
                        </div>
                        <ItemMetaBadges
                          aisle={candidate.aisle}
                          store={candidate.item.preferredStore}
                          specs={[
                            `Due ${formatShortDate(candidate.prediction.predictedDate, refYear)}`,
                          ]}
                        />
                        <AllergenBadge conflicts={conflicts} />
                      </div>
                      <button
                        type="button"
                        className="hoot-btn-ghost"
                        aria-label={`Pull in — pull ${candidate.item.name} into trip`}
                        onClick={() => pullItemIntoTrip(candidate.item.id)}
                      >
                        Pull in
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
