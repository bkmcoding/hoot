import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  MemberAvatar,
  resolveMemberAvatarPreset,
} from "../components/MemberAvatar";
import { toISODate } from "../domain/prediction";
import { getAllergenConflicts } from "../domain/productLookup";
import { createDefaultHousehold } from "../domain/seedData";
import {
  MEMBER_AVATAR_PRESETS,
  type ConfidenceStrictness,
  type MemberAvatarPreset,
  type MemberDefaultView,
  type MemberRole,
} from "../domain/types";
import { getApiBaseUrl, setApiBaseUrl } from "../state/syncClient";
import { useHootStore, type SettingsTab } from "../state/useHootStore";
import { processAvatarFile } from "../utils/avatarImage";

const COMMON_ALLERGENS = [
  "Dairy",
  "Tree nuts",
  "Peanuts",
  "Gluten",
  "Soy",
  "Eggs",
  "Shellfish",
] as const;

const DIETARY_PREFERENCES = [
  "Vegetarian",
  "Vegan",
  "Gluten-free",
  "Dairy-free",
  "Low-sodium",
  "Organic-preferred",
] as const;

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "app", label: "Application" },
  { id: "dietary", label: "Dietary & Allergens" },
  { id: "profiles", label: "Household & Profiles" },
];

const AVATAR_PRESET_LABELS: Record<MemberAvatarPreset, string> = {
  sage: "Sage",
  amber: "Amber",
  slate: "Slate",
  clay: "Clay",
  ledger: "Ledger",
};

function normalizeAllergenKey(value: string): string {
  return value.trim().toLowerCase();
}

function syncStatusLabel(status: string): string {
  if (status === "synced") return "Synced";
  if (status === "syncing") return "Syncing…";
  if (status === "offline") return "Offline (local)";
  if (status === "conflict") return "Conflict";
  return "Local";
}

