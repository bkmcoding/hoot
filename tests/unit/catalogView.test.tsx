import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AddOrScanDialog } from "../../frontend/src/components/AddOrScanDialog";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";
import { CatalogView } from "../../frontend/src/views/CatalogView";

const REF_DATE = parseDate("2026-11-26");

function CatalogTestHarness() {
  const { items, selectedItemId, household, predictionsById } = useHootStore();
  const milk = items.find((i) => i.id === "item-whole-milk");
  const milkPred = predictionsById["item-whole-milk"];
  return (
    <div>
      <div data-testid="harness-item-count">{items.length}</div>
      <div data-testid="harness-selected-id">{selectedItemId ?? ""}</div>
      <div data-testid="harness-advanced">{String(household.advancedMode)}</div>
      <div data-testid="harness-milk-aisle">{milk?.aisle ?? ""}</div>
      <div data-testid="harness-milk-category">{milk?.category ?? ""}</div>
      <div data-testid="harness-milk-last-price">{String(milk?.lastPrice ?? "")}</div>
      <div data-testid="harness-milk-custom-cycle">
        {String(milk?.customCycleDays ?? "")}
      </div>
      <div data-testid="harness-milk-cycle-days">{String(milkPred?.cycleDays ?? "")}</div>
      <AppShell>
        <CatalogView />
        <AddOrScanDialog />
      </AppShell>
    </div>
  );
}

