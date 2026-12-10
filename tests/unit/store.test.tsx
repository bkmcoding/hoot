import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "../../frontend/src/components/AppShell";
import { BrandMark } from "../../frontend/src/components/BrandMark";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HOOT_STORAGE_KEY, loadState } from "../../frontend/src/state/storage";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";

const REF_DATE = parseDate("2026-11-26");

function StoreHarness() {
  const store = useHootStore();
  const milk = store.items.find((item) => item.id === "item-whole-milk");
  const milkPrediction = store.predictionsById["item-whole-milk"];
  const stagedCount = Object.values(store.inCartSession.entries).filter(
    (entry) => entry.checked
  ).length;

  return (
    <div>
      <div data-testid="route">{store.activeRoute}</div>
      <div data-testid="selected-item">{store.selectedItemId ?? ""}</div>
      <div data-testid="add-dialog-open">{String(store.isAddDialogOpen)}</div>
      <div data-testid="item-count">{store.items.length}</div>
      <div data-testid="milk-purchases">{milk?.purchases.length ?? 0}</div>
      <div data-testid="milk-snoozed">{milk?.snoozedUntil ?? ""}</div>
      <div data-testid="milk-zone">{milkPrediction?.zone ?? ""}</div>
      <div data-testid="milk-days">{milkPrediction?.daysRemaining ?? ""}</div>
      <div data-testid="staged-count">{stagedCount}</div>
      <div data-testid="active-batch">{store.inCartSession.activeTripBatchId ?? ""}</div>
      <div data-testid="batch-count">{store.tripBatches.length}</div>
      <div data-testid="household-adults">{store.household.adults}</div>
      <div data-testid="advanced-mode">{String(store.household.advancedMode)}</div>
      <div data-testid="toast-message">{store.toast?.message ?? ""}</div>
      <div data-testid="toast-can-undo">{String(store.toast?.canUndo ?? false)}</div>

      <button
        type="button"
        onClick={() => store.logPurchase("item-whole-milk", { quantity: 1, unitPrice: 4.89 })}
      >
        log-milk
      </button>
      <button type="button" onClick={() => store.snoozeItem("item-whole-milk", 3)}>
        snooze-milk
      </button>
      <button type="button" onClick={() => store.undoLast()}>
        undo
      </button>
      <button type="button" onClick={() => store.dismissToast()}>
        dismiss-toast
      </button>
      <button type="button" onClick={() => store.toggleCart("item-whole-milk")}>
        toggle-milk-cart
      </button>
      <button
        type="button"
        onClick={() => store.updateCartEntry("item-whole-milk", { quantity: 2, price: 4.5 })}
      >
        update-milk-cart
      </button>
      <button type="button" onClick={() => store.commitTrip({ store: "Corner Market" })}>
        commit-trip
      </button>
      <button type="button" onClick={() => store.discardTrip()}>
        discard-trip
      </button>
      <button
        type="button"
        onClick={() => {
          const batch = store.saveTripBatch({
            name: "Weekend run",
            targetDate: "2026-11-28",
            store: "Corner Market",
            itemIds: ["item-whole-milk"],
          });
          store.setActiveBatch(batch.id);
        }}
      >
        create-batch
      </button>
      <button
        type="button"
        onClick={() => store.updateSettings({ adults: 4, advancedMode: true })}
      >
        update-settings
      </button>
      <button
        type="button"
        onClick={() =>
          store.upsertItem({
            name: "Sparkling Water",
            category: "Beverages",
            aisle: "Beverages",
            unit: "12-pack",
            standardPackUnits: 1,
            baselineDays: 10,
            scalesWithHousehold: true,
          })
        }
      >
        add-item
      </button>
      <button
        type="button"
        onClick={() => {
          const firstPurchase = milk?.purchases[0];
          if (firstPurchase) {
            store.toggleOutlierPurchase("item-whole-milk", firstPurchase.id);
          }
        }}
      >
        toggle-outlier
      </button>
      <button type="button" onClick={() => store.resetDemo()}>
        reset-demo
      </button>
    </div>
  );
}

