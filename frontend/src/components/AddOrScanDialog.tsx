import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  fetchCatalogSummaries,
  getAllergenConflicts,
  isValidBarcode,
  listSampleBarcodes,
  lookupBarcodeAsync,
  lookupByBarcode,
  normalizeBarcode,
  type CatalogSuggestion,
  type SampleBarcodeSummary,
} from "../domain/productLookup";
import type { ProductProfile } from "../domain/types";
import { getActiveHouseholdId, getApiBaseUrl, isLocalOnlyMode } from "../state/syncClient";
import { useHootStore } from "../state/useHootStore";
import { getFocusableElements } from "../utils/focusable";

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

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

interface CatalogMatchState {
  profile: ProductProfile;
  suggestion: CatalogSuggestion;
}

const INVALID_BARCODE_MESSAGE = "That barcode is not valid — check the digits.";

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
  const [sampleBarcodes, setSampleBarcodes] = useState<SampleBarcodeSummary[]>(() =>
    listSampleBarcodes()
  );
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const lookupSeqRef = useRef(0);

  // The catalog lives in the API database; the bundled samples stay as the offline fallback.
  useEffect(() => {
    if (isLocalOnlyMode()) return;
    let cancelled = false;
    void fetchCatalogSummaries(getApiBaseUrl(), getActiveHouseholdId()).then((remote) => {
      if (!cancelled && remote.length > 0) setSampleBarcodes(remote);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopCamera = () => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore stop errors
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setIsScanning(false);
  };

  const applyCatalogHit = (
    profile: ProductProfile,
    suggestion: CatalogSuggestion
  ) => {
    setCatalogMatch({ profile, suggestion });
    setName(suggestion.name);
    setBrand(profile.brand ?? "");
    setCategory(suggestion.category);
    setUnit(suggestion.unit);
    setStandardPackUnits(String(suggestion.standardPackUnits));
    setBaselineDays(String(suggestion.baselineDays));
    setPreferredStore(suggestion.preferredStore ?? "");
    setEstimatedPrice(
      suggestion.estimatedPrice !== undefined
        ? String(suggestion.estimatedPrice)
        : ""
    );
    setScalesWithHousehold(suggestion.scalesWithHousehold);
    setIsOneTime(false);
    setMoreOpen(true);
  };

  const applyBarcodeChange = (nextRaw: string) => {
    setBarcode(nextRaw);
    setErrorMessage(null);
    setLookupStatus(null);

    const local = lookupByBarcode(nextRaw, items);
    if (local.kind === "existing-item") {
      setCatalogMatch(null);
      return;
    }

    const digits = normalizeBarcode(nextRaw);
    const hasBarcodeLength = digits.length >= 8 && digits.length <= 14;
    const invalidMessage =
      hasBarcodeLength && !isValidBarcode(digits) ? INVALID_BARCODE_MESSAGE : null;

    if (isLocalOnlyMode()) {
      // Local-only pages stay off the network, so the bundled catalog is the only catalog.
      if (local.kind === "catalog-hit") {
        applyCatalogHit(local.profile, local.suggestion);
      } else {
        setCatalogMatch(null);
        setLookupStatus(invalidMessage);
      }
      setIsLookingUp(false);
      return;
    }

    setCatalogMatch(null);
    if (!hasBarcodeLength) {
      setIsLookingUp(false);
      return;
    }

    const seq = ++lookupSeqRef.current;
    setIsLookingUp(true);
    // Show a failing check digit at once; a stored row can still resolve below.
    setLookupStatus(invalidMessage ?? "Searching catalog…");
    void lookupBarcodeAsync(digits, items, getApiBaseUrl(), getActiveHouseholdId()).then((asyncRes) => {
      if (lookupSeqRef.current !== seq) return;
      setIsLookingUp(false);
      if (asyncRes.kind === "catalog-hit") {
        applyCatalogHit(asyncRes.profile, asyncRes.suggestion);
        setLookupStatus("Matched from catalog");
      } else if (asyncRes.kind === "invalid") {
        setLookupStatus(INVALID_BARCODE_MESSAGE);
      } else if (asyncRes.kind === "not-found") {
        setLookupStatus("No catalog match — enter details manually.");
      } else {
        setLookupStatus(null);
      }
    });
  };

  const startCamera = async () => {
    setCameraError(null);
    if (
      typeof window === "undefined" ||
      typeof navigator?.mediaDevices?.getUserMedia !== "function"
    ) {
      setCameraError(
        "Camera access requires HTTPS or localhost. Enter or paste a barcode below."
      );
      return;
    }

    const win = window as unknown as {
      BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike;
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setIsScanning(true);

      if (win.BarcodeDetector) {
        const detector = new win.BarcodeDetector({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "qr_code"],
        });

        const attachAndScan = () => {
          const video = videoRef.current;
          if (!video) {
            scanRafRef.current = requestAnimationFrame(attachAndScan);
            return;
          }
          if (video.srcObject !== stream) {
            video.srcObject = stream;
            void video.play().catch(() => {});
          }
          const tick = async () => {
            if (!streamRef.current || !videoRef.current) return;
            if (videoRef.current.readyState >= 2) {
              try {
                const codes = await detector.detect(videoRef.current);
                const hit = codes.find(
                  (c) => typeof c.rawValue === "string" && c.rawValue.trim()
                );
                if (hit?.rawValue) {
                  stopCamera();
                  applyBarcodeChange(hit.rawValue.trim());
                  return;
                }
              } catch {
                // ignore transient frame decode errors
              }
            }
            scanRafRef.current = requestAnimationFrame(() => {
              void tick();
            });
          };
          scanRafRef.current = requestAnimationFrame(() => {
            void tick();
          });
        };

        scanRafRef.current = requestAnimationFrame(attachAndScan);
        return;
      }

      // Universal fallback via @zxing/browser for Windows Chrome/Edge, Firefox, and Safari
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();

      const attachZxing = () => {
        const video = videoRef.current;
        if (!video) {
          scanRafRef.current = requestAnimationFrame(attachZxing);
          return;
        }
        void reader
          .decodeFromStream(stream, video, (result) => {
            const text = result?.getText()?.trim();
            if (text) {
              stopCamera();
              applyBarcodeChange(text);
            }
          })
          .then((controls) => {
            if (!streamRef.current) {
              controls.stop();
            } else {
              zxingControlsRef.current = controls;
            }
          })
          .catch(() => {
            stopCamera();
            setCameraError("Could not start barcode decoder on this camera.");
          });
      };

      scanRafRef.current = requestAnimationFrame(attachZxing);
    } catch {
      stopCamera();
      setCameraError("Camera permission was denied or no camera was found.");
    }
  };

  useEffect(() => {
    if (isAddDialogOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      wasOpenRef.current = true;
    } else if (!isAddDialogOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      stopCamera();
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
    setMoreOpen(false);
    setName(initialName);

    if (initialBarcode) {
      // Same catalog-first path as a typed or scanned barcode.
      applyBarcodeChange(initialBarcode);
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
          <div className="hoot-scan-hero">
            <button
              type="button"
              className={`hoot-scan-hero-btn${isScanning ? " is-active" : ""}`}
              onClick={() => {
                if (isScanning) {
                  stopCamera();
                } else {
                  void startCamera();
                }
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 7V5a1 1 0 0 1 1-1h2" />
                <path d="M17 4h2a1 1 0 0 1 1 1v2" />
                <path d="M20 17v2a1 1 0 0 1-1 1h-2" />
                <path d="M7 20H5a1 1 0 0 1-1-1v-2" />
                <path d="M7 9v6" />
                <path d="M11 9v6" />
                <path d="M14 9v6" />
                <path d="M17 9v6" />
              </svg>
              <span>
                {isScanning ? "Stop camera scanner" : "Scan barcode with camera"}
              </span>
            </button>
            {cameraError && (
              <p className="hoot-inline-error" role="alert">
                {cameraError}
              </p>
            )}
            {isScanning && (
              <div className="hoot-camera-scanner" data-testid="camera-scanner">
                <video
                  ref={videoRef}
                  className="hoot-camera-video"
                  playsInline
                  muted
                />
                <span className="hoot-settings-note">
                  Point your camera at a UPC or EAN barcode…
                </span>
              </div>
            )}
          </div>

          <div className="hoot-field">
            <label htmlFor="hoot-barcode-input" className="hoot-label">
              Or enter Barcode / UPC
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
            {(isLookingUp || lookupStatus) && (
              <p className="hoot-settings-note" role="status">
                {lookupStatus}
              </p>
            )}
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
                  No catalog match for{" "}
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
              </div>

              <details
                className="hoot-more-details"
                open={moreOpen}
                onToggle={(event) => setMoreOpen(event.currentTarget.open)}
              >
                <summary className="hoot-more-details-summary">
                  More details (brand, store, price, member)
                </summary>
                <div className="hoot-form-grid hoot-more-details-body">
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
              </details>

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
