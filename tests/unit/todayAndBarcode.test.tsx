import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AddOrScanDialog } from "../../frontend/src/components/AddOrScanDialog";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";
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

    expect(within(dialog).getByText(/already tracked in pantry/i)).toBeInTheDocument();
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

  it("auto-fills name, brand, pack size, and nutrition preview when entering a new catalog barcode", () => {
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
    expect(nameInput.value).toBe("Cinnamon Oat Cereal");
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
});
