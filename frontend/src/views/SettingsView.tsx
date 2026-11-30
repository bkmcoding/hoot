import { useMemo, useState, type FormEvent } from "react";
import { toISODate } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import { useHootStore } from "../state/useHootStore";
import type { ConfidenceStrictness, MemberRole } from "../domain/types";

const COMMON_ALLERGENS = [
  "Dairy",
  "Tree nuts",
  "Peanuts",
  "Gluten",
  "Soy",
  "Eggs",
  "Shellfish",
] as const;

function normalizeAllergenKey(value: string): string {
  return value.trim().toLowerCase();
}

export function SettingsView() {
  const {
    state,
    items,
    household,
    referenceDate,
    updateSettings,
    addMember,
    updateMember,
    removeMember,
    resetDemo,
  } = useHootStore();

  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<MemberRole>("adult");
  const [customAllergen, setCustomAllergen] = useState("");
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [dataStatus, setDataStatus] = useState<string | null>(null);

  const weightedHouseholdSize = useMemo(() => {
    const raw = Math.max(0, household.adults) + 0.5 * Math.max(0, household.children);
    return raw > 0 ? raw : 1;
  }, [household.adults, household.children]);

  const restrictedKeySet = useMemo(
    () => new Set(household.restrictedAllergens.map(normalizeAllergenKey)),
    [household.restrictedAllergens]
  );

  const customRestrictedAllergens = useMemo(() => {
    const commonKeys = new Set(COMMON_ALLERGENS.map((a) => normalizeAllergenKey(a)));
    return household.restrictedAllergens.filter(
      (entry) => !commonKeys.has(normalizeAllergenKey(entry))
    );
  }, [household.restrictedAllergens]);

  const conflictingItems = useMemo(() => {
    if (household.restrictedAllergens.length === 0) return [];
    return items
      .map((item) => ({
        item,
        conflicts: getAllergenConflicts(item, household.restrictedAllergens),
      }))
      .filter((entry) => entry.conflicts.length > 0);
  }, [items, household.restrictedAllergens]);

  const toggleAllergen = (allergen: string) => {
    const targetKey = normalizeAllergenKey(allergen);
    const exists = household.restrictedAllergens.some(
      (entry) => normalizeAllergenKey(entry) === targetKey
    );
    const next = exists
      ? household.restrictedAllergens.filter(
          (entry) => normalizeAllergenKey(entry) !== targetKey
        )
      : [...household.restrictedAllergens, allergen];
    updateSettings({ restrictedAllergens: next });
  };

  const handleAddMember = (event: FormEvent) => {
    event.preventDefault();
    const created = addMember(newMemberName, newMemberRole);
    if (created) {
      setNewMemberName("");
    }
  };

  const handleAddCustomAllergen = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = customAllergen.trim();
    if (!trimmed) return;
    const key = normalizeAllergenKey(trimmed);
    const exists = household.restrictedAllergens.some(
      (entry) => normalizeAllergenKey(entry) === key
    );
    if (!exists) {
      updateSettings({
        restrictedAllergens: [...household.restrictedAllergens, trimmed],
      });
    }
    setCustomAllergen("");
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(state, null, 2);
    if (
      typeof document !== "undefined" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function" &&
      (typeof navigator === "undefined" || !/jsdom/i.test(navigator.userAgent))
    ) {
      try {
        const blob = new Blob([payload], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `hoot-snapshot-${toISODate(referenceDate)}.json`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      } catch {
        // Fallback silently to status confirmation if browser download is unavailable
      }
    }
    setDataStatus(`Exported JSON snapshot (${items.length} items).`);
  };

  const handleCopyJson = async () => {
    const payload = JSON.stringify(state, null, 2);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(payload);
        setDataStatus(`Copied JSON snapshot (${items.length} items) to clipboard.`);
        return;
      }
    } catch {
      // Clipboard write may be denied in headless or restricted contexts
    }
    setDataStatus(`Snapshot ready (${payload.length} bytes). Use Export JSON to download.`);
  };

  const handleConfirmReset = () => {
    resetDemo();
    setConfirmingReset(false);
    setDataStatus("Demo dataset restored.");
  };

  return (
    <section className="hoot-settings" aria-labelledby="view-heading">
      <header className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            Settings
          </h1>
          <p className="hoot-view-subtitle">
            Household profile, dietary rules, and prediction defaults.
          </p>
        </div>
      </header>

      <div className="hoot-settings-sections">
        <section
          className="hoot-settings-section"
          aria-labelledby="settings-household-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-household-heading" className="hoot-group-title">
              Household profile
            </h2>
            <span className="hoot-group-count tabular-nums">
              {household.members.length}{" "}
              {household.members.length === 1 ? "member" : "members"} · ×
              {weightedHouseholdSize} scale
            </span>
          </div>

          <div
            className="hoot-member-list"
            data-testid="settings-member-list"
          >
            {household.members.map((member) => (
              <div
                key={member.id}
                className="hoot-member-row"
                data-testid={`settings-member-${member.id}`}
              >
                <input
                  type="text"
                  className="hoot-input"
                  aria-label={`Member name for ${member.name}`}
                  defaultValue={member.name}
                  key={`${member.id}:${member.name}`}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.currentTarget.blur();
                    } else if (event.key === "Escape") {
                      event.currentTarget.value = member.name;
                      event.currentTarget.blur();
                    }
                  }}
                  onBlur={(event) => {
                    const nextName = event.target.value.trim();
                    if (nextName && nextName !== member.name) {
                      updateMember(member.id, { name: nextName });
                    } else {
                      event.target.value = member.name;
                    }
                  }}
                />
                <select
                  aria-label={`Role for ${member.name}`}
                  className="hoot-select"
                  value={member.role}
                  onChange={(event) =>
                    updateMember(member.id, {
                      role: event.target.value as MemberRole,
                    })
                  }
                >
                  <option value="adult">Adult</option>
                  <option value="child">Child</option>
                </select>
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  aria-label={`Remove ${member.name}`}
                  onClick={() => removeMember(member.id)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>

          <form className="hoot-member-add" onSubmit={handleAddMember}>
            <div className="hoot-field">
              <label htmlFor="settings-new-member-name" className="hoot-label">
                New member name
              </label>
              <input
                id="settings-new-member-name"
                type="text"
                className="hoot-input"
                placeholder="e.g. Jordan"
                value={newMemberName}
                onChange={(event) => setNewMemberName(event.target.value)}
              />
            </div>

            <div className="hoot-field">
              <label htmlFor="settings-new-member-role" className="hoot-label">
                New member role
              </label>
              <select
                id="settings-new-member-role"
                className="hoot-select"
                value={newMemberRole}
                onChange={(event) =>
                  setNewMemberRole(event.target.value as MemberRole)
                }
              >
                <option value="adult">Adult</option>
                <option value="child">Child</option>
              </select>
            </div>

            <button
              type="submit"
              className="hoot-btn-outline"
              disabled={!newMemberName.trim()}
            >
              Add member
            </button>
          </form>

          <div className="hoot-settings-grid">
            <div className="hoot-field">
              <label htmlFor="settings-lead-buffer" className="hoot-label">
                Lead-time buffer (days)
              </label>
              <input
                id="settings-lead-buffer"
                type="number"
                min={0}
                max={7}
                step={1}
                inputMode="numeric"
                className="hoot-input tabular-nums"
                value={household.leadTimeBufferDays}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  if (Number.isFinite(parsed) && parsed >= 0) {
                    updateSettings({
                      leadTimeBufferDays: Math.min(7, Math.round(parsed)),
                    });
                  }
                }}
              />
            </div>
          </div>

          <p className="hoot-settings-note tabular-nums">
            Cold-start staples scale by ×{weightedHouseholdSize} ({household.adults}{" "}
            {household.adults === 1 ? "adult" : "adults"},{" "}
            {household.children}{" "}
            {household.children === 1 ? "child" : "children"}). Items enter Due Soon{" "}
            {household.leadTimeBufferDays}{" "}
            {household.leadTimeBufferDays === 1 ? "day" : "days"} before predicted
            run-out.
          </p>
        </section>

        <section
          className="hoot-settings-section"
          aria-labelledby="settings-allergens-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-allergens-heading" className="hoot-group-title">
              Dietary &amp; allergen flags
            </h2>
            <span className="hoot-group-count tabular-nums">
              {household.restrictedAllergens.length} active
            </span>
          </div>

          <div className="hoot-allergen-grid">
            {COMMON_ALLERGENS.map((allergen) => {
              const checked = restrictedKeySet.has(normalizeAllergenKey(allergen));
              return (
                <label key={allergen} className="hoot-checkbox-row hoot-allergen-option">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAllergen(allergen)}
                  />
                  <span>{allergen}</span>
                </label>
              );
            })}
          </div>

          {customRestrictedAllergens.length > 0 && (
            <div className="hoot-chip-row">
              {customRestrictedAllergens.map((allergen) => (
                <button
                  key={allergen}
                  type="button"
                  className="hoot-sample-chip is-active"
                  aria-label={`Remove ${allergen} allergen flag`}
                  onClick={() => toggleAllergen(allergen)}
                >
                  {allergen} ×
                </button>
              ))}
            </div>
          )}

          <form
            className="hoot-inline-input-row"
            onSubmit={handleAddCustomAllergen}
          >
            <label htmlFor="settings-custom-allergen" className="sr-only">
              Add custom allergen
            </label>
            <input
              id="settings-custom-allergen"
              type="text"
              className="hoot-input"
              placeholder="Add custom allergen (e.g., Sesame)"
              value={customAllergen}
              onChange={(event) => setCustomAllergen(event.target.value)}
            />
            <button type="submit" className="hoot-btn-outline">
              Add
            </button>
          </form>

          <div
            className="hoot-inline-note"
            data-testid="settings-allergen-conflicts"
          >
            {conflictingItems.length === 0 ? (
              <span>No tracked items conflict with your current allergen flags.</span>
            ) : (
              <span>
                <strong className="tabular-nums">{conflictingItems.length}</strong>{" "}
                tracked {conflictingItems.length === 1 ? "item" : "items"} flagged:{" "}
                {conflictingItems.map((entry) => entry.item.name).join(", ")}.
              </span>
            )}
          </div>
        </section>

        <section
          className="hoot-settings-section"
          aria-labelledby="settings-advanced-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-advanced-heading" className="hoot-group-title">
              Prediction &amp; pattern tuning
            </h2>
            <span className="hoot-group-count">
              {household.advancedMode ? "Advanced" : "Simple"}
            </span>
          </div>

          <div className="hoot-switch-row">
            <div className="hoot-switch-copy">
              <span className="hoot-switch-title">Advanced Mode</span>
              <span className="hoot-switch-desc">
                Disclose recency bias, seasonality weighting, confidence strictness,
                and per-item overrides.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={household.advancedMode}
              aria-label="Advanced Mode"
              className={`hoot-switch${household.advancedMode ? " is-checked" : ""}`}
              onClick={() =>
                updateSettings({ advancedMode: !household.advancedMode })
              }
            >
              <span className="hoot-switch-track" aria-hidden="true">
                <span className="hoot-switch-thumb" />
              </span>
            </button>
          </div>

          {household.advancedMode && (
            <div
              className="hoot-advanced-controls"
              data-testid="settings-advanced-controls"
            >
              <div className="hoot-field">
                <div className="hoot-slider-head">
                  <label htmlFor="settings-recency-weight" className="hoot-label">
                    Recency bias (weight)
                  </label>
                  <span className="hoot-slider-value tabular-nums">
                    {household.recencyWeight.toFixed(2)}
                  </span>
                </div>
                <input
                  id="settings-recency-weight"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  className="hoot-range"
                  value={household.recencyWeight}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    if (Number.isFinite(parsed)) {
                      updateSettings({ recencyWeight: parsed });
                    }
                  }}
                />
                <span className="hoot-settings-note">
                  Higher values adapt faster to recent interval shifts; lower values
                  smooth over long-term history.
                </span>
              </div>

              <div className="hoot-switch-row">
                <div className="hoot-switch-copy">
                  <span className="hoot-switch-title">Seasonality sensitivity</span>
                  <span className="hoot-switch-desc">
                    Weight historical intervals from similar times of year more heavily.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={household.seasonalityEnabled}
                  aria-label="Seasonality sensitivity"
                  className={`hoot-switch${
                    household.seasonalityEnabled ? " is-checked" : ""
                  }`}
                  onClick={() =>
                    updateSettings({
                      seasonalityEnabled: !household.seasonalityEnabled,
                    })
                  }
                >
                  <span className="hoot-switch-track" aria-hidden="true">
                    <span className="hoot-switch-thumb" />
                  </span>
                </button>
              </div>

              <div className="hoot-field">
                <label htmlFor="settings-confidence-strictness" className="hoot-label">
                  Confidence strictness
                </label>
                <select
                  id="settings-confidence-strictness"
                  className="hoot-input"
                  value={household.confidenceStrictness}
                  onChange={(event) =>
                    updateSettings({
                      confidenceStrictness: event.target.value as ConfidenceStrictness,
                    })
                  }
                >
                  <option value="relaxed">Relaxed (wider high-confidence band)</option>
                  <option value="balanced">Balanced (default)</option>
                  <option value="strict">Strict (tighter consistency required)</option>
                </select>
              </div>

              <p className="hoot-settings-note">
                Per-item household scaling and custom cycle overrides are unlocked
                inside the Item Inspector.
              </p>
            </div>
          )}
        </section>

        <section
          className="hoot-settings-section"
          aria-labelledby="settings-data-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-data-heading" className="hoot-group-title">
              Data management
            </h2>
            <span className="hoot-group-count tabular-nums">
              {items.length} items
            </span>
          </div>

          <div className="hoot-settings-data-actions">
            <button
              type="button"
              className="hoot-btn-outline"
              onClick={handleExportJson}
            >
              Export JSON
            </button>
            <button
              type="button"
              className="hoot-btn-ghost"
              onClick={() => {
                void handleCopyJson();
              }}
            >
              Copy JSON
            </button>

            {confirmingReset ? (
              <div className="hoot-delete-confirm">
                <button
                  type="button"
                  className="hoot-btn-danger"
                  onClick={handleConfirmReset}
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  className="hoot-btn-ghost"
                  onClick={() => setConfirmingReset(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="hoot-btn-outline"
                onClick={() => setConfirmingReset(true)}
              >
                Reset demo data
              </button>
            )}
          </div>

          {dataStatus && (
            <p
              className="hoot-inline-note"
              role="status"
              data-testid="settings-data-status"
            >
              {dataStatus}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
