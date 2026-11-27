import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HOOT_STORAGE_KEY } from "../../frontend/src/state/storage";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";
import { ShopView } from "../../frontend/src/views/ShopView";

const REF_DATE = parseDate("2026-11-26");

function ShopHarness() {
  const { items, inCartSession, activeRoute } = useHootStore();
  const milk = items.find((item) => item.id === "item-whole-milk");
  const eggs = items.find((item) => item.id === "item-eggs");

  return (
    <div>
      <div data-testid="harness-route">{activeRoute}</div>
      <div data-testid="harness-milk-purchases">{milk?.purchases.length ?? 0}</div>
      <div data-testid="harness-eggs-purchases">{eggs?.purchases.length ?? 0}</div>
      <div data-testid="harness-staged-count">
        {Object.values(inCartSession.entries).filter((entry) => entry.checked).length}
      </div>
      <AppShell>
        <ShopView />
      </AppShell>
    </div>
  );
}

describe("ShopView", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("stages checked items in-cart without committing purchases and persists across localStorage", () => {
    const initial = createInitialState(REF_DATE);
    initial.household.restrictedAllergens = ["Eggs"];

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    expect(screen.getByRole("heading", { name: "Shop" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dairy & Eggs" })).toBeInTheDocument();

    const finishBtn = screen.getByRole("button", { name: /^finish trip$/i });
    expect(finishBtn).toBeDisabled();

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    const eggsRow = screen.getByTestId("shop-row-item-eggs");
    expect(within(eggsRow).getByText(/allergen: eggs/i)).toBeInTheDocument();

    const initialMilkPurchases = Number(
      screen.getByTestId("harness-milk-purchases").textContent
    );

    const milkCheckbox = within(milkRow).getByRole("checkbox", {
      name: /stage whole milk in cart/i,
    });
    expect(milkCheckbox).not.toBeChecked();
    fireEvent.click(milkCheckbox);

    expect(milkCheckbox).toBeChecked();
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("1");
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkPurchases
    );

    const activeFinishBtn = screen.getByRole("button", { name: /finish trip \(1\)/i });
    expect(activeFinishBtn).toBeEnabled();

    const persistedRaw = window.localStorage.getItem(HOOT_STORAGE_KEY);
    expect(persistedRaw).not.toBeNull();
    const persisted = JSON.parse(persistedRaw as string);
    expect(persisted.inCartSession.entries["item-whole-milk"]?.checked).toBe(true);
  });

  it("supports inline quantity and price editing without opening a modal", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("checkbox", { name: /stage whole milk in cart/i })
    );

    const editBtn = within(milkRow).getByRole("button", {
      name: /edit quantity and price for whole milk/i,
    });
    fireEvent.click(editBtn);

    expect(screen.queryByRole("dialog")).toBeNull();

    const qtyInput = within(milkRow).getByLabelText(/quantity for whole milk/i);
    const priceInput = within(milkRow).getByLabelText(/unit price for whole milk/i);

    fireEvent.change(qtyInput, { target: { value: "2" } });
    fireEvent.change(priceInput, { target: { value: "5.25" } });

    expect(milkRow).toHaveTextContent("$10.50");
    expect(screen.getByTestId("shop-summary-strip")).toHaveTextContent("$10.50");
  });

  it("preserves standardPackUnits > 1 when editing only unit price on an unstaged item", () => {
    const initial = createInitialState(REF_DATE);
    initial.items = initial.items.map((item) =>
      item.id === "item-whole-milk"
        ? { ...item, standardPackUnits: 3, lastPrice: 4.0 }
        : item
    );

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    expect(milkRow).toHaveTextContent("3 gallon");
    expect(milkRow).toHaveTextContent("$12.00");

    fireEvent.click(
      within(milkRow).getByRole("button", {
        name: /edit quantity and price for whole milk/i,
      })
    );

    const qtyInput = within(milkRow).getByLabelText(
      /quantity for whole milk/i
    ) as HTMLInputElement;
    const priceInput = within(milkRow).getByLabelText(/unit price for whole milk/i);

    fireEvent.change(priceInput, { target: { value: "5.00" } });

    expect(qtyInput.value).toBe("3");
    expect(milkRow).toHaveTextContent("3 gallon");
    expect(milkRow).toHaveTextContent("$15.00");

    fireEvent.click(
      within(milkRow).getByRole("checkbox", { name: /stage whole milk in cart/i })
    );
    expect(screen.getByTestId("shop-summary-strip")).toHaveTextContent("$15.00");
  });

  it("hides skipped items under a collapsed skipped section and restores on unskip", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("button", {
        name: /skip whole milk for this trip/i,
      })
    );

    expect(screen.queryByTestId("shop-row-item-whole-milk")).toBeNull();

    const skippedToggle = screen.getByRole("button", {
      name: /skipped for this trip \(1\)/i,
    });
    expect(skippedToggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(skippedToggle);
    expect(skippedToggle).toHaveAttribute("aria-expanded", "true");

    const skippedRow = screen.getByTestId("shop-skipped-item-whole-milk");
    expect(skippedRow).toBeInTheDocument();

    fireEvent.click(
      within(skippedRow).getByRole("button", { name: /unskip whole milk/i })
    );

    expect(screen.getByTestId("shop-row-item-whole-milk")).toBeInTheDocument();
  });

  it("pulls an on-track item into the active shop roster", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    expect(screen.queryByTestId("shop-row-item-olive-oil")).toBeNull();

    const pullInToggle = screen.getByRole("button", {
      name: /pull in on-track items/i,
    });
    fireEvent.click(pullInToggle);

    const candidateRow = screen.getByTestId("shop-pullin-item-olive-oil");
    fireEvent.click(
      within(candidateRow).getByRole("button", {
        name: /pull extra virgin olive oil into trip/i,
      })
    );

    expect(screen.getByTestId("shop-row-item-olive-oil")).toBeInTheDocument();
  });

  it("commits staged purchases on Finish trip and renders a clean summary receipt with zero prediction rating prompts", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const initialMilkPurchases = Number(
      screen.getByTestId("harness-milk-purchases").textContent
    );
    const initialEggsPurchases = Number(
      screen.getByTestId("harness-eggs-purchases").textContent
    );

    // Stage Whole Milk (qty 2 @ $5.00 = $10.00) and Eggs (qty 1 @ $6.49 = $6.49)
    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("checkbox", { name: /stage whole milk in cart/i })
    );
    fireEvent.click(
      within(milkRow).getByRole("button", {
        name: /edit quantity and price for whole milk/i,
      })
    );
    fireEvent.change(within(milkRow).getByLabelText(/quantity for whole milk/i), {
      target: { value: "2" },
    });
    fireEvent.change(within(milkRow).getByLabelText(/unit price for whole milk/i), {
      target: { value: "5.00" },
    });

    const eggsRow = screen.getByTestId("shop-row-item-eggs");
    fireEvent.click(
      within(eggsRow).getByRole("checkbox", {
        name: /stage pasture-raised eggs in cart/i,
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /finish trip \(2\)/i }));

    // Purchases committed & staged count cleared
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkPurchases + 1
    );
    expect(Number(screen.getByTestId("harness-eggs-purchases").textContent)).toBe(
      initialEggsPurchases + 1
    );
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("0");

    // Clean summary receipt displayed
    const receipt = screen.getByTestId("shop-trip-receipt");
    expect(receipt).toBeInTheDocument();
    expect(receipt).toHaveTextContent(/2 items/i);
    expect(receipt).toHaveTextContent("$16.49");
    expect(receipt).toHaveTextContent("Whole Milk");
    expect(receipt).toHaveTextContent("Pasture-Raised Eggs");

    // Zero post-trip prediction rating prompts
    expect(receipt.textContent).not.toMatch(
      /was hoot right|accurate|rate prediction|how did we do/i
    );
  });

  it("discards a staged shopping run without committing purchases", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("checkbox", { name: /stage whole milk in cart/i })
    );
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: /discard run/i }));
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("0");
    expect(
      within(screen.getByTestId("shop-row-item-whole-milk")).getByRole("checkbox", {
        name: /stage whole milk in cart/i,
      })
    ).not.toBeChecked();
  });

  it("clears the Trip complete receipt and restores the staged run when Undo is clicked on the post-trip toast", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="shop"
      >
        <ShopHarness />
      </HootProvider>
    );

    const initialMilkPurchases = Number(
      screen.getByTestId("harness-milk-purchases").textContent
    );

    const milkRow = screen.getByTestId("shop-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("checkbox", { name: /stage whole milk in cart/i })
    );
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("1");

    fireEvent.click(screen.getByRole("button", { name: /finish trip \(1\)/i }));

    expect(screen.getByTestId("shop-trip-receipt")).toBeInTheDocument();
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkPurchases + 1
    );
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: /^undo$/i }));

    expect(screen.queryByTestId("shop-trip-receipt")).toBeNull();
    expect(screen.getByRole("heading", { name: "Shop" })).toBeInTheDocument();
    expect(Number(screen.getByTestId("harness-milk-purchases").textContent)).toBe(
      initialMilkPurchases
    );
    expect(screen.getByTestId("harness-staged-count").textContent).toBe("1");
    expect(
      within(screen.getByTestId("shop-row-item-whole-milk")).getByRole("checkbox", {
        name: /stage whole milk in cart/i,
      })
    ).toBeChecked();
  });
});
