import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  getAllergenConflicts,
  listSampleBarcodes,
  lookupByBarcode,
  normalizeBarcode,
  type CatalogSuggestion,
} from "../domain/productLookup";
import type { ProductProfile } from "../domain/types";
import { useHootStore } from "../state/useHootStore";

const FALLBACK_CATEGORIES = [
  "Produce",
  "Dairy & Eggs",
  "Bakery",
  "Pantry",
  "Beverages",
  "Frozen",
  "Household",
  "Personal Care",
];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function isVisibleWithin(element: HTMLElement, root: HTMLElement): boolean {
  let current: HTMLElement | null = element;
  while (current) {
    if (current.hidden) return false;
    const style = window.getComputedStyle(current);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    if (current === root) break;
    current = current.parentElement;
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.tabIndex >= 0 && isVisibleWithin(element, container)
  );
}

interface CatalogMatchState {
  profile: ProductProfile;
  suggestion: CatalogSuggestion;
}

export function AddOrScanDialog() {
  const {
    isAddDialogOpen,
    addDialogPrefill,
    closeAddDialog,
    items,
    household,
    inCartSession,
    logPurchase,
    upsertItem,
    setSelectedItemId,
    activeRoute,
    setActiveRoute,
    toggleCart,
    pullItemIntoTrip,
  } = useHootStore();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const sampleBarcodes = useMemo(() => listSampleBarcodes(), []);
  const categoryOptions = useMemo(() => {
    const merged = new Set([...household.aisleOrder, ...FALLBACK_CATEGORIES]);
    return Array.from(merged);
  }, [household.aisleOrder]);

  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("Pantry");
  const [unit, setUnit] = useState("unit");
  const [standardPackUnits, setStandardPackUnits] = useState("1");
  const [baselineDays, setBaselineDays] = useState("14");
  const [preferredStore, setPreferredStore] = useState("");
  const [assignedToMemberId, setAssignedToMemberId] = useState("");
  const [estimatedPrice, setEstimatedPrice] = useState("");
  const [scalesWithHousehold, setScalesWithHousehold] = useState(true);
  const [isOneTime, setIsOneTime] = useState(false);
  const [catalogMatch, setCatalogMatch] = useState<CatalogMatchState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const applyBarcodeChange = (nextRaw: string) => {
    setBarcode(nextRaw);
    setErrorMessage(null);
    const result = lookupByBarcode(nextRaw, items);
    if (result.kind === "catalog-hit") {
      setCatalogMatch({
        profile: result.profile,
        suggestion: result.suggestion,
      });
      setName(result.suggestion.name);
      setBrand(result.profile.brand ?? "");
      setCategory(result.suggestion.category);
      setUnit(result.suggestion.unit);
      setStandardPackUnits(String(result.suggestion.standardPackUnits));
      setBaselineDays(String(result.suggestion.baselineDays));
      setPreferredStore(result.suggestion.preferredStore ?? "");
      setEstimatedPrice(
        result.suggestion.estimatedPrice !== undefined
          ? String(result.suggestion.estimatedPrice)
          : ""
      );
      setScalesWithHousehold(result.suggestion.scalesWithHousehold);
      setIsOneTime(false);
    } else {
      setCatalogMatch(null);
    }
  };

  useEffect(() => {
    if (isAddDialogOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      wasOpenRef.current = true;
    } else if (!isAddDialogOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous && previous.isConnected) {
        previous.focus();
      }
    }
  }, [isAddDialogOpen]);

  useEffect(() => {
    if (!isAddDialogOpen) return;

    const initialBarcode = addDialogPrefill?.barcode ?? "";
    const initialName = addDialogPrefill?.name ?? "";

    setErrorMessage(null);
    setBarcode(initialBarcode);
    setBrand("");
    setCategory(categoryOptions[0] ?? "Pantry");
    setUnit("unit");
    setStandardPackUnits("1");
    setBaselineDays("14");
    setPreferredStore("");
    setAssignedToMemberId("");
    setEstimatedPrice("");
    setScalesWithHousehold(true);
    setIsOneTime(false);
    setCatalogMatch(null);
    setName(initialName);

    if (initialBarcode) {
      const result = lookupByBarcode(initialBarcode, items);
      if (result.kind === "catalog-hit") {
        setCatalogMatch({
          profile: result.profile,
          suggestion: result.suggestion,
        });
        setName(result.suggestion.name);
        setBrand(result.profile.brand ?? "");
        setCategory(result.suggestion.category);
        setUnit(result.suggestion.unit);
        setStandardPackUnits(String(result.suggestion.standardPackUnits));
        setBaselineDays(String(result.suggestion.baselineDays));
        setPreferredStore(result.suggestion.preferredStore ?? "");
        setEstimatedPrice(
          result.suggestion.estimatedPrice !== undefined
            ? String(result.suggestion.estimatedPrice)
            : ""
        );
        setScalesWithHousehold(result.suggestion.scalesWithHousehold);
      }
    }

    const frame = requestAnimationFrame(() => {
      barcodeInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
    // Re-initialize only when dialog opens or prefill changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAddDialogOpen, addDialogPrefill]);

  useEffect(() => {
    if (!isAddDialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeAddDialog();
        return;
      }

      if (event.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;
        const focusable = getFocusableElements(container);
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || !container.contains(active) || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || !container.contains(active) || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAddDialogOpen, closeAddDialog]);

  const barcodeLookup = useMemo(
    () => lookupByBarcode(barcode, items),
    [barcode, items]
  );

  if (!isAddDialogOpen) {
    return null;
  }

  const matchedItem =
    barcodeLookup.kind === "existing-item" ? barcodeLookup.item : null;
  const matchedConflicts = matchedItem
    ? getAllergenConflicts(matchedItem, household.restrictedAllergens)
    : [];

  const catalogAllergens = catalogMatch?.profile.nutrition?.allergens ?? [];
  const catalogConflicts = catalogMatch
    ? getAllergenConflicts(
        {
          id: "preview",
          name: name || catalogMatch.suggestion.name,
          category,
          unit,
          standardPackUnits: 1,
          baselineDays: 14,
          scalesWithHousehold: true,
          purchases: [],
          productProfile: catalogMatch.profile,
        },
        household.restrictedAllergens
      )
    : [];

  const normalizedBarcode = normalizeBarcode(barcode);

  const handleSubmitNewItem = (event: FormEvent) => {
    event.preventDefault();
    if (matchedItem) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage("Enter an item name to add it to your catalog.");
      return;
    }

    const parsedPack = Number(standardPackUnits);
    const safePack = Number.isFinite(parsedPack) && parsedPack > 0 ? parsedPack : 1;

    const parsedBaseline = Number(baselineDays);
    const safeBaseline =
      Number.isFinite(parsedBaseline) && parsedBaseline > 0 ? Math.round(parsedBaseline) : 14;

    const parsedPrice = Number(estimatedPrice);
    const safePrice =
      estimatedPrice.trim() !== "" && Number.isFinite(parsedPrice) && parsedPrice >= 0
        ? Math.round(parsedPrice * 100) / 100
        : undefined;

    const productProfile: ProductProfile | undefined = catalogMatch
      ? {
          ...catalogMatch.profile,
          brand: brand.trim() || catalogMatch.profile.brand,
        }
      : normalizedBarcode || brand.trim()
        ? {
            ...(normalizedBarcode ? { barcode: normalizedBarcode } : {}),
            ...(brand.trim() ? { brand: brand.trim() } : {}),
          }
        : undefined;

    const created = upsertItem({
      name: trimmedName,
      category,
      aisle: category,
      unit: unit.trim() || "unit",
      standardPackUnits: safePack,
      baselineDays: isOneTime ? 1 : safeBaseline,
      scalesWithHousehold: isOneTime ? false : scalesWithHousehold,
      isOneTime,
      lastPrice: safePrice,
      preferredStore: preferredStore.trim() || undefined,
      assignedToMemberId: assignedToMemberId || null,
      productProfile,
    });

    setSelectedItemId(created.id);
    const targetRoute = addDialogPrefill?.targetRoute;
    if (targetRoute === "today" || targetRoute === "catalog") {
      setActiveRoute(targetRoute);
    } else if (activeRoute !== "today" && activeRoute !== "catalog") {
      setActiveRoute("catalog");
    }
    closeAddDialog();
  };

  const handleOpenExisting = (itemId: string) => {
    setSelectedItemId(itemId);
    if (activeRoute !== "today" && activeRoute !== "catalog") {
      setActiveRoute("catalog");
    }
    closeAddDialog();
  };

  return (
    <div
      className="hoot-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeAddDialog();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="hoot-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hoot-add-dialog-title"
      >
        <div className="hoot-dialog-header">
          <div>
            <h2 id="hoot-add-dialog-title" className="hoot-dialog-title">
              Add or scan item
            </h2>
            <p className="hoot-dialog-subtitle">
              Look up a barcode or enter a household staple manually.
            </p>
          </div>
          <button
            type="button"
            className="hoot-btn-ghost"
            aria-label="Close add or scan dialog"
            onClick={closeAddDialog}
          >
            Close
          </button>
        </div>

        <div className="hoot-dialog-body">
          <div className="hoot-field">
            <label htmlFor="hoot-barcode-input" className="hoot-label">
              Barcode / UPC
            </label>
            <input
              ref={barcodeInputRef}
              id="hoot-barcode-input"
              type="text"
              inputMode="numeric"
              className="hoot-input tabular-nums"
              placeholder="e.g. 0038000138416 or 0041190468126"
              value={barcode}
              onChange={(event) => applyBarcodeChange(event.target.value)}
            />
          </div>

          <div
            className="hoot-sample-barcodes"
            role="group"
            aria-labelledby="hoot-sample-picks-label"
          >
            <span id="hoot-sample-picks-label" className="hoot-sample-label">
              Quick sample products:
            </span>
            <div className="hoot-chip-row">
              {sampleBarcodes.slice(0, 4).map((sample) => (
                <button
                  key={sample.barcode}
                  type="button"
                  className={`hoot-sample-chip${
                    normalizeBarcode(barcode) === sample.barcode ? " is-active" : ""
                  }`}
                  onClick={() => applyBarcodeChange(sample.barcode)}
                >
                  {sample.name}
                </button>
              ))}
            </div>
          </div>

          {matchedItem ? (
            <div className="hoot-existing-match" role="region" aria-label="Matched existing item">
              <div className="hoot-existing-match-head">
                <span className="hoot-tag hoot-tag--steady">
                  Already tracked in Catalog
                </span>
                <span className="hoot-existing-count tabular-nums">
                  {matchedItem.purchases.length} logged purchase
                  {matchedItem.purchases.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="hoot-existing-match-title">{matchedItem.name}</div>
              <div className="hoot-existing-match-meta tabular-nums">
                {[
                  matchedItem.productProfile?.brand,
                  matchedItem.aisle ?? matchedItem.category,
                  `${matchedItem.standardPackUnits} ${matchedItem.unit}`,
                  matchedItem.lastPrice !== undefined
                    ? `$${matchedItem.lastPrice.toFixed(2)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>

              {matchedConflicts.length > 0 && (
                <div className="hoot-allergen-flag">
                  Allergen conflict: {matchedConflicts.join(", ")}
                </div>
              )}

              <div className="hoot-existing-actions">
                <button
                  type="button"
                  className="hoot-btn-primary"
                  onClick={() => {
                    logPurchase(matchedItem.id);
                    closeAddDialog();
                  }}
                >
                  Quick-log purchase
                </button>
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={() => handleOpenExisting(matchedItem.id)}
                >
                  Open item
                </button>
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={() => {
                    if (!inCartSession.entries[matchedItem.id]?.checked) {
                      toggleCart(matchedItem.id);
                    }
                    if (!inCartSession.pulledInItemIds.includes(matchedItem.id)) {
                      pullItemIntoTrip(matchedItem.id);
                    }
                    setActiveRoute("shop");
                    closeAddDialog();
                  }}
                >
                  Add to Shop
                </button>
              </div>
            </div>
          ) : (
            <form className="hoot-intake-form" onSubmit={handleSubmitNewItem}>
              {normalizedBarcode && !catalogMatch && (
                <p className="hoot-inline-note">
                  No local catalog match for{" "}
                  <span className="tabular-nums">{normalizedBarcode}</span> — enter
                  details manually below.
                </p>
              )}

              {catalogMatch && (
                <div
                  className="hoot-nutrition-preview"
                  data-testid="catalog-nutrition-preview"
                >
                  <div className="hoot-nutrition-preview-head">
                    <div>
                      <div className="hoot-nutrition-preview-title">
                        {catalogMatch.profile.brand ?? catalogMatch.suggestion.name}
                      </div>
                      {catalogMatch.profile.packSize && (
                        <div className="hoot-nutrition-preview-pack tabular-nums">
                          {catalogMatch.profile.packSize.amount}{" "}
                          {catalogMatch.profile.packSize.unit}
                          {catalogMatch.profile.packSize.servings
                            ? ` · ${catalogMatch.profile.packSize.servings} servings`
                            : ""}
                        </div>
                      )}
                    </div>
                    <div className="hoot-grade-badges">
                      {catalogMatch.profile.nutrition?.nutriScore && (
                        <span className="hoot-tag hoot-tag--neutral">
                          Nutri-Score {catalogMatch.profile.nutrition.nutriScore}
                        </span>
                      )}
                      {catalogMatch.profile.nutrition?.novaGroup && (
                        <span className="hoot-tag hoot-tag--neutral tabular-nums">
                          NOVA {catalogMatch.profile.nutrition.novaGroup}
                        </span>
                      )}
                    </div>
                  </div>

                  {catalogMatch.profile.nutrition && (
                    <div className="hoot-nutrition-macros tabular-nums">
                      {[
                        catalogMatch.profile.nutrition.caloriesPerServing !== undefined
                          ? `${catalogMatch.profile.nutrition.caloriesPerServing} kcal`
                          : null,
                        catalogMatch.profile.nutrition.proteinG !== undefined
                          ? `${catalogMatch.profile.nutrition.proteinG}g protein`
                          : null,
                        catalogMatch.profile.nutrition.sugarG !== undefined
                          ? `${catalogMatch.profile.nutrition.sugarG}g sugar`
                          : null,
                        catalogMatch.profile.nutrition.fiberG !== undefined
                          ? `${catalogMatch.profile.nutrition.fiberG}g fiber`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}

                  {catalogMatch.profile.nutrition?.ingredientsSummary && (
                    <p className="hoot-nutrition-ingredients">
                      {catalogMatch.profile.nutrition.ingredientsSummary}
                    </p>
                  )}

                  {catalogAllergens.length > 0 && (
                    <div className="hoot-nutrition-allergens">
                      <span>Allergens: {catalogAllergens.join(", ")}</span>
                      {catalogConflicts.length > 0 && (
                        <span className="hoot-allergen-flag">
                          Household alert: {catalogConflicts.join(", ")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="hoot-form-grid">
                <div className="hoot-field hoot-field--full">
                  <label htmlFor="hoot-item-name" className="hoot-label">
                    Item name
                  </label>
                  <input
                    id="hoot-item-name"
                    type="text"
                    className="hoot-input"
                    placeholder="e.g. Whole Milk or Paper Towels"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setErrorMessage(null);
                    }}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-brand" className="hoot-label">
                    Brand
                  </label>
                  <input
                    id="hoot-item-brand"
                    type="text"
                    className="hoot-input"
                    placeholder="Optional"
                    value={brand}
                    onChange={(event) => setBrand(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-category" className="hoot-label">
                    Category / Aisle
                  </label>
                  <select
                    id="hoot-item-category"
                    className="hoot-input"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-unit" className="hoot-label">
                    Unit
                  </label>
                  <input
                    id="hoot-item-unit"
                    type="text"
                    className="hoot-input"
                    value={unit}
                    onChange={(event) => setUnit(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-pack" className="hoot-label">
                    Pack units
                  </label>
                  <input
                    id="hoot-item-pack"
                    type="number"
                    min="0.25"
                    step="0.25"
                    className="hoot-input tabular-nums"
                    value={standardPackUnits}
                    onChange={(event) => setStandardPackUnits(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-baseline" className="hoot-label">
                    Baseline days
                  </label>
                  <input
                    id="hoot-item-baseline"
                    type="number"
                    min="1"
                    step="1"
                    disabled={isOneTime}
                    className="hoot-input tabular-nums"
                    value={baselineDays}
                    onChange={(event) => setBaselineDays(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-store" className="hoot-label">
                    Preferred store
                  </label>
                  <input
                    id="hoot-item-store"
                    type="text"
                    className="hoot-input"
                    placeholder="e.g. Corner Market"
                    value={preferredStore}
                    onChange={(event) => setPreferredStore(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-price" className="hoot-label">
                    Typical price ($)
                  </label>
                  <input
                    id="hoot-item-price"
                    type="number"
                    min="0"
                    step="0.01"
                    className="hoot-input tabular-nums"
                    placeholder="0.00"
                    value={estimatedPrice}
                    onChange={(event) => setEstimatedPrice(event.target.value)}
                  />
                </div>

                <div className="hoot-field">
                  <label htmlFor="hoot-item-member" className="hoot-label">
                    Assigned to
                  </label>
                  <select
                    id="hoot-item-member"
                    className="hoot-select"
                    value={assignedToMemberId}
                    onChange={(event) => setAssignedToMemberId(event.target.value)}
                  >
                    <option value="">Shared</option>
                    {household.members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="hoot-checkbox-group">
                <label className="hoot-checkbox-row">
                  <input
                    type="checkbox"
                    checked={scalesWithHousehold}
                    disabled={isOneTime}
                    onChange={(event) => setScalesWithHousehold(event.target.checked)}
                  />
                  <span>Scales with household size</span>
                </label>

                <label className="hoot-checkbox-row">
                  <input
                    type="checkbox"
                    checked={isOneTime}
                    onChange={(event) => setIsOneTime(event.target.checked)}
                  />
                  <span>One-time need (do not repeat)</span>
                </label>
              </div>

              {errorMessage && (
                <p className="hoot-form-error" role="alert">
                  {errorMessage}
                </p>
              )}

              <div className="hoot-dialog-footer">
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={closeAddDialog}
                >
                  Cancel
                </button>
                <button type="submit" className="hoot-btn-primary">
                  Add item
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
