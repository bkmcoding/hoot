import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "../../frontend/src/components/AppShell";
import { parseDate } from "../../frontend/src/domain/prediction";
import { createInitialState } from "../../frontend/src/domain/seedData";
import {
  HootProvider,
  useHootStore,
  type HootRoute,
} from "../../frontend/src/state/useHootStore";
import { PlanningView } from "../../frontend/src/views/PlanningView";
import { SettingsView } from "../../frontend/src/views/SettingsView";
import { ShopView } from "../../frontend/src/views/ShopView";
import { TodayView } from "../../frontend/src/views/TodayView";

const REF_DATE = parseDate("2026-11-26");

function IntegratedHarness() {
  const { activeRoute, household, predictionsById, items, tripBatches, setActiveRoute } =
    useHootStore();
  const blueberriesPred = predictionsById["item-frozen-blueberries"];

  return (
    <div>
      <div data-testid="harness-route">{activeRoute}</div>
      <div data-testid="harness-adults">{household.adults}</div>
      <div data-testid="harness-children">{household.children}</div>
      <div data-testid="harness-advanced">{String(household.advancedMode)}</div>
      <div data-testid="harness-recency">{household.recencyWeight}</div>
      <div data-testid="harness-seasonality">{String(household.seasonalityEnabled)}</div>
      <div data-testid="harness-strictness">{household.confidenceStrictness}</div>
      <div data-testid="harness-blueberries-cycle">
        {blueberriesPred ? String(blueberriesPred.cycleDays) : ""}
      </div>
      <div data-testid="harness-item-count">{items.length}</div>
      <div data-testid="harness-batch-count">{tripBatches.length}</div>
      <button type="button" onClick={() => setActiveRoute("today")}>
        Go Today
      </button>
      <button type="button" onClick={() => setActiveRoute("shop")}>
        Go Shop
      </button>
      <button type="button" onClick={() => setActiveRoute("planning")}>
        Go Planning
      </button>
      <button type="button" onClick={() => setActiveRoute("settings")}>
        Go Settings
      </button>
      <AppShell>
        {activeRoute === "today" && <TodayView />}
        {activeRoute === "shop" && <ShopView />}
        {activeRoute === "planning" && <PlanningView />}
        {activeRoute === "settings" && <SettingsView />}
      </AppShell>
    </div>
  );
}

function renderWithRoute(
  initialRoute: HootRoute,
  mutateState?: (state: ReturnType<typeof createInitialState>) => void
) {
  const initial = createInitialState(REF_DATE);
  mutateState?.(initial);

  return render(
    <HootProvider
      referenceDate={REF_DATE}
      initialState={initial}
      initialRoute={initialRoute}
    >
      <IntegratedHarness />
    </HootProvider>
  );
}

