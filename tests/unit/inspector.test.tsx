import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddOrScanDialog } from "../../frontend/src/components/AddOrScanDialog";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import { HootProvider, useHootStore } from "../../frontend/src/state/useHootStore";
import { CatalogView } from "../../frontend/src/views/CatalogView";
import { TodayView } from "../../frontend/src/views/TodayView";

const REF_DATE = parseDate("2026-11-26");

function CatalogHarness() {
  const { selectedItemId, items, household } = useHootStore();
  return (
    <div>
      <div data-testid="harness-selected-id">{selectedItemId ?? ""}</div>
      <div data-testid="harness-item-count">{items.length}</div>
      <div data-testid="harness-advanced-mode">{String(household.advancedMode)}</div>
      <div data-testid="harness-milk-brand">
        {items.find((item) => item.id === "item-whole-milk")?.productProfile?.brand ?? ""}
      </div>
      <div data-testid="harness-copy-brand">
        {items.find((item) => item.id === "item-milk-copy")?.productProfile?.brand ?? ""}
      </div>
      <AppShell>
        <CatalogView />
        <AddOrScanDialog />
      </AppShell>
    </div>
  );
}

function TodaySplitHarness() {
  const { selectedItemId } = useHootStore();
  return (
    <div>
      <div data-testid="harness-selected-id">{selectedItemId ?? ""}</div>
      <AppShell>
        <TodayView />
        <AddOrScanDialog />
      </AppShell>
    </div>
  );
}

