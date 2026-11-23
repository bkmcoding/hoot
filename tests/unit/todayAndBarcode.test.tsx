import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddOrScanDialog } from "../../frontend/src/components/AddOrScanDialog";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";
import { CatalogView } from "../../frontend/src/views/CatalogView";
import { ShopView } from "../../frontend/src/views/ShopView";
import { TodayView } from "../../frontend/src/views/TodayView";

const REF_DATE = parseDate("2026-11-26");

function TodayAndDialogHarness() {
  const { items, selectedItemId, activeRoute, inCartSession, openAddDialog } =
    useHootStore();
  const milk = items.find((item) => item.id === "item-whole-milk");
  return (
    <div>
      <div data-testid="harness-item-count">{items.length}</div>
      <div data-testid="harness-milk-purchases">{milk?.purchases.length ?? 0}</div>
      <div data-testid="harness-selected-id">{selectedItemId ?? ""}</div>
      <div data-testid="harness-route">{activeRoute}</div>
      <div data-testid="harness-pulled-in">
        {inCartSession.pulledInItemIds.join(",")}
      </div>
      <div data-testid="harness-milk-staged">
        {String(Boolean(inCartSession.entries["item-whole-milk"]?.checked))}
      </div>
      <button type="button" onClick={() => openAddDialog()}>
        open-intake
      </button>
      <AppShell>
        <TodayView />
        <AddOrScanDialog />
      </AppShell>
    </div>
  );
}

function RouteAwareDialogHarness() {
  const { activeRoute, selectedItemId } = useHootStore();
  return (
    <div>
      <div data-testid="harness-route">{activeRoute}</div>
      <div data-testid="harness-selected-id">{selectedItemId ?? ""}</div>
      <AppShell>
        {activeRoute === "today" && <TodayView />}
        {activeRoute === "shop" && <ShopView />}
        {activeRoute === "catalog" && <CatalogView />}
        <AddOrScanDialog />
      </AppShell>
    </div>
  );
}

describe("TodayView", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders overdue and due-soon items with right-aligned tabular dates and 1-tap Log updates purchase count without opening a modal", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start shop run/i })).toBeInTheDocument();

    const milkRow = screen.getByTestId("today-row-item-whole-milk");
    expect(milkRow).toBeInTheDocument();
    expect(within(milkRow).getByText("Overdue")).toBeInTheDocument();
    expect(within(milkRow).getByTestId("due-bar")).toHaveAttribute(
      "data-zone",
      "overdue"
    );

    const timingEl = within(milkRow).getByTestId("today-timing-item-whole-milk");
    expect(timingEl).toHaveClass("tabular-nums");
    expect(timingEl.textContent).toMatch(/overdue|Nov 24/i);

    const initialMilkCount = Number(
      screen.getByTestId("harness-milk-purchases").textContent
    );

    const logBtn = within(milkRow).getByRole("button", {
      name: /log purchase for whole milk/i,
    });
    fireEvent.click(logBtn);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkCount + 1
    );
    expect(screen.getByRole("button", { name: /^undo$/i })).toBeInTheDocument();
  });

  it("keeps On Track items collapsed behind a count toggle, exposes them on expand or search, and supports snooze + row selection", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    expect(screen.queryByTestId("today-row-item-olive-oil")).toBeNull();
    expect(screen.queryByTestId("today-row-item-almond-butter")).toBeNull();

    const toggleBtn = screen.getByRole("button", { name: /on track/i });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    const almondRow = screen.getByTestId("today-row-item-almond-butter");
    expect(almondRow).toBeInTheDocument();
    expect(within(almondRow).getByText(/tree nuts/i)).toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(screen.queryByTestId("today-row-item-almond-butter")).toBeNull();

    const searchInput = screen.getByRole("searchbox", { name: /search today/i });
    fireEvent.change(searchInput, { target: { value: "olive oil" } });
    expect(screen.getByTestId("today-row-item-olive-oil")).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "" } });

    const sourdoughRow = screen.getByTestId("today-row-item-sourdough-loaf");
    fireEvent.click(within(sourdoughRow).getByText("Sourdough Loaf"));
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-sourdough-loaf"
    );

    const snoozeBtn = within(sourdoughRow).getByRole("button", {
      name: /snooze sourdough loaf 3 days/i,
    });
    fireEvent.click(snoozeBtn);
    expect(screen.getByRole("button", { name: /^undo$/i })).toBeInTheDocument();
  });

  it("does not render an empty On Track (0) section when search matches only a Watch item", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    const searchInput = screen.getByRole("searchbox", { name: /search today/i });
    fireEvent.change(searchInput, { target: { value: "almond butter" } });

    expect(screen.getByRole("heading", { name: "Watch" })).toBeInTheDocument();
    expect(screen.getByTestId("today-row-item-almond-butter")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /on track/i })).toBeNull();
    expect(screen.queryByText(/on track \(0\)/i)).toBeNull();
  });

  it("displays assigned household member chips in TodayView and lets AddOrScanDialog assign items", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    const searchInput = screen.getByRole("searchbox", { name: /search today/i });
    fireEvent.change(searchInput, { target: { value: "granola" } });
    expect(screen.getByTestId("today-row-item-maple-granola")).toHaveTextContent(
      /for maya/i
    );

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const dialog = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(dialog).getByLabelText(/^item name/i), {
      target: { value: "Protein Bars" },
    });
    const memberSelect = within(dialog).getByLabelText(/assigned to/i);
    fireEvent.change(memberSelect, { target: { value: "member-alex" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^add item$/i }));

    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(searchInput, { target: { value: "protein bars" } });
    expect(screen.getByTestId("item-inspector")).toHaveTextContent(/for alex/i);
    expect(screen.getAllByText(/for alex/i).length).toBeGreaterThanOrEqual(2);

    const inspectorSelect = within(screen.getByTestId("item-inspector")).getByLabelText(
      /assigned to/i
    );
    fireEvent.change(inspectorSelect, { target: { value: "" } });
    expect(screen.queryByText(/for alex/i)).toBeNull();
  });
});

