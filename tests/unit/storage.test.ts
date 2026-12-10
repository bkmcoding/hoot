import { beforeEach, describe, expect, it, vi } from "vitest";
import { clientPredictionProvider, parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import {
  countMemberRoles,
  CURRENT_STATE_VERSION,
  HOOT_STORAGE_KEY,
  loadState,
  resetState,
  saveState,
} from "../../frontend/src/state/storage";

describe("createInitialState (seedData)", () => {
  it("creates ~18 realistic date-relative items spanning all urgency zones, cold-start, one-offs, and nutrition profiles", () => {
    const ref = parseDate("2026-11-26");
    const state = createInitialState(ref);

    expect(state.version).toBe(CURRENT_STATE_VERSION);
    expect(state.items.length).toBeGreaterThanOrEqual(16);
    expect(state.items.length).toBeLessThanOrEqual(22);

    const zones = new Set(
      state.items.map((item) =>
        clientPredictionProvider.predictItem(item, state.household, ref).zone
      )
    );
    expect(zones).toEqual(new Set(["overdue", "dueSoon", "watch", "steady", "paused"]));

    const coldStartItems = state.items.filter(
      (item) => !item.isOneTime && !item.isPaused && item.purchases.length < 3
    );
    expect(coldStartItems.length).toBeGreaterThanOrEqual(2);

    const oneTimeItems = state.items.filter((item) => item.isOneTime);
    expect(oneTimeItems.length).toBeGreaterThanOrEqual(1);

    const richProfileItems = state.items.filter(
      (item) =>
        Boolean(item.productProfile?.barcode) &&
        Boolean(item.productProfile?.nutrition?.nutriScore) &&
        Boolean(item.productProfile?.nutrition?.novaGroup)
    );
    expect(richProfileItems.length).toBeGreaterThanOrEqual(5);

    // Ensure no legacy demo phrasing leaked into seed names or notes
    const serialized = JSON.stringify(state).toLowerCase();
    expect(serialized).not.toContain("still have some");
    expect(serialized).not.toContain("was hoot right");
    expect(serialized).not.toContain("busy sample");
    expect(serialized).not.toContain("starter sample");
  });
});

describe("storage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("saves and loads HootState cleanly from localStorage", () => {
    const ref = parseDate("2026-11-26");
    const initial = createInitialState(ref);
    const modified = {
      ...initial,
      household: {
        ...initial.household,
        members: [
          ...initial.household.members,
          { id: "member-pat", name: "Pat", role: "adult" as const },
        ],
        adults: 3,
        advancedMode: true,
      },
    };

    saveState(modified);
    const loaded = loadState(ref);

    expect(loaded.version).toBe(CURRENT_STATE_VERSION);
    expect(loaded.household.adults).toBe(3);
    expect(loaded.household.advancedMode).toBe(true);
    expect(loaded.items.length).toBe(initial.items.length);
  });

  it("recovers cleanly to createInitialState() on corrupt JSON", () => {
    const ref = parseDate("2026-11-26");
    window.localStorage.setItem(HOOT_STORAGE_KEY, "{not-valid-json");

    const recovered = loadState(ref);
    const baseline = createInitialState(ref);

    expect(recovered.version).toBe(CURRENT_STATE_VERSION);
    expect(recovered.items.length).toBe(baseline.items.length);
    expect(recovered.household).toEqual(baseline.household);
  });

  it("recovers cleanly when stored version or shape is mismatched", () => {
    const ref = parseDate("2026-11-26");
    window.localStorage.setItem(
      HOOT_STORAGE_KEY,
      JSON.stringify({ version: 999, items: "corrupted" })
    );

    const recovered = loadState(ref);
    expect(recovered.version).toBe(CURRENT_STATE_VERSION);
    expect(Array.isArray(recovered.items)).toBe(true);
    expect(recovered.items.length).toBeGreaterThanOrEqual(16);

    window.localStorage.setItem(
      HOOT_STORAGE_KEY,
      JSON.stringify({ version: CURRENT_STATE_VERSION, items: [{ broken: true }] })
    );
    const recoveredBadItem = loadState(ref);
    expect(recoveredBadItem.items.length).toBeGreaterThanOrEqual(16);
  });

  it("resets storage back to fresh initial state via resetState()", () => {
    const ref = parseDate("2026-11-26");
    const custom = createInitialState(ref);
    custom.household.adults = 5;
    saveState(custom);

    const reset = resetState(ref);
    expect(reset.household.adults).not.toBe(5);
    expect(loadState(ref).household.adults).toBe(reset.household.adults);
  });

  it("handles localStorage quota errors and missing localStorage without crashing", () => {
    const ref = parseDate("2026-11-26");
    const state = createInitialState(ref);

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("QuotaExceededError", "QuotaExceededError");
    });
    expect(() => saveState(state)).not.toThrow();

    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage disabled", "SecurityError");
    });
    expect(() => loadState(ref)).not.toThrow();
    expect(() => saveState(state)).not.toThrow();
    expect(() => resetState(ref)).not.toThrow();
  });

  it("migrates legacy household headcounts lacking members into deterministic placeholder members", () => {
    const ref = parseDate("2026-11-26");
    const baseline = createInitialState(ref);
    const { members: _omit, ...legacyHousehold } = baseline.household;

    window.localStorage.setItem(
      HOOT_STORAGE_KEY,
      JSON.stringify({
        ...baseline,
        household: {
          ...legacyHousehold,
          adults: 3,
          children: 2,
        },
      })
    );

    const loaded = loadState(ref);
    expect(loaded.household.members).toHaveLength(5);
    expect(countMemberRoles(loaded.household.members)).toEqual({
      adults: 3,
      children: 2,
    });
    expect(loaded.household.adults).toBe(3);
    expect(loaded.household.children).toBe(2);
    expect(loaded.items.length).toBe(baseline.items.length);
  });

  it("syncs adults and children from explicit members and normalizes assignedToMemberId", () => {
    const ref = parseDate("2026-11-26");
    const baseline = createInitialState(ref);
    const modified = {
      ...baseline,
      household: {
        ...baseline.household,
        members: [
          { id: "m1", name: "  Taylor  ", role: "adult" as const },
          { id: "m2", name: "", role: "adult" as const },
          { id: "m3", name: "Kid", role: "child" as const },
        ],
        adults: 9,
        children: 9,
      },
      items: baseline.items.map((item, idx) =>
        idx === 0
          ? { ...item, assignedToMemberId: "   " }
          : idx === 1
            ? { ...item, assignedToMemberId: " m1 " }
            : item
      ),
    };

    window.localStorage.setItem(HOOT_STORAGE_KEY, JSON.stringify(modified));
    const loaded = loadState(ref);

    expect(loaded.household.members).toEqual([
      { id: "m1", name: "Taylor", role: "adult" },
      { id: "m3", name: "Kid", role: "child" },
    ]);
    expect(loaded.household.adults).toBe(1);
    expect(loaded.household.children).toBe(1);
    expect(loaded.items[0].assignedToMemberId).toBeNull();
    expect(loaded.items[1].assignedToMemberId).toBe("m1");

    const orphan = {
      ...modified,
      items: modified.items.map((item, idx) =>
        idx === 0 ? { ...item, assignedToMemberId: "member-nonexistent" } : item
      ),
    };
    window.localStorage.setItem(HOOT_STORAGE_KEY, JSON.stringify(orphan));
    expect(loadState(ref).items[0].assignedToMemberId).toBeNull();
  });

  it("sanitizes member avatarPreset, avatarUrl bounds, and dietaryNote cleanly", () => {
    const ref = parseDate("2026-11-26");
    const baseline = createInitialState(ref);
    const smallDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    const oversizedUrl = `data:image/png;base64,${"A".repeat(205_000)}`;

    const withProfiles = {
      ...baseline,
      household: {
        ...baseline.household,
        members: [
          {
            id: "m1",
            name: "Alex",
            role: "adult" as const,
            avatarPreset: "clay" as const,
            avatarUrl: smallDataUrl,
            dietaryNote: "  Dairy-free  ",
          },
          {
            id: "m2",
            name: "Sam",
            role: "adult" as const,
            avatarPreset: "neon-invalid",
            avatarUrl: "https://evil.example/a.png",
            dietaryNote: "   ",
          },
          {
            id: "m3",
            name: "Maya",
            role: "child" as const,
            avatarUrl: oversizedUrl,
          },
        ],
      },
    };

    window.localStorage.setItem(HOOT_STORAGE_KEY, JSON.stringify(withProfiles));
    const loaded = loadState(ref);

    expect(loaded.household.members).toEqual([
      {
        id: "m1",
        name: "Alex",
        role: "adult",
        avatarPreset: "clay",
        avatarUrl: smallDataUrl,
        dietaryNote: "Dairy-free",
      },
      { id: "m2", name: "Sam", role: "adult" },
      { id: "m3", name: "Maya", role: "child" },
    ]);
    expect(loaded.household.activeMemberId).toBe("m1");

    const badActive = {
      ...withProfiles,
      household: {
        ...withProfiles.household,
        activeMemberId: "member-deleted",
      },
    };
    window.localStorage.setItem(HOOT_STORAGE_KEY, JSON.stringify(badActive));
    expect(loadState(ref).household.activeMemberId).toBe("m1");
  });
});