export function SettingsView() {
  const {
    state,
    items,
    household,
    referenceDate,
    updateSettings,
    addMember,
    setActiveMember,
    updateMember,
    removeMember,
    resetDemo,
    syncStatus,
    lastSyncedAt,
    syncNow,
    resolveSyncConflict,
    activeHouseholdId,
    households,
    switchHousehold,
    createHousehold,
    settingsTab,
    setSettingsTab,
  } = useHootStore();

  const [newHouseholdName, setNewHouseholdName] = useState("");
  const [apiUrlDraft, setApiUrlDraft] = useState(() => getApiBaseUrl());
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<MemberRole>("adult");
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [customAllergen, setCustomAllergen] = useState("");
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [dataStatus, setDataStatus] = useState<string | null>(null);

  useEffect(() => {
    if (
      expandedMemberId &&
      !household.members.some((member) => member.id === expandedMemberId)
    ) {
      setExpandedMemberId(null);
      setAvatarError(null);
    }
  }, [expandedMemberId, household.members]);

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

  const handleAvatarUpload = async (
    memberId: string,
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarError(null);
    try {
      const dataUrl = await processAvatarFile(file);
      updateMember(memberId, { avatarUrl: dataUrl });
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Could not load selected image."
      );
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
    setExpandedMemberId(null);
    setAvatarError(null);
    setDataStatus("Demo dataset restored.");
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % SETTINGS_TABS.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = SETTINGS_TABS.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      const target = SETTINGS_TABS[nextIndex];
      setSettingsTab(target.id);
      document.getElementById(`settings-tab-${target.id}`)?.focus();
    }
  };

  return (
    <section className="hoot-settings" aria-labelledby="view-heading">
      <header className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            Settings
          </h1>
          <p className="hoot-view-subtitle">
            {settingsTab === "app"
              ? "Prediction windows, store aisle order, database sync, and data backup."
              : settingsTab === "dietary"
                ? "Household-wide allergen flags, dietary preferences, and member restrictions."
                : "Households, scaling multiplier, and individual member profiles."}
          </p>
        </div>
      </header>

      <div
        className="hoot-settings-tabs"
        role="tablist"
        aria-label="Settings sections"
      >
        {SETTINGS_TABS.map((tab, index) => {
          const isSelected = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className={`hoot-settings-tab${isSelected ? " is-active" : ""}`}
              onClick={() => setSettingsTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        className={`hoot-settings-sections${
          settingsTab !== "app" ? " is-single" : ""
        }`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${settingsTab}`}
      >
        {settingsTab === "app" && (
        <section
          className="hoot-settings-section"
          aria-labelledby="settings-advanced-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-advanced-heading" className="hoot-group-title">
              Prediction &amp; restock window
            </h2>
            <span className="hoot-group-count tabular-nums">
              ×{weightedHouseholdSize} ·{" "}
              {household.advancedMode ? "Advanced" : "Simple"}
            </span>
          </div>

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
                  className="hoot-select"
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
        )}

        {settingsTab === "dietary" && (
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

          <div className="hoot-field">
            <span className="hoot-label">Household dietary preferences</span>
            <div
              className="hoot-chip-row"
              role="group"
              aria-label="Household dietary preferences"
            >
              {DIETARY_PREFERENCES.map((pref) => {
                const currentPrefs = household.dietaryPreferences ?? [];
                const active = currentPrefs.some(
                  (entry) => normalizeAllergenKey(entry) === normalizeAllergenKey(pref)
                );
                return (
                  <button
                    key={pref}
                    type="button"
                    className={`hoot-preset-chip${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => {
                      const next = active
                        ? currentPrefs.filter(
                            (entry) =>
                              normalizeAllergenKey(entry) !== normalizeAllergenKey(pref)
                          )
                        : [...currentPrefs, pref];
                      updateSettings({ dietaryPreferences: next });
                    }}
                  >
                    <span>{pref}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hoot-field">
            <span className="hoot-label">Member restrictions at a glance</span>
            <ul className="hoot-aisle-order-list" data-testid="dietary-member-summary">
              {household.members.map((member) => {
                const personal = member.allergens ?? [];
                return (
                  <li key={member.id} className="hoot-aisle-order-row">
                    <span>
                      <strong>{member.name}</strong>
                      {" — "}
                      {personal.length > 0 ? personal.join(", ") : "No personal flags"}
                      {member.dietaryNote ? ` · ${member.dietaryNote}` : ""}
                    </span>
                    <button
                      type="button"
                      className="hoot-btn-ghost"
                      onClick={() => {
                        setSettingsTab("profiles");
                        setExpandedMemberId(member.id);
                      }}
                    >
                      Edit profile
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
        )}

        {settingsTab === "app" && (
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
        )}

        {settingsTab === "app" && (
        <section
          className="hoot-settings-section"
          aria-labelledby="settings-aisles-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-aisles-heading" className="hoot-group-title">
              Store aisle order
            </h2>
            <button
              type="button"
              className="hoot-btn-ghost"
              onClick={() =>
                updateSettings({ aisleOrder: createDefaultHousehold().aisleOrder })
              }
            >
              Reset order
            </button>
          </div>
          <p className="hoot-settings-note">
            Controls the walking order used when grouping items in Shop.
          </p>
          <ol className="hoot-aisle-order-list" data-testid="settings-aisle-order">
            {household.aisleOrder.map((aisle, index) => (
              <li key={aisle} className="hoot-aisle-order-row">
                <span>
                  <span className="tabular-nums">{index + 1}.</span> {aisle}
                </span>
                <div className="hoot-aisle-order-actions">
                  <button
                    type="button"
                    className="hoot-btn-ghost"
                    aria-label={`Move ${aisle} up`}
                    disabled={index === 0}
                    onClick={() => {
                      const next = [...household.aisleOrder];
                      [next[index - 1], next[index]] = [next[index], next[index - 1]];
                      updateSettings({ aisleOrder: next });
                    }}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="hoot-btn-ghost"
                    aria-label={`Move ${aisle} down`}
                    disabled={index === household.aisleOrder.length - 1}
                    onClick={() => {
                      const next = [...household.aisleOrder];
                      [next[index], next[index + 1]] = [next[index + 1], next[index]];
                      updateSettings({ aisleOrder: next });
                    }}
                  >
                    Down
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </section>
        )}

        {settingsTab === "app" && (
        <section
          className="hoot-settings-section"
          aria-labelledby="settings-sync-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-sync-heading" className="hoot-group-title">
              Database &amp; sync
            </h2>
            <span className="hoot-group-count tabular-nums">
              {syncStatusLabel(syncStatus)}
            </span>
          </div>
          <div className="hoot-field">
            <label htmlFor="settings-api-url" className="hoot-label">
              Backend API URL
            </label>
            <div className="hoot-inline-input-row">
              <input
                id="settings-api-url"
                type="url"
                className="hoot-input"
                value={apiUrlDraft}
                onChange={(event) => setApiUrlDraft(event.target.value)}
                onBlur={() => setApiBaseUrl(apiUrlDraft)}
              />
              <button
                type="button"
                className="hoot-btn-outline"
                onClick={() => {
                  setApiBaseUrl(apiUrlDraft);
                  void syncNow();
                }}
              >
                Sync now
              </button>
            </div>
          </div>
          <p className="hoot-settings-note tabular-nums">
            {lastSyncedAt
              ? `Last synced at ${new Date(lastSyncedAt).toLocaleTimeString()}.`
              : "Changes save to local storage immediately and sync when the backend is reachable."}
          </p>
          {syncStatus === "conflict" && (
            <div className="hoot-settings-note" role="status">
              <p>
                This household changed on another device. Your local edits
                conflict with the newer copy.
              </p>
              <div className="hoot-inline-input-row">
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={() => void resolveSyncConflict("server")}
                >
                  Use server copy
                </button>
                <button
                  type="button"
                  className="hoot-btn-outline"
                  onClick={() => void resolveSyncConflict("local")}
                >
                  Keep this device
                </button>
              </div>
              <p>Keep this device replaces the server copy.</p>
            </div>
          )}
        </section>
        )}

        {settingsTab === "profiles" && (
        <section
          className="hoot-settings-section"
          aria-labelledby="settings-profiles-heading"
        >
          <div className="hoot-group-header">
            <h2 id="settings-profiles-heading" className="hoot-group-title">
              Household &amp; user profiles
            </h2>
            <span className="hoot-group-count tabular-nums">
              {household.members.length}{" "}
              {household.members.length === 1 ? "member" : "members"} ·{" "}
              {syncStatusLabel(syncStatus)}
            </span>
          </div>

          <div className="hoot-settings-grid">
            <div className="hoot-field">
              <label htmlFor="settings-household-name" className="hoot-label">
                Household name
              </label>
              <input
                id="settings-household-name"
                type="text"
                className="hoot-input"
                placeholder="My Household"
                defaultValue={household.name ?? "My Household"}
                key={`hh-name:${activeHouseholdId}:${household.name ?? ""}`}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.currentTarget.blur();
                  } else if (event.key === "Escape") {
                    event.currentTarget.value = household.name ?? "My Household";
                    event.currentTarget.blur();
                  }
                }}
                onBlur={(event) => {
                  const next = event.target.value.trim();
                  if (next && next !== (household.name ?? "")) {
                    updateSettings({ name: next });
                  } else if (!next) {
                    event.target.value = household.name ?? "My Household";
                  }
                }}
              />
            </div>

            <div className="hoot-field">
              <label htmlFor="settings-household-select" className="hoot-label">
                Active household
              </label>
              <select
                id="settings-household-select"
                className="hoot-select"
                value={activeHouseholdId}
                onChange={(event) => {
                  void switchHousehold(event.target.value);
                }}
              >
                {!households.some((h) => h.id === activeHouseholdId) && (
                  <option value={activeHouseholdId}>
                    Current household ({activeHouseholdId.slice(0, 8)})
                  </option>
                )}
                {households.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.memberCount}{" "}
                    {h.memberCount === 1 ? "member" : "members"})
                  </option>
                ))}
              </select>
            </div>

            <form
              className="hoot-field"
              onSubmit={async (event) => {
                event.preventDefault();
                const trimmed = newHouseholdName.trim();
                if (!trimmed) return;
                const created = await createHousehold(trimmed);
                if (created) {
                  setNewHouseholdName("");
                  setDataStatus(`Created and switched to "${created.name}".`);
                } else {
                  setDataStatus("Could not create household while backend is offline.");
                }
              }}
            >
              <label htmlFor="settings-new-household" className="hoot-label">
                New household
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  id="settings-new-household"
                  type="text"
                  className="hoot-input"
                  placeholder="e.g. Lakehouse Pantry"
                  value={newHouseholdName}
                  onChange={(event) => setNewHouseholdName(event.target.value)}
                />
                <button
                  type="submit"
                  className="hoot-btn-outline"
                  disabled={!newHouseholdName.trim()}
                >
                  Create
                </button>
              </div>
            </form>
          </div>

          <p className="hoot-settings-note tabular-nums" data-testid="settings-scaling-summary">
            Effective household multiplier: <strong>×{weightedHouseholdSize}</strong> (
            {household.adults} {household.adults === 1 ? "adult" : "adults"},{" "}
            {household.children} {household.children === 1 ? "child" : "children"}) across{" "}
            {items.filter((i) => i.scalesWithHousehold && !i.isOneTime).length} scaling
            staples.
          </p>

          <div
            className="hoot-member-list"
            data-testid="settings-member-list"
          >
            {household.members.map((member) => {
              const isExpanded = expandedMemberId === member.id;
              const isActiveMember = member.id === household.activeMemberId;
              return (
                <div
                  key={member.id}
                  className="hoot-member-card"
                  data-testid={`settings-member-${member.id}`}
                >
                  <div className="hoot-member-row">
                    <MemberAvatar
                      name={member.name}
                      avatarUrl={member.avatarUrl}
                      preset={member.avatarPreset}
                      size="md"
                    />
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
                    <div className="hoot-member-row-actions">
                      <button
                        type="button"
                        className={`hoot-btn-ghost${isActiveMember ? " is-active" : ""}`}
                        aria-pressed={isActiveMember}
                        onClick={() => setActiveMember(member.id)}
                      >
                        {isActiveMember ? "Active" : "Set active"}
                      </button>
                      <select
                        aria-label={`Role for ${member.name}`}
                        className="hoot-select hoot-member-role-select"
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
                        className={`hoot-btn-ghost${isExpanded ? " is-active" : ""}`}
                        aria-expanded={isExpanded}
                        aria-label={`Edit profile for ${member.name}`}
                        onClick={() => {
                          setAvatarError(null);
                          setExpandedMemberId(isExpanded ? null : member.id);
                        }}
                      >
                        Profile
                      </button>
                      <button
                        type="button"
                        className="hoot-btn-ghost"
                        aria-label={`Remove ${member.name}`}
                        onClick={() => removeMember(member.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div
                      className="hoot-member-profile-panel"
                      data-testid={`member-profile-panel-${member.id}`}
                    >
                      <div className="hoot-member-avatar-editor">
                        <MemberAvatar
                          name={member.name}
                          avatarUrl={member.avatarUrl}
                          preset={member.avatarPreset}
                          size="lg"
                        />
                        <div className="hoot-member-avatar-controls">
                          <label className="hoot-btn-outline hoot-avatar-upload-btn">
                            <span>
                              {member.avatarUrl ? "Change photo" : "Upload photo"}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              aria-label={
                                member.avatarUrl
                                  ? `Change photo for ${member.name}`
                                  : `Upload photo for ${member.name}`
                              }
                              onChange={(event) => {
                                void handleAvatarUpload(member.id, event);
                              }}
                            />
                          </label>
                          {member.avatarUrl && (
                            <button
                              type="button"
                              className="hoot-btn-ghost"
                              onClick={() => {
                                setAvatarError(null);
                                updateMember(member.id, { avatarUrl: undefined });
                              }}
                            >
                              Remove photo
                            </button>
                          )}
                        </div>
                      </div>

                      {avatarError && (
                        <p className="hoot-inline-error" role="alert">
                          {avatarError}
                        </p>
                      )}

                      <div className="hoot-field">
                        <span className="hoot-label">Badge color</span>
                        <div
                          className="hoot-chip-row"
                          role="group"
                          aria-label={`Badge color for ${member.name}`}
                        >
                          {MEMBER_AVATAR_PRESETS.map((preset) => {
                            const activePreset = resolveMemberAvatarPreset(
                              member.name,
                              member.avatarPreset
                            );
                            const selected = activePreset === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                className={`hoot-preset-chip${
                                  selected ? " is-active" : ""
                                }`}
                                aria-pressed={selected}
                                onClick={() =>
                                  updateMember(member.id, { avatarPreset: preset })
                                }
                              >
                                <span
                                  className={`hoot-preset-dot is-${preset}`}
                                  aria-hidden="true"
                                />
                                <span>{AVATAR_PRESET_LABELS[preset]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="hoot-field">
                        <label
                          htmlFor={`member-note-${member.id}`}
                          className="hoot-label"
                        >
                          Profile note for {member.name}
                        </label>
                        <input
                          id={`member-note-${member.id}`}
                          type="text"
                          className="hoot-input"
                          placeholder="e.g. Dairy-free, oat milk drinker"
                          defaultValue={member.dietaryNote ?? ""}
                          key={`${member.id}:note:${member.dietaryNote ?? ""}`}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.currentTarget.blur();
                            } else if (event.key === "Escape") {
                              event.currentTarget.value = member.dietaryNote ?? "";
                              event.currentTarget.blur();
                            }
                          }}
                          onBlur={(event) => {
                            const trimmed = event.target.value.trim();
                            if (trimmed !== (member.dietaryNote ?? "")) {
                              updateMember(member.id, {
                                dietaryNote: trimmed || undefined,
                              });
                            } else {
                              event.target.value = member.dietaryNote ?? "";
                            }
                          }}
                        />
                      </div>

                      <div className="hoot-settings-grid">
                        <div className="hoot-field">
                          <label
                            htmlFor={`member-tag-${member.id}`}
                            className="hoot-label"
                          >
                            Role tag
                          </label>
                          <input
                            id={`member-tag-${member.id}`}
                            type="text"
                            className="hoot-input"
                            placeholder="e.g. Pantry Lead"
                            defaultValue={member.statusTag ?? ""}
                            key={`${member.id}:tag:${member.statusTag ?? ""}`}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.currentTarget.blur();
                              } else if (event.key === "Escape") {
                                event.currentTarget.value = member.statusTag ?? "";
                                event.currentTarget.blur();
                              }
                            }}
                            onBlur={(event) => {
                              const trimmed = event.target.value.trim();
                              if (trimmed !== (member.statusTag ?? "")) {
                                updateMember(member.id, {
                                  statusTag: trimmed || undefined,
                                });
                              }
                            }}
                          />
                        </div>

                        <div className="hoot-field">
                          <label
                            htmlFor={`member-store-${member.id}`}
                            className="hoot-label"
                          >
                            Preferred store
                          </label>
                          <input
                            id={`member-store-${member.id}`}
                            type="text"
                            className="hoot-input"
                            placeholder="e.g. Trader Joe's"
                            defaultValue={member.preferredStore ?? ""}
                            key={`${member.id}:store:${member.preferredStore ?? ""}`}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.currentTarget.blur();
                              } else if (event.key === "Escape") {
                                event.currentTarget.value = member.preferredStore ?? "";
                                event.currentTarget.blur();
                              }
                            }}
                            onBlur={(event) => {
                              const trimmed = event.target.value.trim();
                              if (trimmed !== (member.preferredStore ?? "")) {
                                updateMember(member.id, {
                                  preferredStore: trimmed || undefined,
                                });
                              }
                            }}
                          />
                        </div>

                        <div className="hoot-field">
                          <label
                            htmlFor={`member-view-${member.id}`}
                            className="hoot-label"
                          >
                            Default start view
                          </label>
                          <select
                            id={`member-view-${member.id}`}
                            className="hoot-select"
                            value={member.defaultView ?? "today"}
                            onChange={(event) =>
                              updateMember(member.id, {
                                defaultView: event.target.value as MemberDefaultView,
                              })
                            }
                          >
                            <option value="today">Today</option>
                            <option value="shop">Shop</option>
                            <option value="catalog">Catalog</option>
                            <option value="planning">Planning</option>
                          </select>
                        </div>
                      </div>

                      <div className="hoot-field">
                        <span className="hoot-label">
                          Personal allergen flags for {member.name}
                        </span>
                        <div
                          className="hoot-chip-row"
                          role="group"
                          aria-label={`Personal allergens for ${member.name}`}
                        >
                          {COMMON_ALLERGENS.map((allergen) => {
                            const memberAllergens = member.allergens ?? [];
                            const active = memberAllergens.some(
                              (entry) =>
                                normalizeAllergenKey(entry) ===
                                normalizeAllergenKey(allergen)
                            );
                            return (
                              <button
                                key={allergen}
                                type="button"
                                className={`hoot-preset-chip${
                                  active ? " is-active" : ""
                                }`}
                                aria-pressed={active}
                                onClick={() => {
                                  const next = active
                                    ? memberAllergens.filter(
                                        (entry) =>
                                          normalizeAllergenKey(entry) !==
                                          normalizeAllergenKey(allergen)
                                      )
                                    : [...memberAllergens, allergen];
                                  updateMember(member.id, { allergens: next });
                                }}
                              >
                                <span>{allergen}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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
        </section>
        )}
      </div>
    </section>
  );
}