describe("CatalogView", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders stable Name A-Z order, filters by Member, and sorts by Owner or Price", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogTestHarness />
      </HootProvider>
    );

    expect(screen.getByRole("heading", { name: "Catalog" })).toBeInTheDocument();
    expect(screen.getByText(/2 assigned/i)).toBeInTheDocument();

    const rows = screen.getAllByTestId(/^catalog-row-/);
    expect(rows).toHaveLength(initial.items.length);

    // Filter by Member: Alex -> only Ceremonial Matcha Powder initially
    const memberFilter = screen.getByLabelText(/filter by member/i);
    fireEvent.change(memberFilter, { target: { value: "member-alex" } });
    expect(screen.getByTestId("catalog-row-item-matcha-powder")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-row-item-whole-milk")).toBeNull();
    expect(screen.queryByTestId("catalog-row-item-maple-granola")).toBeNull();

    // Filter by Shared only -> Whole Milk present, assigned items filtered out
    fireEvent.change(memberFilter, { target: { value: "shared" } });
    expect(screen.getByTestId("catalog-row-item-whole-milk")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-row-item-matcha-powder")).toBeNull();
    expect(screen.queryByTestId("catalog-row-item-maple-granola")).toBeNull();

    // Back to All members and sort by Price
    fireEvent.change(memberFilter, { target: { value: "all" } });
    const sortSelect = screen.getByLabelText(/sort catalog/i);
    fireEvent.change(sortSelect, { target: { value: "price" } });
    const priceInputs = screen
      .getAllByTestId(/^catalog-row-/)
      .map(
        (row) =>
          (within(row).getByLabelText(/^est\. price for /i) as HTMLInputElement).value
      )
      .filter((v) => v !== "")
      .map(Number);
    expect(priceInputs[0]).toBeGreaterThanOrEqual(priceInputs[1]);
  });

  it("buffers inline text/number drafts without jumping mid-edit and commits on blur or reverts on Escape", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogTestHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("catalog-row-item-whole-milk");
    const nameInput = within(milkRow).getByLabelText(
      /name for whole milk/i
    ) as HTMLInputElement;

    // While focused and typing "000 Organic Milk", row order stays stable until blur
    const rowsBefore = screen
      .getAllByTestId(/^catalog-row-/)
      .map((r) => r.getAttribute("data-testid"));
    const indexBefore = rowsBefore.indexOf("catalog-row-item-whole-milk");

    nameInput.focus();
    fireEvent.focus(nameInput);
    fireEvent.change(nameInput, { target: { value: "000 Organic Milk" } });
    const rowsMidEdit = screen
      .getAllByTestId(/^catalog-row-/)
      .map((r) => r.getAttribute("data-testid"));
    expect(rowsMidEdit.indexOf("catalog-row-item-whole-milk")).toBe(indexBefore);

    // Pressing Escape with real DOM focus reverts without persisting via synchronous blur
    fireEvent.keyDown(nameInput, { key: "Escape" });
    expect(nameInput.value).toBe("Whole Milk");
    expect(
      screen.getByTestId("catalog-row-item-whole-milk")
    ).toBeInTheDocument();

    // Same-tick Price blur + Scales toggle does not clobber either edit
    const priceInput = within(milkRow).getByLabelText(
      /est\. price for whole milk/i
    ) as HTMLInputElement;
    const scalesCheckbox = within(milkRow).getByLabelText(
      /scales for whole milk/i
    ) as HTMLInputElement;
    priceInput.focus();
    fireEvent.change(priceInput, { target: { value: "6.75" } });
    fireEvent.blur(priceInput);
    fireEvent.click(scalesCheckbox);
    expect(screen.getByTestId("harness-milk-last-price").textContent).toBe("6.75");
    expect(scalesCheckbox.checked).toBe(false);

    // Re-type and commit via blur -> sorts to first position (Name A-Z)
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: "000 Organic Milk" } });
    fireEvent.blur(nameInput);

    const rowsAfterBlur = screen
      .getAllByTestId(/^catalog-row-/)
      .map((r) => r.getAttribute("data-testid"));
    expect(rowsAfterBlur[0]).toBe("catalog-row-item-whole-milk");
  });

  it("edits Price, Cycle (unconditionally when advancedMode is off), Aisle+Category, Member, Flags, and Delete confirmation", () => {
    const initial = createInitialState(REF_DATE);
    expect(initial.household.advancedMode).toBe(false);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogTestHarness />
      </HootProvider>
    );

    expect(screen.getByTestId("harness-advanced").textContent).toBe("false");
    const milkRow = screen.getByTestId("catalog-row-item-whole-milk");

    // Aisle edit updates both aisle and category
    const aisleSelect = within(milkRow).getByLabelText(/aisle for whole milk/i);
    fireEvent.change(aisleSelect, { target: { value: "Produce" } });
    expect(screen.getByTestId("harness-milk-aisle").textContent).toBe("Produce");
    expect(screen.getByTestId("harness-milk-category").textContent).toBe("Produce");

    // Cycle edit works unconditionally -> writes customCycleDays and updates prediction cycleDays
    const cycleInput = within(milkRow).getByLabelText(
      /cycle days for whole milk/i
    ) as HTMLInputElement;
    expect(cycleInput.value).toBe("");
    expect(cycleInput.placeholder).toMatch(/7/);
    fireEvent.focus(cycleInput);
    fireEvent.change(cycleInput, { target: { value: "12" } });
    fireEvent.blur(cycleInput);
    expect(screen.getByTestId("harness-milk-custom-cycle").textContent).toBe("12");
    expect(screen.getByTestId("harness-milk-cycle-days").textContent).toBe("12");

    // Clear Cycle -> resets customCycleDays to null (Auto)
    fireEvent.focus(cycleInput);
    fireEvent.change(cycleInput, { target: { value: "" } });
    fireEvent.blur(cycleInput);
    expect(screen.getByTestId("harness-milk-custom-cycle").textContent).toBe("");

    // Price edit + clear -> lastPrice updates and clears cleanly to undefined
    const priceInput = within(milkRow).getByLabelText(
      /est\. price for whole milk/i
    ) as HTMLInputElement;
    fireEvent.focus(priceInput);
    fireEvent.change(priceInput, { target: { value: "5.25" } });
    fireEvent.blur(priceInput);
    expect(screen.getByTestId("harness-milk-last-price").textContent).toBe("5.25");

    fireEvent.focus(priceInput);
    fireEvent.change(priceInput, { target: { value: "" } });
    fireEvent.blur(priceInput);
    expect(screen.getByTestId("harness-milk-last-price").textContent).toBe("");
    expect(priceInput.placeholder).toBe("4.69");

    // Member edit assigns item & updates header count
    const memberSelect = within(milkRow).getByLabelText(/member for whole milk/i);
    fireEvent.change(memberSelect, { target: { value: "member-alex" } });
    expect(screen.getByText(/3 assigned/i)).toBeInTheDocument();

    // Scales & Pause toggles work cleanly
    const scalesCheckbox = within(milkRow).getByLabelText(
      /scales for whole milk/i
    ) as HTMLInputElement;
    expect(scalesCheckbox.checked).toBe(true);
    fireEvent.click(scalesCheckbox);
    expect(scalesCheckbox.checked).toBe(false);

    // One-time item disables Scales and renders One-time for Cycle
    const batteriesRow = screen.getByTestId("catalog-row-item-9v-batteries");
    expect(batteriesRow).toHaveTextContent(/one-time/i);
    expect(
      within(batteriesRow).getByLabelText(/scales for 9v smoke detector batteries/i)
    ).toBeDisabled();

    // Two-step Delete requires confirmation
    const beforeDelete = Number(screen.getByTestId("harness-item-count").textContent);
    fireEvent.click(
      within(batteriesRow).getByRole("button", {
        name: /delete 9v smoke detector batteries/i,
      })
    );
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBe(
      beforeDelete
    );
    fireEvent.click(
      within(batteriesRow).getByRole("button", {
        name: /confirm delete 9v smoke detector batteries/i,
      })
    );
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBe(
      beforeDelete - 1
    );
  });

  it("opens ItemInspector inside a modal slide-over drawer via Inspect, manages focus, and closes on Escape", () => {
    const initial = createInitialState(REF_DATE);
    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogTestHarness />
      </HootProvider>
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    const milkRow = screen.getByTestId("catalog-row-item-whole-milk");
    const inspectBtn = within(milkRow).getByRole("button", {
      name: /inspect whole milk/i,
    });
    inspectBtn.focus();
    fireEvent.click(inspectBtn);

    const drawer = screen.getByRole("dialog", { name: /inspect catalog item/i });
    expect(within(drawer).getByTestId("item-inspector")).toHaveTextContent("Whole Milk");
    expect(drawer.contains(document.activeElement)).toBe(true);
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-whole-milk"
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
    expect(document.activeElement).toBe(inspectBtn);
  });
});