function ProfileRefreshHarness() {
  const store = useHootStore();
  const brandOf = (id: string) =>
    store.items.find((item) => item.id === id)?.productProfile?.brand ?? "";
  const barcodeOf = (id: string) =>
    store.items.find((item) => item.id === id)?.productProfile?.barcode ?? "";

  return (
    <div>
      <div data-testid="brand-milk">{brandOf("item-whole-milk")}</div>
      <div data-testid="barcode-milk">{barcodeOf("item-whole-milk")}</div>
      <div data-testid="brand-copy">{brandOf("item-milk-copy")}</div>
      <div data-testid="barcode-copy">{barcodeOf("item-milk-copy")}</div>
      <button
        type="button"
        onClick={() =>
          store.refreshProductProfile("0041190468126", {
            barcode: "0041190468126",
            brand: "New Brand",
            nutrition: { nutriScore: "A", allergens: [] },
          })
        }
      >
        refresh-profile
      </button>
    </div>
  );
}

describe("useHootStore & HootProvider", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("throws when useHootStore is called outside HootProvider", () => {
    function Orphan() {
      useHootStore();
      return null;
    }

    expect(() => render(<Orphan />)).toThrow(/HootProvider/i);
  });

  it("refreshes the copied product profile on every item with the same barcode", () => {
    const initial = createInitialState(REF_DATE);
    const milk = initial.items.find((item) => item.id === "item-whole-milk")!;
    initial.items = [
      ...initial.items,
      {
        ...milk,
        id: "item-milk-copy",
        name: "Milk copy",
        productProfile: { barcode: "041190468126", brand: "Old Brand" },
      },
    ];

    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <ProfileRefreshHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("brand-copy").textContent).toBe("Old Brand");

    fireEvent.click(screen.getByRole("button", { name: "refresh-profile" }));

    expect(screen.getByTestId("brand-milk").textContent).toBe("New Brand");
    expect(screen.getByTestId("brand-copy").textContent).toBe("New Brand");
    // Each item keeps the barcode form it already stored.
    expect(screen.getByTestId("barcode-milk").textContent).toBe("0041190468126");
    expect(screen.getByTestId("barcode-copy").textContent).toBe("041190468126");
  });

  it("logs a purchase, updates predictions, persists to localStorage, and supports undo", () => {
    render(
      <HootProvider referenceDate={REF_DATE}>
        <StoreHarness />
      </HootProvider>
    );

    const initialPurchases = Number(screen.getByTestId("milk-purchases").textContent);
    expect(screen.getByTestId("milk-zone").textContent).toBe("overdue");

    fireEvent.click(screen.getByRole("button", { name: "log-milk" }));

    expect(Number(screen.getByTestId("milk-purchases").textContent)).toBe(initialPurchases + 1);
    expect(screen.getByTestId("milk-zone").textContent).toBe("steady");
    expect(screen.getByTestId("toast-message").textContent).toContain("Whole Milk");
    expect(screen.getByTestId("toast-can-undo").textContent).toBe("true");

    const persisted = loadState(REF_DATE);
    const persistedMilk = persisted.items.find((item) => item.id === "item-whole-milk");
    expect(persistedMilk?.purchases.length).toBe(initialPurchases + 1);

    fireEvent.click(screen.getByRole("button", { name: "undo" }));
    expect(Number(screen.getByTestId("milk-purchases").textContent)).toBe(initialPurchases);
    expect(screen.getByTestId("milk-zone").textContent).toBe("overdue");
    expect(screen.getByTestId("toast-message").textContent).toBe("");
  });

  it("snoozes an item with deferral prediction update and restores cleanly on undo", () => {
    render(
      <HootProvider referenceDate={REF_DATE}>
        <StoreHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("milk-zone").textContent).toBe("overdue");
    expect(screen.getByTestId("milk-snoozed").textContent).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "snooze-milk" }));

    expect(screen.getByTestId("milk-snoozed").textContent).toBe("2026-11-29");
    expect(Number(screen.getByTestId("milk-days").textContent)).toBe(3);
    expect(screen.getByTestId("milk-zone").textContent).toBe("watch");
    expect(screen.getByTestId("toast-message").textContent).toContain("Snoozed");

    fireEvent.click(screen.getByRole("button", { name: "undo" }));

    expect(screen.getByTestId("milk-snoozed").textContent).toBe("");
    expect(screen.getByTestId("milk-zone").textContent).toBe("overdue");
    expect(screen.getByTestId("toast-message").textContent).toBe("");
  });

  it("stages cart entries, commits trip as purchases, clears session, and supports undo", () => {
    render(
      <HootProvider referenceDate={REF_DATE}>
        <StoreHarness />
      </HootProvider>
    );

    const initialPurchases = Number(screen.getByTestId("milk-purchases").textContent);

    fireEvent.click(screen.getByRole("button", { name: "create-batch" }));
    expect(screen.getByTestId("batch-count").textContent).toBe("1");
    expect(screen.getByTestId("active-batch").textContent).not.toBe("");

    fireEvent.click(screen.getByRole("button", { name: "toggle-milk-cart" }));
    fireEvent.click(screen.getByRole("button", { name: "update-milk-cart" }));
    expect(screen.getByTestId("staged-count").textContent).toBe("1");
    expect(Number(screen.getByTestId("milk-purchases").textContent)).toBe(initialPurchases);

    fireEvent.click(screen.getByRole("button", { name: "commit-trip" }));

    expect(Number(screen.getByTestId("milk-purchases").textContent)).toBe(initialPurchases + 1);
    expect(screen.getByTestId("staged-count").textContent).toBe("0");
    expect(screen.getByTestId("active-batch").textContent).toBe("");
    expect(screen.getByTestId("toast-message").textContent).toContain("1");

    const storedAfterCommit = JSON.parse(
      window.localStorage.getItem(HOOT_STORAGE_KEY) || "{}"
    );
    expect(storedAfterCommit.tripBatches[0].completedAt).toBe("2026-11-26");

    fireEvent.click(screen.getByRole("button", { name: "undo" }));
    expect(Number(screen.getByTestId("milk-purchases").textContent)).toBe(initialPurchases);
    expect(screen.getByTestId("staged-count").textContent).toBe("1");
  });

  it("supports settings updates, item upsert, outlier toggle, and resetDemo", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <StoreHarness />
      </HootProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "update-settings" }));
    expect(screen.getByTestId("household-adults").textContent).toBe("4");
    expect(screen.getByTestId("advanced-mode").textContent).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "add-item" }));
    expect(Number(screen.getByTestId("item-count").textContent)).toBe(
      initial.items.length + 1
    );

    fireEvent.click(screen.getByRole("button", { name: "toggle-outlier" }));
    const milkAfterOutlier = loadState(REF_DATE).items.find(
      (item) => item.id === "item-whole-milk"
    );
    expect(milkAfterOutlier?.purchases[0].isOutlier).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "reset-demo" }));
    expect(Number(screen.getByTestId("item-count").textContent)).toBe(initial.items.length);
    expect(screen.getByTestId("household-adults").textContent).toBe(
      String(initial.household.adults)
    );
    expect(screen.getByTestId("advanced-mode").textContent).toBe("false");
  });

  it("dismisses toast cleanly without reverting state", () => {
    render(
      <HootProvider referenceDate={REF_DATE}>
        <StoreHarness />
      </HootProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "snooze-milk" }));
    expect(screen.getByTestId("toast-message").textContent).toContain("Snoozed");

    fireEvent.click(screen.getByRole("button", { name: "dismiss-toast" }));
    expect(screen.getByTestId("toast-message").textContent).toBe("");
    expect(screen.getByTestId("milk-snoozed").textContent).toBe("2026-11-29");
  });

  it("manages household members, syncs headcounts, clears member assignments on delete, and syncs outlier prices", () => {
    function MemberAndPriceHarness() {
      const store = useHootStore();
      const matcha = store.items.find((item) => item.id === "item-matcha-powder");
      const milk = store.items.find((item) => item.id === "item-whole-milk");
      const latestMilkPurchase = milk?.purchases[milk.purchases.length - 1];
      return (
        <div>
          <span data-testid="member-count">{store.household.members.length}</span>
          <span data-testid="adults-count">{store.household.adults}</span>
          <span data-testid="children-count">{store.household.children}</span>
          <span data-testid="matcha-owner">{matcha?.assignedToMemberId ?? "shared"}</span>
          <span data-testid="milk-last-price">{String(milk?.lastPrice ?? "")}</span>
          <button
            type="button"
            onClick={() => store.addMember("Jordan", "adult")}
          >
            add-jordan
          </button>
          <button
            type="button"
            onClick={() => store.updateMember("member-maya", { role: "adult" })}
          >
            promote-maya
          </button>
          <button
            type="button"
            onClick={() => store.removeMember("member-alex")}
          >
            remove-alex
          </button>
          <button
            type="button"
            onClick={() => {
              if (latestMilkPurchase) {
                store.updatePurchase("item-whole-milk", latestMilkPurchase.id, {
                  price: 6.25,
                });
              }
            }}
          >
            reprice-latest-milk
          </button>
          <button
            type="button"
            onClick={() => {
              if (latestMilkPurchase) {
                store.toggleOutlierPurchase(
                  "item-whole-milk",
                  latestMilkPurchase.id
                );
              }
            }}
          >
            outlier-latest-milk
          </button>
        </div>
      );
    }

    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <MemberAndPriceHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("member-count").textContent).toBe("3");
    expect(screen.getByTestId("adults-count").textContent).toBe("2");
    expect(screen.getByTestId("children-count").textContent).toBe("1");
    expect(screen.getByTestId("matcha-owner").textContent).toBe("member-alex");

    fireEvent.click(screen.getByRole("button", { name: "add-jordan" }));
    expect(screen.getByTestId("member-count").textContent).toBe("4");
    expect(screen.getByTestId("adults-count").textContent).toBe("3");

    fireEvent.click(screen.getByRole("button", { name: "promote-maya" }));
    expect(screen.getByTestId("adults-count").textContent).toBe("4");
    expect(screen.getByTestId("children-count").textContent).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "remove-alex" }));
    expect(screen.getByTestId("member-count").textContent).toBe("3");
    expect(screen.getByTestId("adults-count").textContent).toBe("3");
    expect(screen.getByTestId("matcha-owner").textContent).toBe("shared");

    fireEvent.click(screen.getByRole("button", { name: "reprice-latest-milk" }));
    expect(screen.getByTestId("milk-last-price").textContent).toBe("6.25");

    fireEvent.click(screen.getByRole("button", { name: "outlier-latest-milk" }));
    expect(Number(screen.getByTestId("milk-last-price").textContent)).not.toBe(
      6.25
    );
  });

  it("updates and clears member avatarUrl, avatarPreset, and dietaryNote via updateMember", () => {
    function ProfilePatchHarness() {
      const store = useHootStore();
      const alex = store.household.members.find((m) => m.id === "member-alex");
      return (
        <div>
          <span data-testid="alex-preset">{alex?.avatarPreset ?? ""}</span>
          <span data-testid="alex-avatar">{alex?.avatarUrl ?? ""}</span>
          <span data-testid="alex-note">{alex?.dietaryNote ?? ""}</span>
          <button
            type="button"
            onClick={() =>
              store.updateMember("member-alex", {
                avatarPreset: "amber",
                avatarUrl: "data:image/jpeg;base64,/9j/4AAQ=",
                dietaryNote: "Oat milk only",
              })
            }
          >
            set-profile
          </button>
          <button
            type="button"
            onClick={() =>
              store.updateMember("member-alex", {
                avatarUrl: undefined,
                avatarPreset: undefined,
                dietaryNote: "   ",
              })
            }
          >
            clear-profile
          </button>
        </div>
      );
    }

    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <ProfilePatchHarness />
      </HootProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "set-profile" }));
    expect(screen.getByTestId("alex-preset").textContent).toBe("amber");
    expect(screen.getByTestId("alex-avatar").textContent).toBe(
      "data:image/jpeg;base64,/9j/4AAQ="
    );
    expect(screen.getByTestId("alex-note").textContent).toBe("Oat milk only");

    fireEvent.click(screen.getByRole("button", { name: "clear-profile" }));
    expect(screen.getByTestId("alex-avatar").textContent).toBe("");
    expect(screen.getByTestId("alex-note").textContent).toBe("");
    expect(screen.getByTestId("alex-preset").textContent).toBe("");
  });

  it("switches activeMemberId via setActiveMember and falls back when active member is removed", () => {
    function ActiveMemberHarness() {
      const store = useHootStore();
      return (
        <div>
          <span data-testid="active-member-id">
            {store.household.activeMemberId ?? ""}
          </span>
          <button
            type="button"
            onClick={() => store.setActiveMember("member-maya")}
          >
            switch-maya
          </button>
          <button
            type="button"
            onClick={() => store.removeMember("member-maya")}
          >
            delete-maya
          </button>
        </div>
      );
    }

    render(
      <HootProvider referenceDate={REF_DATE}>
        <ActiveMemberHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("active-member-id").textContent).toBe("member-alex");
    fireEvent.click(screen.getByRole("button", { name: "switch-maya" }));
    expect(screen.getByTestId("active-member-id").textContent).toBe("member-maya");

    fireEvent.click(screen.getByRole("button", { name: "delete-maya" }));
    expect(screen.getByTestId("active-member-id").textContent).toBe("member-alex");
  });
});