describe("PlanningView & SettingsView", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("discloses ML/pattern tuning controls when Advanced Mode is toggled in SettingsView", () => {
    renderWithRoute("settings");

    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();

    const advancedToggle = screen.getByRole("switch", { name: /advanced mode/i });
    expect(advancedToggle).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText(/recency/i)).toBeNull();
    expect(screen.queryByRole("switch", { name: /seasonality/i })).toBeNull();
    expect(screen.queryByLabelText(/confidence strictness/i)).toBeNull();

    fireEvent.click(advancedToggle);
    expect(advancedToggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("harness-advanced").textContent).toBe("true");

    const recencyInput = screen.getByLabelText(/recency/i) as HTMLInputElement;
    expect(recencyInput).toBeInTheDocument();
    fireEvent.change(recencyInput, { target: { value: "0.85" } });
    expect(screen.getByTestId("harness-recency").textContent).toBe("0.85");

    const seasonalityToggle = screen.getByRole("switch", { name: /seasonality/i });
    expect(seasonalityToggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(seasonalityToggle);
    expect(seasonalityToggle).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("harness-seasonality").textContent).toBe("true");

    const strictnessSelect = screen.getByLabelText(
      /confidence strictness/i
    ) as HTMLSelectElement;
    fireEvent.change(strictnessSelect, { target: { value: "strict" } });
    expect(screen.getByTestId("harness-strictness").textContent).toBe("strict");
  });

  it("updates predictions and allergen conflict indicators live when household size or allergen flags change", () => {
    renderWithRoute("settings", (initial) => {
      initial.household.restrictedAllergens = [];
    });

    const initialCycle = Number(
      screen.getByTestId("harness-blueberries-cycle").textContent
    );
    expect(initialCycle).toBeGreaterThan(0);

    // Switch to Household & Profiles tab to add/edit members
    fireEvent.click(screen.getByRole("tab", { name: /household & profiles/i }));

    // Add two adult members (Alex, Sam already seeded -> 2 to 4) -> Wild Frozen Blueberries cycleDays shrinks live
    const memberNameInput = screen.getByLabelText(/new member name/i) as HTMLInputElement;
    const memberRoleSelect = screen.getByLabelText(/new member role/i) as HTMLSelectElement;
    const addMemberBtn = screen.getByRole("button", { name: /add member/i });

    fireEvent.change(memberNameInput, { target: { value: "Jordan" } });
    fireEvent.change(memberRoleSelect, { target: { value: "adult" } });
    fireEvent.click(addMemberBtn);

    fireEvent.change(memberNameInput, { target: { value: "Taylor" } });
    fireEvent.click(addMemberBtn);

    expect(screen.getByTestId("harness-adults").textContent).toBe("4");

    const updatedCycle = Number(
      screen.getByTestId("harness-blueberries-cycle").textContent
    );
    expect(updatedCycle).toBeLessThan(initialCycle);

    // Switch a member's role to Child and remove Taylor -> live headcounts update cleanly
    const jordanRoleSelect = screen.getByLabelText(/role for jordan/i) as HTMLSelectElement;
    fireEvent.change(jordanRoleSelect, { target: { value: "child" } });
    expect(screen.getByTestId("harness-adults").textContent).toBe("3");
    expect(screen.getByTestId("harness-children").textContent).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: /remove taylor/i }));
    expect(screen.getByTestId("harness-adults").textContent).toBe("2");

    // Switch to Dietary & Allergens tab and toggle Dairy allergen flag -> live conflict count updates and TodayView shows allergen badge on Whole Milk
    fireEvent.click(screen.getByRole("tab", { name: /dietary & allergens/i }));
    const dairyCheckbox = screen.getByRole("checkbox", { name: /^dairy$/i });
    expect(dairyCheckbox).not.toBeChecked();
    fireEvent.click(dairyCheckbox);
    expect(dairyCheckbox).toBeChecked();
    expect(screen.getByTestId("settings-allergen-conflicts")).toHaveTextContent(
      /Whole Milk/i
    );

    // Switch to TodayView and confirm Whole Milk carries the live Allergen: Dairy flag
    fireEvent.click(screen.getByRole("button", { name: "Go Today" }));
    const milkRow = screen.getByTestId("today-row-item-whole-milk");
    expect(within(milkRow).getByText(/allergen: dairy/i)).toBeInTheDocument();
  });

  it("requires confirmation to reset demo data and exports JSON snapshot", () => {
    renderWithRoute("settings", (initial) => {
      initial.household.adults = 5;
      initial.items = initial.items.slice(0, 3);
    });

    expect(screen.getByTestId("harness-adults").textContent).toBe("5");
    expect(screen.getByTestId("harness-item-count").textContent).toBe("3");

    // Export JSON produces a snapshot preview/status without throwing
    const exportBtn = screen.getByRole("button", { name: /export json/i });
    fireEvent.click(exportBtn);
    expect(screen.getByTestId("settings-data-status")).toHaveTextContent(/exported/i);

    // First click opens confirmation without resetting immediately
    fireEvent.click(screen.getByRole("button", { name: /reset demo data/i }));
    expect(screen.getByTestId("harness-item-count").textContent).toBe("3");

    // Confirm reset restores full seed items & default household
    fireEvent.click(screen.getByRole("button", { name: /confirm reset/i }));
    expect(screen.getByTestId("harness-adults").textContent).toBe("2");
    expect(Number(screen.getByTestId("harness-item-count").textContent)).toBeGreaterThan(
      10
    );
  });

  it("renders multi-week forecast buckets and surfaces a newly created TripBatch in ShopView", () => {
    renderWithRoute("planning");

    expect(screen.getByRole("heading", { name: "Planning" })).toBeInTheDocument();

    // Multi-week forecast buckets: This week, Next week, Later
    expect(screen.getByTestId("forecast-week-0")).toHaveTextContent(/this week/i);
    expect(screen.getByTestId("forecast-week-1")).toHaveTextContent(/next week/i);
    expect(screen.getByTestId("forecast-week-2")).toHaveTextContent(/later/i);

    // Olive Oil is in "Later" (last bought -12d, cycle 42d -> +30d remaining) and not due in Shop yet
    const laterBucket = screen.getByTestId("forecast-week-2");
    expect(laterBucket).toHaveTextContent("Extra Virgin Olive Oil");

    // Stage a named trip batch ("Weekend Run") selecting Extra Virgin Olive Oil
    const oliveCheckbox = within(laterBucket).getByRole("checkbox", {
      name: /include extra virgin olive oil in trip batch/i,
    });
    fireEvent.click(oliveCheckbox);

    const nameInput = screen.getByLabelText(/trip name/i);
    fireEvent.change(nameInput, { target: { value: "Weekend Run" } });

    const storeInput = screen.getByLabelText(/store \(optional\)/i);
    fireEvent.change(storeInput, { target: { value: "Greenleaf Co-op" } });

    fireEvent.click(screen.getByRole("button", { name: /save trip batch/i }));

    expect(screen.getByTestId("harness-batch-count").textContent).toBe("1");
    const savedList = screen.getByTestId("planning-saved-batches");
    expect(savedList).toHaveTextContent("Weekend Run");
    expect(savedList).toHaveTextContent("Greenleaf Co-op");

    // Open in Shop surfaces Weekend Run and its batch-pinned Extra Virgin Olive Oil row
    fireEvent.click(within(savedList).getByRole("button", { name: /open in shop/i }));
    expect(screen.getByTestId("harness-route").textContent).toBe("shop");
    expect(screen.getByText(/weekend run/i)).toBeInTheDocument();
    expect(screen.getByTestId("shop-row-item-olive-oil")).toBeInTheDocument();

    // Return to Planning, test grouping toggle and deleting the batch
    fireEvent.click(screen.getByRole("button", { name: "Go Planning" }));
    fireEvent.click(screen.getByRole("button", { name: /by store/i }));
    expect(screen.getByTestId("forecast-week-2")).toHaveTextContent("Greenleaf Co-op");

    fireEvent.click(screen.getByRole("button", { name: /delete batch weekend run/i }));
    expect(screen.getByTestId("harness-batch-count").textContent).toBe("0");
  });

  it("organizes Settings into Application, Dietary & Allergens, and Household & Profiles tabs and supports per-user profile customization", async () => {
    const { container } = renderWithRoute("settings");

    const appHeadings = Array.from(
      container.querySelectorAll(".hoot-settings-sections > section h2")
    ).map((h) => h.textContent?.trim());
    expect(appHeadings).toEqual([
      "Prediction & restock window",
      "Data management",
      "Store aisle order",
      "Database & sync",
    ]);

    fireEvent.click(screen.getByRole("tab", { name: /dietary & allergens/i }));
    const dietaryHeadings = Array.from(
      container.querySelectorAll(".hoot-settings-sections > section h2")
    ).map((h) => h.textContent?.trim());
    expect(dietaryHeadings).toEqual(["Dietary & allergen flags"]);

    fireEvent.click(screen.getByRole("tab", { name: /household & profiles/i }));
    const profileHeadings = Array.from(
      container.querySelectorAll(".hoot-settings-sections > section h2")
    ).map((h) => h.textContent?.trim());
    expect(profileHeadings).toEqual(["Household & user profiles"]);

    const profileBtn = screen.getByRole("button", {
      name: /edit profile for alex/i,
    });
    expect(profileBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(profileBtn);
    expect(profileBtn).toHaveAttribute("aria-expanded", "true");

    const panel = screen.getByTestId("member-profile-panel-member-alex");
    expect(panel).toBeInTheDocument();

    const clayPresetBtn = within(panel).getByRole("button", { name: /clay/i });
    fireEvent.click(clayPresetBtn);
    expect(clayPresetBtn).toHaveAttribute("aria-pressed", "true");

    const noteInput = within(panel).getByLabelText(
      /profile note for alex/i
    ) as HTMLInputElement;
    fireEvent.change(noteInput, { target: { value: "Prefers oat milk" } });
    fireEvent.blur(noteInput);
    expect(noteInput.value).toBe("Prefers oat milk");

    const fileInput = within(panel).getByLabelText(
      /upload photo for alex/i
    ) as HTMLInputElement;
    const png = new File([new Uint8Array([137, 80, 78, 71])], "alex.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [png] } });

    const removePhotoBtn = await within(panel).findByRole("button", {
      name: /remove photo/i,
    });
    expect(removePhotoBtn).toBeInTheDocument();
    expect(
      screen.getByTestId("settings-member-member-alex").querySelector("img")
    ).not.toBeNull();

    fireEvent.click(removePhotoBtn);
    expect(
      screen.getByTestId("settings-member-member-alex").querySelector("img")
    ).toBeNull();
  });
});