describe("ItemInspector & RhythmTrack", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Rhythm & Prediction metrics strip, RhythmTrack, and updates predicted date when toggling a purchase outlier", () => {
    const initial = createInitialState(REF_DATE);
    // Whole Milk has purchases at -30, -23, -16, -9 (7d cycle -> predicted Nov 24).
    // Let's also give it a recent anomalous purchase or verify toggling outlier on an item with varied gaps.
    initial.items = initial.items.map((item) =>
      item.id === "item-whole-milk"
        ? {
            ...item,
            purchases: [
              { id: "m-1", date: "2026-10-20", quantity: 1, price: 4.59 },
              { id: "m-2", date: "2026-10-27", quantity: 1, price: 4.59 },
              { id: "m-3", date: "2026-11-03", quantity: 1, price: 4.69 },
              { id: "m-4", date: "2026-11-18", quantity: 1, price: 4.69 },
            ],
          }
        : item
    );

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogHarness />
      </HootProvider>
    );

    const milkRow = screen.getByTestId("catalog-row-item-whole-milk");
    fireEvent.click(
      within(milkRow).getByRole("button", { name: /inspect whole milk/i })
    );

    const inspector = screen.getByTestId("item-inspector");
    expect(within(inspector).getByRole("heading", { name: "Whole Milk" })).toBeInTheDocument();

    const rhythmTab = within(inspector).getByRole("tab", {
      name: /rhythm & prediction/i,
    });
    expect(rhythmTab).toHaveAttribute("aria-selected", "true");

    // Hairline-divided metrics strip
    const strip = within(inspector).getByTestId("inspector-metrics-strip");
    expect(strip).toHaveTextContent(/avg cycle/i);
    expect(strip).toHaveTextContent(/confidence/i);
    expect(strip).toHaveTextContent(/typical price/i);
    expect(strip).toHaveTextContent("$4.69");

    // RhythmTrack present
    expect(within(inspector).getByTestId("rhythm-track")).toBeInTheDocument();

    const predictedSummaryBefore = within(inspector).getByTestId(
      "inspector-prediction-summary"
    ).textContent;

    // Toggle outlier on m-4 (Nov 18 -> leaves 7d cycle from Nov 3 -> predicted Nov 10)
    const outlierBtn = within(inspector).getByRole("button", {
      name: /toggle outlier for purchase on 2026-11-18/i,
    });
    expect(outlierBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(outlierBtn);

    expect(outlierBtn).toHaveAttribute("aria-pressed", "true");
    const predictedSummaryAfter = within(inspector).getByTestId(
      "inspector-prediction-summary"
    ).textContent;
    expect(predictedSummaryAfter).not.toBe(predictedSummaryBefore);
    expect(within(inspector).getByTestId("rhythm-track")).toHaveTextContent(
      /1 outlier excluded/i
    );
  });

  it("supports inline purchase editing and Advanced Mode controls + delete confirmation", () => {
    const initial = createInitialState(REF_DATE);
    initial.household.advancedMode = true;

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogHarness />
      </HootProvider>
    );

    const sourdoughRow = screen.getByTestId("catalog-row-item-sourdough-loaf");
    fireEvent.click(
      within(sourdoughRow).getByRole("button", { name: /inspect sourdough loaf/i })
    );

    const inspector = screen.getByTestId("item-inspector");

    // Inline purchase edit
    const firstPurchase = initial.items.find((i) => i.id === "item-sourdough-loaf")!
      .purchases[3];
    const purchaseRow = within(inspector).getByTestId(
      `purchase-row-${firstPurchase.id}`
    );
    fireEvent.click(
      within(purchaseRow).getByRole("button", { name: /edit purchase/i })
    );

    const priceInput = within(purchaseRow).getByLabelText(/price/i);
    fireEvent.change(priceInput, { target: { value: "6.25" } });
    fireEvent.click(within(purchaseRow).getByRole("button", { name: /^save$/i }));

    expect(purchaseRow).toHaveTextContent("$6.25");
    expect(within(inspector).getByTestId("inspector-metrics-strip")).toHaveTextContent(
      "$6.25"
    );
    expect(
      (
        within(screen.getByTestId("catalog-row-item-sourdough-loaf")).getByLabelText(
          /est\. price for sourdough loaf/i
        ) as HTMLInputElement
      ).value
    ).toBe("6.25");

    // Advanced Mode controls: scalesWithHousehold, customCycleDays, pause
    const scalesCheckbox = within(inspector).getByLabelText(
      /scales with household/i
    ) as HTMLInputElement;
    expect(scalesCheckbox.checked).toBe(true);
    fireEvent.click(scalesCheckbox);
    expect(scalesCheckbox.checked).toBe(false);

    const customCycleInput = within(inspector).getByLabelText(/custom cycle \(days\)/i);
    fireEvent.change(customCycleInput, { target: { value: "10" } });
    expect(within(inspector).getByTestId("inspector-metrics-strip")).toHaveTextContent(
      "10d"
    );
    expect(
      (within(inspector).getByLabelText(/scales with household/i) as HTMLInputElement)
        .checked
    ).toBe(false);

    // Pause toggle
    const pauseBtn = within(inspector).getByRole("button", {
      name: /pause tracking/i,
    });
    fireEvent.click(pauseBtn);
    expect(
      within(inspector).getByTestId("inspector-metrics-strip")
    ).toHaveTextContent("Paused");
    expect(
      within(inspector).getByRole("button", { name: /resume tracking/i })
    ).toBeInTheDocument();

    // Delete with confirmation
    const initialCount = Number(screen.getByTestId("harness-item-count").textContent);
    fireEvent.click(within(inspector).getByRole("button", { name: /delete item/i }));
    fireEvent.click(
      within(inspector).getByRole("button", { name: /confirm delete/i })
    );
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBe(
      initialCount - 1
    );
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
  });

  it("loads the stored catalog row, saves a change, and updates every item with that barcode", async () => {
    const initial = createInitialState(REF_DATE);
    const milk = initial.items.find((item) => item.id === "item-whole-milk")!;
    // A second item copied the same barcode and holds an older profile copy.
    initial.items = [
      ...initial.items,
      {
        ...milk,
        id: "item-milk-copy",
        name: "Milk copy",
        productProfile: { ...milk.productProfile, brand: "Old Brand" },
      },
    ];

    let putBody: { name?: string; profile?: { brand?: string } } | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (!url.includes("/api/products")) {
          // Keep the app on its local state.
          return new Response("", { status: 503 });
        }
        if (init?.method === "PUT") {
          putBody = JSON.parse(String(init.body));
          return new Response(JSON.stringify({ profile: putBody?.profile, updatedItems: 2 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.endsWith("/api/products")) {
          return new Response("[]", { status: 200 });
        }
        return new Response(
          JSON.stringify({
            profile: {
              barcode: "0041190468126",
              brand: "Stored Brand",
              packSize: { amount: 1, unit: "gallon", servings: 16 },
              nutrition: { nutriScore: "B", allergens: ["Dairy"] },
            },
            suggestion: {
              name: "Whole Milk (stored)",
              category: "Dairy & Eggs",
              aisle: "Dairy & Eggs",
              unit: "gallon",
              standardPackUnits: 1,
              baselineDays: 7,
              scalesWithHousehold: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    render(
      <HootProvider referenceDate={REF_DATE} initialState={initial} initialRoute="catalog">
        <CatalogHarness />
      </HootProvider>
    );

    fireEvent.click(
      within(screen.getByTestId("catalog-row-item-whole-milk")).getByRole("button", {
        name: /inspect whole milk/i,
      })
    );

    const inspector = screen.getByTestId("item-inspector");
    fireEvent.click(within(inspector).getByRole("tab", { name: /product & nutrition/i }));
    const panel = within(inspector).getByRole("tabpanel", { name: /product & nutrition/i });

    fireEvent.click(within(panel).getByRole("button", { name: /edit details/i }));

    const nameInput = (await within(panel).findByLabelText(/product name/i)) as HTMLInputElement;
    // The form shows the stored catalog row, not the item's own copy.
    expect(nameInput.value).toBe("Whole Milk (stored)");
    expect((within(panel).getByLabelText(/^brand$/i) as HTMLInputElement).value).toBe(
      "Stored Brand"
    );

    fireEvent.change(within(panel).getByLabelText(/^brand$/i), {
      target: { value: "Corrected Brand" },
    });
    fireEvent.click(within(panel).getByRole("button", { name: /save product/i }));

    await waitFor(() =>
      expect(
        within(screen.getByTestId("item-inspector")).getByText(
          /saved to the product catalog/i
        )
      ).toBeInTheDocument()
    );

    expect(putBody?.profile?.brand).toBe("Corrected Brand");
    expect(within(screen.getByTestId("item-inspector")).getByTestId("nutrition-brand")).toHaveTextContent(
      "Corrected Brand"
    );
    expect(screen.getByTestId("harness-milk-brand").textContent).toBe("Corrected Brand");
    expect(screen.getByTestId("harness-copy-brand").textContent).toBe("Corrected Brand");

    vi.unstubAllGlobals();
  });

  it("displays Product & Nutrition metadata, allergen conflict alert, and clean dashes when nutrition fields are missing", () => {
    const initial = createInitialState(REF_DATE);
    initial.household.restrictedAllergens = ["Tree nuts", "Dairy"];

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogHarness />
      </HootProvider>
    );

    // Select Roasted Almond Butter (has full ProductProfile + Tree nuts allergen)
    const almondRow = screen.getByTestId("catalog-row-item-almond-butter");
    fireEvent.click(
      within(almondRow).getByRole("button", {
        name: /inspect roasted almond butter/i,
      })
    );

    const inspector = screen.getByTestId("item-inspector");
    fireEvent.click(
      within(inspector).getByRole("tab", { name: /product & nutrition/i })
    );

    const nutritionPanel = within(inspector).getByRole("tabpanel", {
      name: /product & nutrition/i,
    });

    expect(
      within(nutritionPanel).getByTestId("inspector-allergen-alert")
    ).toHaveTextContent(/tree nuts/i);
    expect(within(nutritionPanel).getByText("0036800412019")).toBeInTheDocument();
    expect(within(nutritionPanel).getByText("Sierra Orchard")).toBeInTheDocument();
    expect(within(nutritionPanel).getByText(/16 oz/i)).toBeInTheDocument();
    expect(within(nutritionPanel).getByText(/14 servings/i)).toBeInTheDocument();
    expect(within(nutritionPanel).getByText(/nutri-score b/i)).toBeInTheDocument();
    expect(within(nutritionPanel).getByText(/nova 3/i)).toBeInTheDocument();
    expect(within(nutritionPanel).getByText(/190 kcal/i)).toBeInTheDocument();
    expect(
      within(nutritionPanel).getByText(/dry roasted california almonds/i)
    ).toBeInTheDocument();

    // Now select Liquid Dish Soap (no productProfile / no nutrition data -> clean dashes)
    const soapRow = screen.getByTestId("catalog-row-item-dish-soap");
    fireEvent.click(
      within(soapRow).getByRole("button", { name: /inspect liquid dish soap/i })
    );

    const soapInspector = screen.getByTestId("item-inspector");
    fireEvent.click(
      within(soapInspector).getByRole("tab", { name: /product & nutrition/i })
    );

    const soapPanel = within(soapInspector).getByRole("tabpanel", {
      name: /product & nutrition/i,
    });
    expect(
      within(soapPanel).queryByTestId("inspector-allergen-alert")
    ).toBeNull();
    expect(within(soapPanel).getByTestId("nutrition-barcode")).toHaveTextContent("—");
    expect(within(soapPanel).getByTestId("nutrition-brand")).toHaveTextContent("—");
    expect(within(soapPanel).getByTestId("nutrition-nutriscore")).toHaveTextContent("—");
    expect(within(soapPanel).getByTestId("nutrition-calories")).toHaveTextContent("—");
    expect(within(soapPanel).getByTestId("nutrition-ingredients")).toHaveTextContent(
      "—"
    );
  });
});

describe("CatalogView & TodayView Split Inspector", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("filters Catalog by search, category, and item type, and clears selection on Back", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="catalog"
      >
        <CatalogHarness />
      </HootProvider>
    );

    expect(screen.getByRole("heading", { name: "Catalog" })).toBeInTheDocument();
    expect(screen.getByTestId("catalog-row-item-whole-milk")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-row-item-9v-batteries")).toBeInTheDocument();
    expect(screen.getByTestId("catalog-row-item-matcha-powder")).toBeInTheDocument();

    // Filter by One-time
    fireEvent.click(screen.getByRole("button", { name: /^one-time$/i }));
    expect(screen.getByTestId("catalog-row-item-9v-batteries")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-row-item-whole-milk")).toBeNull();

    // Back to All + category filter
    fireEvent.click(screen.getByRole("button", { name: /^all$/i }));
    const categorySelect = screen.getByLabelText(/filter by category/i);
    fireEvent.change(categorySelect, { target: { value: "Produce" } });
    expect(screen.getByTestId("catalog-row-item-baby-spinach")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-row-item-whole-milk")).toBeNull();

    // Reset category and search by brand
    fireEvent.change(categorySelect, { target: { value: "all" } });
    const searchInput = screen.getByRole("searchbox", { name: /search catalog/i });
    fireEvent.change(searchInput, { target: { value: "Alder Roasters" } });
    expect(screen.getByTestId("catalog-row-item-coffee-beans")).toBeInTheDocument();
    expect(screen.queryByTestId("catalog-row-item-whole-milk")).toBeNull();

    // Select item and then use Back button to clear selectedItemId
    fireEvent.click(
      within(screen.getByTestId("catalog-row-item-coffee-beans")).getByRole(
        "button",
        { name: /inspect whole bean espresso coffee/i }
      )
    );
    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-coffee-beans"
    );

    const inspector = screen.getByTestId("item-inspector");
    fireEvent.click(within(inspector).getByRole("button", { name: /back/i }));
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
  });

  it("hides empty inspector placeholder by default and opens/closes Split ItemInspector on TodayView", () => {
    const initial = createInitialState(REF_DATE);

    render(
      <HootProvider
        referenceDate={REF_DATE}
        initialState={initial}
        initialRoute="today"
      >
        <TodaySplitHarness />
      </HootProvider>
    );

    // No empty "No item selected" placeholder is rendered by default on Today
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
    expect(screen.queryByTestId("inspector-empty")).toBeNull();
    expect(screen.queryByText("No item selected")).toBeNull();
    expect(screen.queryByTestId("item-inspector")).toBeNull();

    const milkRow = screen.getByTestId("today-row-item-whole-milk");
    fireEvent.click(within(milkRow).getByText("Whole Milk"));

    expect(screen.getByTestId("harness-selected-id").textContent).toBe(
      "item-whole-milk"
    );
    const inspector = screen.getByTestId("item-inspector");
    expect(
      within(inspector).getByRole("heading", { name: "Whole Milk" })
    ).toBeInTheDocument();
    expect(within(inspector).getByTestId("horizon-lane")).toBeInTheDocument();
    expect(within(inspector).getByTestId("rhythm-track")).toBeInTheDocument();

    // Closing via the desktop Close inspector button clears selection without flashing "No item selected"
    fireEvent.click(
      within(inspector).getByRole("button", { name: /close inspector/i })
    );
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
    expect(screen.queryByTestId("item-inspector")).toBeNull();
    expect(screen.queryByText("No item selected")).toBeNull();

    // Re-opening and clicking the same row toggles it closed cleanly
    fireEvent.click(within(milkRow).getByText("Whole Milk"));
    expect(screen.getByTestId("item-inspector")).toBeInTheDocument();
    fireEvent.click(within(milkRow).getByText("Whole Milk"));
    expect(screen.getByTestId("harness-selected-id").textContent).toBe("");
    expect(screen.queryByTestId("item-inspector")).toBeNull();
  });
});