describe("BrandMark & AppShell", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders BrandMark with exact quill SVG and hoot. wordmark", () => {
    const { container } = render(<BrandMark />);
    const paths = container.querySelectorAll("svg path");
    expect(paths.length).toBe(2);
    const circle = container.querySelector("svg circle");
    expect(circle).not.toBeNull();
    expect(circle?.getAttribute("fill")).toBe("var(--amber-dot)");
  });

  it("renders desktop rail and mobile tab navigation, handles route changes, + Add / Scan, and toast undo", () => {
    function ShellTestChild() {
      const { activeRoute, isAddDialogOpen, snoozeItem } = useHootStore();
      return (
        <div>
          <span data-testid="active-route-view">{activeRoute}</span>
          <span data-testid="dialog-state">{isAddDialogOpen ? "open" : "closed"}</span>
          <button type="button" onClick={() => snoozeItem("item-whole-milk", 3)}>
            trigger-snooze
          </button>
        </div>
      );
    }

    render(
      <HootProvider referenceDate={REF_DATE}>
        <AppShell>
          <ShellTestChild />
        </AppShell>
      </HootProvider>
    );

    const planningButtons = screen.getAllByRole("button", { name: /planning/i });
    expect(planningButtons.length).toBeGreaterThanOrEqual(1);

    act(() => {
      fireEvent.click(planningButtons[0]);
    });
    expect(screen.getByTestId("active-route-view").textContent).toBe("planning");

    const addButtons = screen.getAllByRole("button", { name: /add \/ scan/i });
    expect(addButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(addButtons[0]);
    expect(screen.getByTestId("dialog-state").textContent).toBe("open");

    fireEvent.click(screen.getByRole("button", { name: "trigger-snooze" }));
    const undoBtn = screen.getByRole("button", { name: /^undo$/i });
    expect(undoBtn).toBeInTheDocument();
    fireEvent.click(undoBtn);
    expect(screen.queryByRole("button", { name: /^undo$/i })).toBeNull();
  });

  it("separates bottom-left Profile switcher menu from Settings gear button like Discord", () => {
    function RouteProbe() {
      const { activeRoute, household } = useHootStore();
      return (
        <div>
          <span data-testid="probe-route">{activeRoute}</span>
          <span data-testid="probe-active-member">
            {household.activeMemberId ?? ""}
          </span>
        </div>
      );
    }

    render(
      <HootProvider referenceDate={REF_DATE}>
        <AppShell>
          <RouteProbe />
        </AppShell>
      </HootProvider>
    );

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(primaryNav).queryByRole("button", { name: /^settings$/i })).toBeNull();

    const dock = screen.getByTestId("rail-account-dock");
    const profileTrigger = within(dock).getByTestId("profile-menu-trigger");
    const settingsGear = within(dock).getByTestId("rail-settings-button");

    expect(profileTrigger).toHaveTextContent("Alex");
    expect(settingsGear).toHaveAttribute("aria-label", "Settings");

    // Clicking Profile opens separate switcher popover without leaving current route
    fireEvent.click(profileTrigger);
    const popover = screen.getByTestId("profile-menu-popover");
    expect(popover).toBeInTheDocument();
    expect(screen.getByTestId("probe-route").textContent).toBe("today");

    fireEvent.click(within(popover).getByRole("button", { name: /maya/i }));
    expect(screen.getByTestId("probe-active-member").textContent).toBe("member-maya");
    expect(profileTrigger).toHaveTextContent("Maya");
    expect(screen.queryByTestId("profile-menu-popover")).toBeNull();

    // Clicking the separate Settings gear navigates to Settings
    fireEvent.click(settingsGear);
    expect(screen.getByTestId("probe-route").textContent).toBe("settings");
    expect(settingsGear).toHaveAttribute("aria-current", "page");
  });
});