describe("AddOrScanDialog", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("prevents duplicate creation for existing item barcode and offers Quick-log purchase and Open item actions", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    const initialCount = Number(screen.getByTestId("harness-item-count").textContent);
    const initialMilkPurchases = Number(
      screen.getByTestId("harness-milk-purchases").textContent
    );

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const dialog = screen.getByRole("dialog", { name: /add or scan/i });
    const barcodeInput = within(dialog).getByLabelText(/barcode/i);

    fireEvent.change(barcodeInput, { target: { value: "0041190468126" } });

    expect(within(dialog).getByText(/already tracked in catalog/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/clover valley creamery/i)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /quick-log purchase/i })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /open item/i })
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /^add item$/i })
    ).toBeNull();

    fireEvent.click(
      within(dialog).getByRole("button", { name: /quick-log purchase/i })
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBe(
      initialCount
    );
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkPurchases + 1
    );

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const dialogAgain = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(dialogAgain).getByLabelText(/barcode/i), {
      target: { value: "0041190468126" },
    });
    fireEvent.click(within(dialogAgain).getByRole("button", { name: /open item/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-whole-milk"
    );
  });

  it("auto-fills name, brand, pack size, and nutrition preview when entering a new catalog barcode", async () => {
    // The API is asked first; this stub is offline, so the bundled sample fills the form.
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("API offline");
    }));

    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    const initialCount = Number(screen.getByTestId("harness-item-count").textContent);

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const dialog = screen.getByRole("dialog", { name: /add or scan/i });
    const barcodeInput = within(dialog).getByLabelText(/barcode/i);

    // 0038000138416 = Cinnamon Oat Cereal (not in seed items)
    fireEvent.change(barcodeInput, { target: { value: "0038000138416" } });

    const nameInput = within(dialog).getByLabelText(/^item name/i) as HTMLInputElement;
    const brandInput = within(dialog).getByLabelText(/^brand/i) as HTMLInputElement;
    await waitFor(() => expect(nameInput.value).toBe("Cinnamon Oat Cereal"));
    expect(brandInput.value).toBe("Hearth & Grain");

    const preview = within(dialog).getByTestId("catalog-nutrition-preview");
    expect(preview).toHaveTextContent(/14 oz/i);
    expect(preview).toHaveTextContent(/10 servings/i);
    expect(preview).toHaveTextContent(/nutri-score c/i);
    expect(preview).toHaveTextContent(/nova 4/i);
    expect(preview).toHaveTextContent(/gluten/i);

    fireEvent.click(within(dialog).getByRole("button", { name: /^add item$/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBe(
      initialCount + 1
    );

    vi.unstubAllGlobals();
  });

  it("warns about a failing check digit as soon as the digits are typed", () => {
    // The API never answers in this test, so the warning must come from the typed digits.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {}))
    );

    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const dialog = screen.getByRole("dialog", { name: /add or scan/i });

    // One digit typed wrong on the milk barcode.
    fireEvent.change(within(dialog).getByLabelText(/barcode/i), {
      target: { value: "0041190468127" },
    });

    expect(within(dialog).getByRole("status")).toHaveTextContent(
      /not valid — check the digits/i
    );

    vi.unstubAllGlobals();
  });

  it("keeps an item in pulledInItemIds and staged in cart when Add to Shop is clicked repeatedly", () => {
    const initial = createInitialState(REF_DATE);
    initial.inCartSession.pulledInItemIds = ["item-whole-milk"];

    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const firstDialog = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(firstDialog).getByLabelText(/barcode/i), {
      target: { value: "0041190468126" },
    });
    fireEvent.click(within(firstDialog).getByRole("button", { name: /add to shop/i }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("harness-route").textContent).toBe("shop");
    expect(screen.getByTestId("harness-pulled-in").textContent).toContain(
      "item-whole-milk"
    );
    expect(screen.getByTestId("harness-milk-staged").textContent).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "open-intake" }));
    const secondDialog = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(secondDialog).getByLabelText(/barcode/i), {
      target: { value: "0041190468126" },
    });
    fireEvent.click(within(secondDialog).getByRole("button", { name: /add to shop/i }));

    expect(screen.getByTestId("harness-pulled-in").textContent).toContain(
      "item-whole-milk"
    );
    expect(screen.getByTestId("harness-milk-staged").textContent).toBe("true");
  });

  it("navigates from Shop to Catalog and opens the item inspector on Open item and post-create", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <RouteAwareDialogHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("harness-route").textContent).toBe("shop");

    const addButtons = screen.getAllByRole("button", { name: /\+ add \/ scan/i });
    fireEvent.click(addButtons[0]);

    const dialog = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(dialog).getByLabelText(/barcode/i), {
      target: { value: "0041190468126" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /open item/i }));

    expect(screen.queryByRole("dialog", { name: /add or scan/i })).toBeNull();
    expect(screen.getByTestId("harness-route").textContent).toBe("catalog");
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-whole-milk"
    );
    const inspector = screen.getByTestId("item-inspector");
    expect(inspector).toHaveTextContent("Whole Milk");

    // Switching back to Shop clears selectedItemId so navigation never traps the user
    fireEvent.click(screen.getAllByRole("button", { name: /^shop$/i })[0]);
    expect(screen.getByTestId("harness-route").textContent).toBe("shop");
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");

    // Post-create from Shop navigates to Catalog and opens the new item inspector
    fireEvent.click(screen.getAllByRole("button", { name: /\+ add \/ scan/i })[0]);
    const createDialog = screen.getByRole("dialog", { name: /add or scan/i });
    fireEvent.change(within(createDialog).getByLabelText(/^item name/i), {
      target: { value: "Sparkling Water" },
    });
    fireEvent.click(within(createDialog).getByRole("button", { name: /^add item$/i }));

    expect(screen.queryByRole("dialog", { name: /add or scan/i })).toBeNull();
    expect(screen.getByTestId("harness-route").textContent).toBe("catalog");
    expect(screen.getByTestId("item-inspector")).toHaveTextContent("Sparkling Water");
  });

  it("clears Today split-pane selection when switching to Catalog via AppShell navigation", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="today"
      >
        <RouteAwareDialogHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("today-row-item-whole-milk");
    fireEvent.click(within(milkRow).getByText("Whole Milk"));
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-whole-milk"
    );

    fireEvent.click(screen.getAllByRole("button", { name: /^catalog$/i })[0]);
    expect(screen.getByTestId("harness-route").textContent).toBe("catalog");
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("traps Tab and Shift+Tab focus inside AddOrScanDialog and restores focus to the trigger on close", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial}>
        <TodayAndDialogHarness />
      </HootProvider>
    );

    const trigger = screen.getByRole("button", { name: "open-intake" });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: /add or scan/i });
    const closeBtn = within(dialog).getByRole("button", {
      name: /close add or scan dialog/i,
    });
    const addItemBtn = within(dialog).getByRole("button", { name: /^add item$/i });

    // Tab from the last focusable control wraps back to the first control (Close)
    addItemBtn.focus();
    expect(document.activeElement).toBe(addItemBtn);
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from the first focusable control wraps to the last control (Add item)
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(addItemBtn);

    // Tab when focus escapes outside the dialog returns focus inside the dialog
    trigger.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Closing the dialog restores focus to the original trigger button
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
