import { useEffect, useMemo, useState, type FormEvent } from "react";
import { parseDate } from "../domain/prediction";
import { resolveTypicalPrice } from "../domain/pricing";
import {
  fetchCatalogProduct,
  getAllergenConflicts,
  saveCatalogProduct,
} from "../domain/productLookup";
import type {
  Item,
  PredictionResult,
  ProductProfile,
  Purchase,
  UrgencyZone,
} from "../domain/types";
import { getActiveHouseholdId, getApiBaseUrl } from "../state/syncClient";
import { useHootStore } from "../state/useHootStore";
import { HorizonLane } from "./HorizonLane";
import { ItemMetaBadges } from "./ItemMetaBadges";
import { RhythmTrack } from "./RhythmTrack";

type InspectorTab = "rhythm" | "nutrition";

export function formatShortDate(iso: string, refYear: number): string {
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

export function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function formatCountdown(item: Item, pred: PredictionResult): string {
  if (item.isPaused) {
    return "Paused";
  }
  if (item.isOneTime && item.purchases.length === 0 && !pred.isDeferred) {
    return "One-time";
  }
  if (item.isOneTime && (item.completed || item.purchases.length > 0)) {
    return "Completed";
  }
  if (pred.daysRemaining < 0) {
    return `${Math.abs(pred.daysRemaining)}d overdue`;
  }
  if (pred.daysRemaining === 0) {
    return "Due today";
  }
  return `In ${pred.daysRemaining}d`;
}

export function getUrgencyLabel(zone: UrgencyZone): string {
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

export function getUrgencyTagClass(zone: UrgencyZone): string {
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

export function AllergenBadge({
  conflicts,
  prefix = "Allergen",
}: {
  conflicts: string[];
  prefix?: string;
}) {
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
      <span>
        {prefix}: {conflicts.join(", ")}
      </span>
    </div>
  );
}

function formatConfidenceLabel(pred: PredictionResult, item: Item): string {
  if (item.isPaused) return "Paused";
  if (item.isOneTime) return "One-time";
  switch (pred.confidence) {
    case "high":
      return "High";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
  }
}

function formatModelBasis(pred: PredictionResult, item: Item): string {
  if (item.isPaused) return "Tracking paused";
  if (item.isOneTime) {
    return item.completed || item.purchases.length > 0
      ? "One-time item completed"
      : "One-time need";
  }
  switch (pred.modelBasis) {
    case "learned":
      return `Learned from ${pred.validPurchaseCount} purchases`;
    case "custom_cycle":
      return `Custom ${Math.round(pred.cycleDays)}d cycle lock`;
    case "cold_start":
      return item.scalesWithHousehold
        ? `Baseline scaled ×${pred.householdMultiplier} household`
        : "Cold-start baseline";
    case "paused":
      return "Tracking paused";
    case "one_time":
      return "One-time need";
  }
}

export { resolveTypicalPrice };

interface PurchaseRowEditorProps {
  purchase: Purchase;
  unit: string;
  onSave: (patch: Partial<Purchase>) => void;
  onCancel: () => void;
}

function PurchaseRowEditor({
  purchase,
  unit,
  onSave,
  onCancel,
}: PurchaseRowEditorProps) {
  const [dateDraft, setDateDraft] = useState(purchase.date);
  const [qtyDraft, setQtyDraft] = useState(String(purchase.quantity));
  const [priceDraft, setPriceDraft] = useState(
    purchase.price !== undefined ? purchase.price.toFixed(2) : ""
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsedQty = Number(qtyDraft);
    const safeQty =
      Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : purchase.quantity;
    const parsedPrice = Number(priceDraft);
    const safePrice =
      priceDraft.trim() !== "" && Number.isFinite(parsedPrice) && parsedPrice >= 0
        ? Math.round(parsedPrice * 100) / 100
        : undefined;

    onSave({
      date: dateDraft.trim() || purchase.date,
      quantity: safeQty,
      price: safePrice,
    });
  };

  return (
    <form className="hoot-purchase-editor" onSubmit={handleSubmit}>
      <div className="hoot-purchase-editor-grid">
        <div className="hoot-field">
          <label className="hoot-label" htmlFor={`pur-date-${purchase.id}`}>
            Date
          </label>
          <input
            id={`pur-date-${purchase.id}`}
            type="date"
            className="hoot-input tabular-nums"
            value={dateDraft}
            onChange={(event) => setDateDraft(event.target.value)}
          />
        </div>

        <div className="hoot-field">
          <label className="hoot-label" htmlFor={`pur-qty-${purchase.id}`}>
            Qty ({unit})
          </label>
          <input
            id={`pur-qty-${purchase.id}`}
            type="number"
            min="0.25"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={qtyDraft}
            onChange={(event) => setQtyDraft(event.target.value)}
          />
        </div>

        <div className="hoot-field">
          <label className="hoot-label" htmlFor={`pur-price-${purchase.id}`}>
            Price ($)
          </label>
          <input
            id={`pur-price-${purchase.id}`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            placeholder="0.00"
            value={priceDraft}
            onChange={(event) => setPriceDraft(event.target.value)}
          />
        </div>
      </div>

      <div className="hoot-purchase-editor-actions">
        <button type="button" className="hoot-btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="hoot-btn-outline">
          Save
        </button>
      </div>
    </form>
  );
}

const NUTRI_SCORES = ["A", "B", "C", "D", "E"] as const;
const NOVA_GROUPS = ["1", "2", "3", "4"] as const;

interface ProductProfileEditorProps {
  name: string;
  profile: ProductProfile;
  isSaving: boolean;
  onSave: (name: string, profile: ProductProfile) => void;
  onCancel: () => void;
}

/** Edits the stored catalog row for this item's barcode. */
function ProductProfileEditor({
  name,
  profile,
  isSaving,
  onSave,
  onCancel,
}: ProductProfileEditorProps) {
  const nutrition = profile.nutrition;
  const [nameDraft, setNameDraft] = useState(name);
  const [brandDraft, setBrandDraft] = useState(profile.brand ?? "");
  const [packAmount, setPackAmount] = useState(
    profile.packSize ? String(profile.packSize.amount) : ""
  );
  const [packUnit, setPackUnit] = useState(profile.packSize?.unit ?? "");
  const [servings, setServings] = useState(
    profile.packSize?.servings !== undefined ? String(profile.packSize.servings) : ""
  );
  const [nutriScore, setNutriScore] = useState(nutrition?.nutriScore ?? "");
  const [nova, setNova] = useState(
    nutrition?.novaGroup !== undefined ? String(nutrition.novaGroup) : ""
  );
  const numberText = (value: number | undefined) =>
    value !== undefined ? String(value) : "";
  const [calories, setCalories] = useState(numberText(nutrition?.caloriesPerServing));
  const [protein, setProtein] = useState(numberText(nutrition?.proteinG));
  const [sugar, setSugar] = useState(numberText(nutrition?.sugarG));
  const [fiber, setFiber] = useState(numberText(nutrition?.fiberG));
  const [sodium, setSodium] = useState(numberText(nutrition?.sodiumMg));
  const [allergens, setAllergens] = useState(
    nutrition?.allergens && nutrition.allergens.length > 0
      ? nutrition.allergens.join(", ")
      : ""
  );
  const [ingredients, setIngredients] = useState(nutrition?.ingredientsSummary ?? "");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = nameDraft.trim();
    if (!trimmedName) return;

    const num = (raw: string): number | undefined => {
      const parsed = Number(raw);
      return raw.trim() !== "" && Number.isFinite(parsed) && parsed >= 0
        ? parsed
        : undefined;
    };

    const amount = num(packAmount);
    const novaText = nova as (typeof NOVA_GROUPS)[number];

    onSave(trimmedName, {
      barcode: profile.barcode,
      brand: brandDraft.trim() || undefined,
      packSize:
        amount !== undefined
          ? {
              amount,
              unit: packUnit.trim() || "unit",
              servings: num(servings),
            }
          : undefined,
      nutrition: {
        nutriScore: NUTRI_SCORES.includes(nutriScore as (typeof NUTRI_SCORES)[number])
          ? (nutriScore as (typeof NUTRI_SCORES)[number])
          : undefined,
        novaGroup: NOVA_GROUPS.includes(novaText) ? (Number(novaText) as 1 | 2 | 3 | 4) : undefined,
        allergens: allergens
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
        ingredientsSummary: ingredients.trim() || undefined,
        caloriesPerServing: num(calories),
        proteinG: num(protein),
        sugarG: num(sugar),
        fiberG: num(fiber),
        sodiumMg: num(sodium),
      },
    });
  };

  return (
    <form className="hoot-purchase-editor" onSubmit={handleSubmit}>
      <div className="hoot-form-grid">
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-catalog-name">
            Product name
          </label>
          <input
            id="product-catalog-name"
            className="hoot-input"
            maxLength={160}
            required
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-brand">
            Brand
          </label>
          <input
            id="product-brand"
            className="hoot-input"
            maxLength={120}
            value={brandDraft}
            onChange={(event) => setBrandDraft(event.target.value)}
          />
        </div>
      </div>

      <div className="hoot-purchase-editor-grid">
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-pack-amount">
            Pack amount
          </label>
          <input
            id="product-pack-amount"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={packAmount}
            onChange={(event) => setPackAmount(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-pack-unit">
            Pack unit
          </label>
          <input
            id="product-pack-unit"
            className="hoot-input"
            value={packUnit}
            onChange={(event) => setPackUnit(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-servings">
            Servings
          </label>
          <input
            id="product-servings"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            className="hoot-input tabular-nums"
            value={servings}
            onChange={(event) => setServings(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-nutriscore">
            Nutri-Score
          </label>
          <select
            id="product-nutriscore"
            className="hoot-select"
            value={nutriScore}
            onChange={(event) => setNutriScore(event.target.value)}
          >
            <option value="">—</option>
            {NUTRI_SCORES.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-nova">
            NOVA group
          </label>
          <select
            id="product-nova"
            className="hoot-select"
            value={nova}
            onChange={(event) => setNova(event.target.value)}
          >
            <option value="">—</option>
            {NOVA_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="hoot-purchase-editor-grid">
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-calories">
            Calories (kcal)
          </label>
          <input
            id="product-calories"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={calories}
            onChange={(event) => setCalories(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-protein">
            Protein (g)
          </label>
          <input
            id="product-protein"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={protein}
            onChange={(event) => setProtein(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-sugar">
            Sugar (g)
          </label>
          <input
            id="product-sugar"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={sugar}
            onChange={(event) => setSugar(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-fiber">
            Fiber (g)
          </label>
          <input
            id="product-fiber"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={fiber}
            onChange={(event) => setFiber(event.target.value)}
          />
        </div>
        <div className="hoot-field">
          <label className="hoot-label" htmlFor="product-sodium">
            Sodium (mg)
          </label>
          <input
            id="product-sodium"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            className="hoot-input tabular-nums"
            value={sodium}
            onChange={(event) => setSodium(event.target.value)}
          />
        </div>
      </div>

      <div className="hoot-field">
        <label className="hoot-label" htmlFor="product-allergens">
          Declared allergens (comma separated)
        </label>
        <input
          id="product-allergens"
          className="hoot-input"
          value={allergens}
          onChange={(event) => setAllergens(event.target.value)}
        />
      </div>

      <div className="hoot-field">
        <label className="hoot-label" htmlFor="product-ingredients">
          Ingredients
        </label>
        <input
          id="product-ingredients"
          className="hoot-input"
          value={ingredients}
          onChange={(event) => setIngredients(event.target.value)}
        />
      </div>

      <div className="hoot-purchase-editor-actions">
        <button
          type="button"
          className="hoot-btn-ghost"
          onClick={onCancel}
          disabled={isSaving}
        >
          Cancel
        </button>
        <button type="submit" className="hoot-btn-outline" disabled={isSaving}>
          {isSaving ? "Saving…" : "Save product"}
        </button>
      </div>
    </form>
  );
}

export interface ItemInspectorProps {
  item?: Item | null;
  onClose?: () => void;
}

export function ItemInspector({
  item: itemOverride,
  onClose,
}: ItemInspectorProps = {}) {
  const {
    items,
    household,
    predictionsById,
    inCartSession,
    referenceDate,
    selectedItemId,
    setSelectedItemId,
    logPurchase,
    snoozeItem,
    toggleCart,
    upsertItem,
    refreshProductProfile,
    deleteItem,
    toggleOutlierPurchase,
    updatePurchase,
    updateSettings,
  } = useHootStore();

  const [activeTab, setActiveTab] = useState<InspectorTab>("rhythm");
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [productDraft, setProductDraft] = useState<{
    name: string;
    profile: ProductProfile;
  } | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productError, setProductError] = useState<string | null>(null);
  const [productSaved, setProductSaved] = useState(false);

  const selectedItem = useMemo(
    () =>
      itemOverride !== undefined
        ? itemOverride
        : items.find((item) => item.id === selectedItemId) ?? null,
    [itemOverride, items, selectedItemId]
  );

  const resolvedItemId = selectedItem?.id ?? null;

  useEffect(() => {
    setEditingPurchaseId(null);
    setConfirmingDelete(false);
    setProductDraft(null);
    setProductError(null);
    setProductSaved(false);
  }, [resolvedItemId]);

  if (!selectedItem) {
    return null;
  }

  const prediction = predictionsById[selectedItem.id];
  if (!prediction) {
    return null;
  }

  const handleClose = onClose ?? (() => setSelectedItemId(null));
  const refYear = referenceDate.getFullYear();
  const conflicts = getAllergenConflicts(
    selectedItem,
    household.restrictedAllergens
  );
  const inCart = Boolean(inCartSession.entries[selectedItem.id]?.checked);
  const typicalPrice = resolveTypicalPrice(selectedItem);

  const startProductEdit = async () => {
    const barcode = selectedItem.productProfile?.barcode;
    if (!barcode) return;
    setProductError(null);
    setProductSaved(false);
    const stored = await fetchCatalogProduct(getApiBaseUrl(), barcode, getActiveHouseholdId());
    if (!stored) {
      setProductError(
        "Could not read this product from the catalog. Check that the API is running, then try again."
      );
      return;
    }
    setProductDraft(stored);
  };

  const handleSaveProduct = async (nextName: string, nextProfile: ProductProfile) => {
    const barcode = nextProfile.barcode;
    if (!barcode) {
      setProductError("This item has no barcode, so there is no catalog row to save.");
      return;
    }
    setSavingProduct(true);
    setProductError(null);
    const saved = await saveCatalogProduct(
      getApiBaseUrl(),
      barcode,
      {
        name: nextName,
        profile: nextProfile,
      },
      getActiveHouseholdId()
    );
    setSavingProduct(false);
    if (!saved) {
      setProductError(
        "Could not save the product. Check that the API is running, then try again."
      );
      return;
    }
    // The API already refreshed every item that copied this barcode; do the same here.
    refreshProductProfile(barcode, nextProfile);
    setProductDraft(null);
    setProductSaved(true);
  };

  const sortedPurchases = [...selectedItem.purchases].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  const profile = selectedItem.productProfile;
  const nutrition = profile?.nutrition;
  const packSizeLabel = profile?.packSize
    ? `${profile.packSize.amount} ${profile.packSize.unit}${
        profile.packSize.servings ? ` (${profile.packSize.servings} servings)` : ""
      }`
    : "—";

  return (
    <div className="hoot-inspector" data-testid="item-inspector">
      <div className="hoot-inspector-topbar">
        <button
          type="button"
          className="hoot-btn-ghost hoot-inspector-back"
          onClick={handleClose}
        >
          ← Back
        </button>
      </div>

      <header className="hoot-inspector-header">
        <div className="hoot-inspector-header-top">
          <div className="hoot-stream-title-line">
            <span className={getUrgencyTagClass(prediction.zone)}>
              {getUrgencyLabel(prediction.zone)}
            </span>
            {prediction.isDeferred && (
              <span className="hoot-tag hoot-tag--neutral">Snoozed</span>
            )}
            {selectedItem.isOneTime && (
              <span className="hoot-tag hoot-tag--neutral">One-time</span>
            )}
          </div>
          <button
            type="button"
            className="hoot-inspector-close"
            aria-label="Close inspector"
            onClick={handleClose}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M4 4L12 12M12 4L4 12"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <h2 className="hoot-inspector-title">{selectedItem.name}</h2>
        {(() => {
          const assignedMember = selectedItem.assignedToMemberId
            ? household.members.find(
                (m) => m.id === selectedItem.assignedToMemberId
              )
            : undefined;
          return (
            <ItemMetaBadges
              brand={profile?.brand}
              aisle={selectedItem.aisle ?? selectedItem.category}
              store={selectedItem.preferredStore}
              member={assignedMember?.name}
              memberAvatarUrl={assignedMember?.avatarUrl}
              memberAvatarPreset={assignedMember?.avatarPreset}
              specs={[`${selectedItem.standardPackUnits} ${selectedItem.unit}`]}
            />
          );
        })()}
      </header>

      <div className="hoot-inspector-actions">
        <button
          type="button"
          className="hoot-btn-primary"
          onClick={() => logPurchase(selectedItem.id)}
        >
          Log purchase
        </button>
        <details className="hoot-inspector-menu">
          <summary
            className="hoot-inspector-menu-trigger"
            aria-label="More item actions"
          >
            <span>Actions</span>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path
                d="M3 4.5L6 7.5L9 4.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </summary>
          <div className="hoot-row-menu-popover hoot-inspector-menu-popover">
            <button
              type="button"
              className="hoot-row-menu-item"
              aria-pressed={inCart}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                toggleCart(selectedItem.id);
              }}
            >
              <span>{inCart ? "Remove from cart" : "Add to Shop cart"}</span>
            </button>
            <button
              type="button"
              className="hoot-row-menu-item"
              disabled={Boolean(selectedItem.isPaused)}
              onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                snoozeItem(selectedItem.id, 3);
              }}
            >
              <span>Snooze +3d</span>
            </button>
          </div>
        </details>
      </div>

      <div className="hoot-tablist" role="tablist" aria-label="Inspector sections">
        <button
          type="button"
          role="tab"
          id="inspector-tab-rhythm"
          aria-controls="inspector-panel-rhythm"
          aria-selected={activeTab === "rhythm"}
          className={`hoot-tab-btn${activeTab === "rhythm" ? " is-active" : ""}`}
          onClick={() => setActiveTab("rhythm")}
        >
          Rhythm &amp; Prediction
        </button>
        <button
          type="button"
          role="tab"
          id="inspector-tab-nutrition"
          aria-controls="inspector-panel-nutrition"
          aria-selected={activeTab === "nutrition"}
          className={`hoot-tab-btn${activeTab === "nutrition" ? " is-active" : ""}`}
          onClick={() => setActiveTab("nutrition")}
        >
          Product &amp; Nutrition
        </button>
      </div>

      {activeTab === "rhythm" ? (
        <div
          role="tabpanel"
          id="inspector-panel-rhythm"
          aria-labelledby="inspector-tab-rhythm"
          className="hoot-inspector-panel"
        >
          <div
            className="hoot-metrics-strip tabular-nums"
            data-testid="inspector-metrics-strip"
          >
            <div className="hoot-metric-cell">
              <span className="hoot-metric-label">Avg cycle</span>
              <span className="hoot-metric-value">
                {selectedItem.isOneTime && prediction.cycleDays === 0
                  ? "—"
                  : `${Math.round(prediction.cycleDays)}d`}
              </span>
            </div>
            <div className="hoot-metric-cell">
              <span className="hoot-metric-label">Confidence</span>
              <span className="hoot-metric-value">
                {formatConfidenceLabel(prediction, selectedItem)}
              </span>
            </div>
            <div className="hoot-metric-cell">
              <span className="hoot-metric-label">Typical price</span>
              <span className="hoot-metric-value">
                {typicalPrice !== undefined ? formatCurrency(typicalPrice) : "—"}
              </span>
            </div>
          </div>

          <p
            className="hoot-inspector-prediction-summary tabular-nums"
            data-testid="inspector-prediction-summary"
          >
            {selectedItem.isPaused ? (
              "Tracking paused"
            ) : selectedItem.isOneTime ? (
              formatModelBasis(prediction, selectedItem)
            ) : (
              <>
                Next restock{" "}
                <strong>{formatShortDate(prediction.predictedDate, refYear)}</strong> (
                {formatCountdown(selectedItem, prediction)}) ·{" "}
                {formatModelBasis(prediction, selectedItem)}
                {prediction.isDeferred
                  ? ` · Snoozed +${prediction.deferralDays}d`
                  : ""}
              </>
            )}
          </p>

          <HorizonLane
            item={selectedItem}
            prediction={prediction}
            leadTimeBufferDays={household.leadTimeBufferDays}
          />

          <RhythmTrack
            item={selectedItem}
            prediction={prediction}
            referenceDate={referenceDate}
          />

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Purchase history</h3>
              <span className="hoot-group-count tabular-nums">
                {sortedPurchases.length}
              </span>
            </div>

            {sortedPurchases.length === 0 ? (
              <p className="hoot-inspector-muted">No logged purchases yet.</p>
            ) : (
              <ul className="hoot-purchase-list">
                {sortedPurchases.map((purchase) => {
                  const isEditing = editingPurchaseId === purchase.id;
                  return (
                    <li
                      key={purchase.id}
                      className={`hoot-purchase-row${
                        purchase.isOutlier ? " is-outlier" : ""
                      }`}
                      data-testid={`purchase-row-${purchase.id}`}
                    >
                      <div className="hoot-purchase-main">
                        <div className="hoot-purchase-primary tabular-nums">
                          <span className="hoot-purchase-date">{purchase.date}</span>
                          <span className="hoot-purchase-qty">
                            {purchase.quantity} {purchase.unit ?? selectedItem.unit}
                          </span>
                          <span className="hoot-purchase-price">
                            {purchase.price !== undefined
                              ? formatCurrency(purchase.price)
                              : "—"}
                          </span>
                        </div>
                        {(purchase.store ||
                          purchase.note ||
                          purchase.isOutlier ||
                          purchase.loggedByMemberId) && (() => {
                          const loggedBy = purchase.loggedByMemberId
                            ? household.members.find(
                                (m) => m.id === purchase.loggedByMemberId
                              )
                            : undefined;
                          if (
                            !purchase.store &&
                            !purchase.note &&
                            !purchase.isOutlier &&
                            !loggedBy
                          ) {
                            return null;
                          }
                          return (
                            <div className="hoot-purchase-meta">
                              {purchase.isOutlier && (
                                <span className="hoot-tag hoot-tag--neutral">
                                  Outlier
                                </span>
                              )}
                              {loggedBy && <span>Logged by {loggedBy.name}</span>}
                              {purchase.store && <span>{purchase.store}</span>}
                              {purchase.note && <span>{purchase.note}</span>}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="hoot-purchase-actions">
                        <button
                          type="button"
                          className={`hoot-btn-ghost${
                            purchase.isOutlier ? " is-active" : ""
                          }`}
                          aria-pressed={Boolean(purchase.isOutlier)}
                          aria-label={
                            purchase.isOutlier
                              ? `Outlier — toggle outlier for purchase on ${purchase.date}`
                              : `Exclude — toggle outlier for purchase on ${purchase.date}`
                          }
                          onClick={() =>
                            toggleOutlierPurchase(selectedItem.id, purchase.id)
                          }
                        >
                          {purchase.isOutlier ? "Outlier" : "Exclude"}
                        </button>
                        <button
                          type="button"
                          className="hoot-btn-ghost"
                          aria-expanded={isEditing}
                          aria-label={`Edit purchase on ${purchase.date}`}
                          onClick={() =>
                            setEditingPurchaseId((prev) =>
                              prev === purchase.id ? null : purchase.id
                            )
                          }
                        >
                          Edit
                        </button>
                      </div>

                      {isEditing && (
                        <PurchaseRowEditor
                          purchase={purchase}
                          unit={purchase.unit ?? selectedItem.unit}
                          onCancel={() => setEditingPurchaseId(null)}
                          onSave={(patch) => {
                            updatePurchase(selectedItem.id, purchase.id, patch);
                            setEditingPurchaseId(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Tracking &amp; cadence</h3>
            </div>

            <div className="hoot-field">
              <label htmlFor="inspector-member" className="hoot-label">
                Assigned to
              </label>
              <select
                id="inspector-member"
                className="hoot-select"
                value={selectedItem.assignedToMemberId ?? ""}
                onChange={(event) =>
                  upsertItem({
                    ...selectedItem,
                    assignedToMemberId: event.target.value || null,
                  })
                }
              >
                <option value="">Shared</option>
                {household.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>

            {household.advancedMode ? (
              <div className="hoot-advanced-controls">
                <label className="hoot-checkbox-row">
                  <input
                    type="checkbox"
                    checked={selectedItem.scalesWithHousehold}
                    disabled={Boolean(selectedItem.isOneTime)}
                    onChange={(event) =>
                      upsertItem({
                        ...selectedItem,
                        scalesWithHousehold: event.target.checked,
                      })
                    }
                  />
                  <span>Scales with household size</span>
                </label>

                <div className="hoot-field">
                  <label htmlFor="inspector-custom-cycle" className="hoot-label">
                    Custom cycle (days)
                  </label>
                  <div className="hoot-inline-input-row">
                    <input
                      id="inspector-custom-cycle"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Auto"
                      disabled={Boolean(selectedItem.isOneTime)}
                      className="hoot-input tabular-nums"
                      value={selectedItem.customCycleDays ?? ""}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        if (!raw) {
                          upsertItem({ ...selectedItem, customCycleDays: null });
                          return;
                        }
                        const parsed = Number(raw);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          upsertItem({
                            ...selectedItem,
                            customCycleDays: Math.round(parsed),
                          });
                        }
                      }}
                    />
                    {selectedItem.customCycleDays != null && (
                      <button
                        type="button"
                        className="hoot-btn-ghost"
                        onClick={() =>
                          upsertItem({ ...selectedItem, customCycleDays: null })
                        }
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="hoot-inline-note hoot-advanced-hint">
                <span>
                  Advanced Mode is off. Enable it for household scaling and custom
                  cycle overrides.
                </span>
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  onClick={() => updateSettings({ advancedMode: true })}
                >
                  Enable
                </button>
              </div>
            )}

            <div className="hoot-item-danger-row">
              <button
                type="button"
                className="hoot-btn-outline"
                onClick={() =>
                  upsertItem({
                    ...selectedItem,
                    isPaused: !selectedItem.isPaused,
                  })
                }
              >
                {selectedItem.isPaused ? "Resume tracking" : "Pause tracking"}
              </button>

              {confirmingDelete ? (
                <div className="hoot-delete-confirm">
                  <button
                    type="button"
                    className="hoot-btn-danger"
                    onClick={() => deleteItem(selectedItem.id)}
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    className="hoot-btn-ghost"
                    onClick={() => setConfirmingDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  onClick={() => setConfirmingDelete(true)}
                >
                  Delete item
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          role="tabpanel"
          id="inspector-panel-nutrition"
          aria-labelledby="inspector-tab-nutrition"
          aria-label="Product & Nutrition"
          className="hoot-inspector-panel"
        >
          {conflicts.length > 0 && (
            <div
              className="hoot-allergen-alert"
              role="alert"
              data-testid="inspector-allergen-alert"
            >
              <strong>Household allergen conflict:</strong>{" "}
              <span>{conflicts.join(", ")}</span>
            </div>
          )}

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Product details</h3>
              {profile?.barcode && !productDraft && (
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  onClick={() => {
                    void startProductEdit();
                  }}
                >
                  Edit details
                </button>
              )}
            </div>

            {productError && (
              <p className="hoot-inline-error" role="alert">
                {productError}
              </p>
            )}

            {productSaved && !productDraft && (
              <p className="hoot-settings-note" role="status">
                Saved to the product catalog.
              </p>
            )}

            {productDraft ? (
              <ProductProfileEditor
                name={productDraft.name || selectedItem.name}
                profile={productDraft.profile}
                isSaving={savingProduct}
                onCancel={() => {
                  setProductDraft(null);
                  setProductError(null);
                }}
                onSave={(nextName, nextProfile) => {
                  void handleSaveProduct(nextName, nextProfile);
                }}
              />
            ) : (
              <dl className="hoot-kv-list">
                <div className="hoot-kv-row">
                  <dt>Barcode</dt>
                  <dd className="tabular-nums" data-testid="nutrition-barcode">
                    {profile?.barcode || "—"}
                  </dd>
                </div>
                <div className="hoot-kv-row">
                  <dt>Brand</dt>
                  <dd data-testid="nutrition-brand">{profile?.brand || "—"}</dd>
                </div>
                <div className="hoot-kv-row">
                  <dt>Pack size</dt>
                  <dd className="tabular-nums" data-testid="nutrition-packsize">
                    {packSizeLabel}
                  </dd>
                </div>
                <div className="hoot-kv-row">
                  <dt>Preferred store</dt>
                  <dd>{selectedItem.preferredStore || "—"}</dd>
                </div>
              </dl>
            )}

            {!profile?.barcode && (
              <p className="hoot-inspector-muted">
                Add a barcode to this item before editing stored product data.
              </p>
            )}
          </div>

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Processing &amp; quality</h3>
            </div>
            <dl className="hoot-kv-list">
              <div className="hoot-kv-row">
                <dt>Nutri-Score</dt>
                <dd data-testid="nutrition-nutriscore">
                  {nutrition?.nutriScore ? (
                    <span className="hoot-tag hoot-tag--neutral">
                      Nutri-Score {nutrition.nutriScore}
                    </span>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="hoot-kv-row">
                <dt>NOVA group</dt>
                <dd className="tabular-nums" data-testid="nutrition-nova">
                  {nutrition?.novaGroup ? (
                    <span className="hoot-tag hoot-tag--neutral">
                      NOVA {nutrition.novaGroup}
                    </span>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
            </dl>
          </div>

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Nutrition per serving</h3>
            </div>
            <dl className="hoot-kv-list tabular-nums">
              <div className="hoot-kv-row">
                <dt>Calories</dt>
                <dd data-testid="nutrition-calories">
                  {nutrition?.caloriesPerServing !== undefined
                    ? `${nutrition.caloriesPerServing} kcal`
                    : "—"}
                </dd>
              </div>
              <div className="hoot-kv-row">
                <dt>Protein</dt>
                <dd>
                  {nutrition?.proteinG !== undefined
                    ? `${nutrition.proteinG}g`
                    : "—"}
                </dd>
              </div>
              <div className="hoot-kv-row">
                <dt>Sugar</dt>
                <dd>
                  {nutrition?.sugarG !== undefined ? `${nutrition.sugarG}g` : "—"}
                </dd>
              </div>
              <div className="hoot-kv-row">
                <dt>Fiber</dt>
                <dd>
                  {nutrition?.fiberG !== undefined ? `${nutrition.fiberG}g` : "—"}
                </dd>
              </div>
              <div className="hoot-kv-row">
                <dt>Sodium</dt>
                <dd>
                  {nutrition?.sodiumMg !== undefined
                    ? `${nutrition.sodiumMg} mg`
                    : "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="hoot-inspector-section">
            <div className="hoot-group-header">
              <h3 className="hoot-group-title">Allergens &amp; ingredients</h3>
            </div>
            <dl className="hoot-kv-list">
              <div className="hoot-kv-row">
                <dt>Declared allergens</dt>
                <dd data-testid="nutrition-allergens">
                  {nutrition?.allergens && nutrition.allergens.length > 0
                    ? nutrition.allergens.join(", ")
                    : "—"}
                </dd>
              </div>
              <div className="hoot-kv-row hoot-kv-row--stacked">
                <dt>Ingredients</dt>
                <dd data-testid="nutrition-ingredients">
                  {nutrition?.ingredientsSummary || "—"}
                </dd>
              </div>
              {selectedItem.notes && (
                <div className="hoot-kv-row hoot-kv-row--stacked">
                  <dt>Notes</dt>
                  <dd>{selectedItem.notes}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
