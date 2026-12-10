import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { deriveLatestPurchaseUnitPrice } from "../domain/pricing";
import type { HouseholdConfig, Item, PredictionResult } from "../domain/types";
import { getUrgencyLabel } from "./ItemInspector";

export interface CatalogRowProps {
  item: Item;
  prediction?: PredictionResult;
  household: HouseholdConfig;
  aisleOptions: string[];
  isSelected: boolean;
  onPatch: (itemId: string, patch: Partial<Item>) => void;
  onInspect: (itemId: string) => void;
  onDelete: (itemId: string) => void;
}

type EditableField =
  | "name"
  | "store"
  | "packUnits"
  | "unit"
  | "price"
  | "cycle";

function formatNumberDraft(value: number | null | undefined): string {
  return value !== undefined && value !== null && Number.isFinite(value)
    ? String(value)
    : "";
}

export function CatalogRow({
  item,
  prediction,
  household,
  aisleOptions,
  isSelected,
  onPatch,
  onInspect,
  onDelete,
}: CatalogRowProps) {
  const [focusedField, setFocusedField] = useState<EditableField | null>(null);
  const cancelingFieldRef = useRef<EditableField | null>(null);
  const [nameDraft, setNameDraft] = useState(item.name);
  const [storeDraft, setStoreDraft] = useState(item.preferredStore ?? "");
  const [packUnitsDraft, setPackUnitsDraft] = useState(
    String(item.standardPackUnits)
  );
  const [unitDraft, setUnitDraft] = useState(item.unit);
  const [priceDraft, setPriceDraft] = useState(formatNumberDraft(item.lastPrice));
  const [cycleDraft, setCycleDraft] = useState(
    formatNumberDraft(item.customCycleDays)
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (focusedField !== "name") setNameDraft(item.name);
  }, [item.name, focusedField]);

  useEffect(() => {
    if (focusedField !== "store") setStoreDraft(item.preferredStore ?? "");
  }, [item.preferredStore, focusedField]);

  useEffect(() => {
    if (focusedField !== "packUnits") {
      setPackUnitsDraft(String(item.standardPackUnits));
    }
  }, [item.standardPackUnits, focusedField]);

  useEffect(() => {
    if (focusedField !== "unit") setUnitDraft(item.unit);
  }, [item.unit, focusedField]);

  useEffect(() => {
    if (focusedField !== "price") {
      setPriceDraft(formatNumberDraft(item.lastPrice));
    }
  }, [item.lastPrice, focusedField]);

  useEffect(() => {
    if (focusedField !== "cycle") {
      setCycleDraft(formatNumberDraft(item.customCycleDays));
    }
  }, [item.customCycleDays, focusedField]);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [item.id]);

  const beginFocus = (field: EditableField) => {
    cancelingFieldRef.current = null;
    setFocusedField(field);
  };

  const revertField = (field: EditableField) => {
    switch (field) {
      case "name":
        setNameDraft(item.name);
        break;
      case "store":
        setStoreDraft(item.preferredStore ?? "");
        break;
      case "packUnits":
        setPackUnitsDraft(String(item.standardPackUnits));
        break;
      case "unit":
        setUnitDraft(item.unit);
        break;
      case "price":
        setPriceDraft(formatNumberDraft(item.lastPrice));
        break;
      case "cycle":
        setCycleDraft(formatNumberDraft(item.customCycleDays));
        break;
    }
  };

  const consumeCancelled = (field: EditableField): boolean => {
    if (cancelingFieldRef.current === field) {
      cancelingFieldRef.current = null;
      setFocusedField(null);
      return true;
    }
    return false;
  };

  const commitName = () => {
    if (consumeCancelled("name")) return;
    setFocusedField(null);
    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setNameDraft(item.name);
      return;
    }
    if (trimmed !== item.name) {
      onPatch(item.id, { name: trimmed });
    }
  };

  const commitStore = () => {
    if (consumeCancelled("store")) return;
    setFocusedField(null);
    const trimmed = storeDraft.trim();
    const nextStore = trimmed || undefined;
    if (nextStore !== item.preferredStore) {
      onPatch(item.id, { preferredStore: nextStore });
    }
  };

  const commitPackUnits = () => {
    if (consumeCancelled("packUnits")) return;
    setFocusedField(null);
    const parsed = Number(packUnitsDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPackUnitsDraft(String(item.standardPackUnits));
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    if (rounded !== item.standardPackUnits) {
      onPatch(item.id, { standardPackUnits: rounded });
    }
  };

  const commitUnit = () => {
    if (consumeCancelled("unit")) return;
    setFocusedField(null);
    const trimmed = unitDraft.trim();
    if (!trimmed) {
      setUnitDraft(item.unit);
      return;
    }
    if (trimmed !== item.unit) {
      onPatch(item.id, { unit: trimmed });
    }
  };

  const commitPrice = () => {
    if (consumeCancelled("price")) return;
    setFocusedField(null);
    const trimmed = priceDraft.trim();
    if (!trimmed) {
      if (item.lastPrice !== undefined) {
        onPatch(item.id, { lastPrice: undefined });
      }
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setPriceDraft(formatNumberDraft(item.lastPrice));
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    if (rounded !== item.lastPrice) {
      onPatch(item.id, { lastPrice: rounded });
    }
  };

  const commitCycle = () => {
    if (consumeCancelled("cycle")) return;
    setFocusedField(null);
    const trimmed = cycleDraft.trim();
    if (!trimmed) {
      if (item.customCycleDays != null) {
        onPatch(item.id, { customCycleDays: null });
      }
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setCycleDraft(formatNumberDraft(item.customCycleDays));
      return;
    }
    const rounded = Math.round(parsed);
    if (rounded !== item.customCycleDays) {
      onPatch(item.id, { customCycleDays: rounded });
    }
  };

  const handleFieldKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    field: EditableField
  ) => {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelingFieldRef.current = field;
      revertField(field);
      setFocusedField(null);
      event.currentTarget.blur();
    }
  };

  const currentAisle = item.aisle?.trim() || item.category;
  const fallbackPurchasePrice = deriveLatestPurchaseUnitPrice(item.purchases);
  const pricePlaceholder =
    fallbackPurchasePrice !== undefined
      ? fallbackPurchasePrice.toFixed(2)
      : "0.00";
  const cyclePlaceholder = prediction
    ? String(Math.max(1, Math.round(prediction.cycleDays)))
    : String(Math.max(1, Math.round(item.baselineDays)));

  const statusTag = item.isPaused
    ? "Paused"
    : item.isOneTime
      ? "One-time"
      : prediction
        ? getUrgencyLabel(prediction.zone)
        : null;

  const subMetaParts = [
    statusTag,
    item.productProfile?.brand ?? null,
  ].filter(Boolean);

  return (
    <tr
      className={`hoot-catalog-row${isSelected ? " is-selected" : ""}`}
      data-testid={`catalog-row-${item.id}`}
    >
      <td className="hoot-catalog-cell hoot-cell-item">
        <span className="hoot-cell-label">Item</span>
        <input
          type="text"
          className="hoot-input hoot-cell-input hoot-cell-name-input"
          aria-label={`Name for ${item.name}`}
          value={nameDraft}
          onFocus={() => beginFocus("name")}
          onChange={(event) => setNameDraft(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => handleFieldKeyDown(event, "name")}
        />
        {subMetaParts.length > 0 && (
          <div className="hoot-catalog-submeta">{subMetaParts.join(" · ")}</div>
        )}
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Aisle</span>
        <select
          className="hoot-select hoot-cell-select"
          aria-label={`Aisle for ${item.name}`}
          value={currentAisle}
          onChange={(event) =>
            onPatch(item.id, {
              aisle: event.target.value,
              category: event.target.value,
            })
          }
        >
          {aisleOptions.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Store</span>
        <input
          type="text"
          className="hoot-input hoot-cell-input"
          aria-label={`Store for ${item.name}`}
          placeholder="Any store"
          value={storeDraft}
          onFocus={() => beginFocus("store")}
          onChange={(event) => setStoreDraft(event.target.value)}
          onBlur={commitStore}
          onKeyDown={(event) => handleFieldKeyDown(event, "store")}
        />
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Pack</span>
        <div className="hoot-catalog-pack-group">
          <input
            type="number"
            min="0.25"
            step="0.25"
            className="hoot-input hoot-cell-input hoot-cell-pack-qty tabular-nums"
            aria-label={`Pack units for ${item.name}`}
            value={packUnitsDraft}
            onFocus={() => beginFocus("packUnits")}
            onChange={(event) => setPackUnitsDraft(event.target.value)}
            onBlur={commitPackUnits}
            onKeyDown={(event) => handleFieldKeyDown(event, "packUnits")}
          />
          <input
            type="text"
            className="hoot-input hoot-cell-input hoot-cell-pack-unit"
            aria-label={`Unit for ${item.name}`}
            value={unitDraft}
            onFocus={() => beginFocus("unit")}
            onChange={(event) => setUnitDraft(event.target.value)}
            onBlur={commitUnit}
            onKeyDown={(event) => handleFieldKeyDown(event, "unit")}
          />
        </div>
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Price ($)</span>
        <input
          type="number"
          min="0"
          step="0.01"
          className="hoot-input hoot-cell-input tabular-nums"
          aria-label={`Est. price for ${item.name}`}
          placeholder={pricePlaceholder}
          value={priceDraft}
          onFocus={() => beginFocus("price")}
          onChange={(event) => setPriceDraft(event.target.value)}
          onBlur={commitPrice}
          onKeyDown={(event) => handleFieldKeyDown(event, "price")}
        />
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Cycle (d)</span>
        {item.isOneTime ? (
          <span className="hoot-catalog-onetime">One-time</span>
        ) : (
          <input
            type="number"
            min="1"
            step="1"
            className="hoot-input hoot-cell-input tabular-nums"
            aria-label={`Cycle days for ${item.name}`}
            placeholder={`${cyclePlaceholder}d`}
            title="Custom cycle in days (clear for Auto)"
            value={cycleDraft}
            onFocus={() => beginFocus("cycle")}
            onChange={(event) => setCycleDraft(event.target.value)}
            onBlur={commitCycle}
            onKeyDown={(event) => handleFieldKeyDown(event, "cycle")}
          />
        )}
      </td>

      <td className="hoot-catalog-cell">
        <span className="hoot-cell-label">Member</span>
        <select
          className="hoot-select hoot-cell-select"
          aria-label={`Member for ${item.name}`}
          value={item.assignedToMemberId ?? ""}
          onChange={(event) =>
            onPatch(item.id, {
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
      </td>

      <td className="hoot-catalog-cell hoot-cell-flags">
        <span className="hoot-cell-label">Flags</span>
        <div className="hoot-catalog-flags">
          <label className="hoot-catalog-check">
            <input
              type="checkbox"
              aria-label={`Scales for ${item.name}`}
              checked={item.scalesWithHousehold}
              disabled={Boolean(item.isOneTime)}
              onChange={(event) =>
                onPatch(item.id, {
                  scalesWithHousehold: event.target.checked,
                })
              }
            />
            <span>Scales</span>
          </label>
          <label className="hoot-catalog-check">
            <input
              type="checkbox"
              aria-label={`Pause for ${item.name}`}
              checked={Boolean(item.isPaused)}
              onChange={(event) =>
                onPatch(item.id, {
                  isPaused: event.target.checked,
                })
              }
            />
            <span>Pause</span>
          </label>
        </div>
      </td>

      <td className="hoot-catalog-cell hoot-cell-actions">
        <span className="hoot-cell-label">Actions</span>
        <div className="hoot-catalog-actions">
          <button
            type="button"
            className="hoot-btn-ghost hoot-catalog-btn"
            aria-label={`Inspect ${item.name}`}
            aria-pressed={isSelected}
            onClick={() => onInspect(item.id)}
          >
            Inspect
          </button>

          {confirmingDelete ? (
            <>
              <button
                type="button"
                className="hoot-btn-danger hoot-catalog-btn"
                aria-label={`Confirm delete ${item.name}`}
                onClick={() => onDelete(item.id)}
              >
                Confirm
              </button>
              <button
                type="button"
                className="hoot-btn-ghost hoot-catalog-btn"
                aria-label={`Cancel delete ${item.name}`}
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="hoot-btn-ghost hoot-catalog-btn hoot-btn-danger-text"
              aria-label={`Delete ${item.name}`}
              onClick={() => setConfirmingDelete(true)}
            >
              Delete
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
