import { expect, test } from "@playwright/test";

test.describe("Inspector, responsive push-detail, and Planning batching", () => {
  test("desktop split inspector switches tabs and outlier toggling updates prediction", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const milkRow = page.getByTestId("today-row-item-whole-milk");
    await expect(milkRow.getByRole("meter")).toBeVisible();
    await milkRow.locator(".hoot-stream-select").click();

    const inspector = page.getByTestId("item-inspector");
    await expect(inspector).toBeVisible();
    await expect(milkRow).toBeVisible();
    await expect(inspector.getByRole("meter")).toBeVisible();
    await expect(inspector.getByTestId("horizon-lane")).toBeVisible();

    const rhythmTab = inspector.getByRole("tab", {
      name: "Rhythm & Prediction",
    });
    const nutritionTab = inspector.getByRole("tab", {
      name: "Product & Nutrition",
    });
    await expect(rhythmTab).toHaveAttribute("aria-selected", "true");
    await expect(inspector.getByTestId("rhythm-track")).toBeVisible();

    const initialMetrics = await inspector
      .getByTestId("inspector-metrics-strip")
      .innerText();
    const initialSummary = await inspector
      .getByTestId("inspector-prediction-summary")
      .innerText();

    await nutritionTab.click();
    await expect(nutritionTab).toHaveAttribute("aria-selected", "true");
    await expect(inspector.getByTestId("nutrition-barcode")).toHaveText(
      "0041190468126"
    );
    await expect(inspector.getByTestId("nutrition-brand")).toHaveText(
      "Clover Valley Creamery"
    );
    await expect(inspector.getByTestId("nutrition-nutriscore")).toContainText(
      "Nutri-Score B"
    );
    await expect(inspector.getByTestId("nutrition-calories")).toHaveText(
      "150 kcal"
    );

    await rhythmTab.click();
    await expect(rhythmTab).toHaveAttribute("aria-selected", "true");

    // Exclude the middle Whole Milk purchase (pur-milk-3) to alter the cycle prediction
    const targetRow = inspector.getByTestId("purchase-row-pur-milk-3");
    await targetRow.getByRole("button", { name: /toggle outlier/i }).click();

    await expect(targetRow).toContainText("Outlier");
    await expect(inspector.getByTestId("rhythm-track")).toContainText(
      "1 outlier excluded"
    );
    const updatedMetrics = await inspector
      .getByTestId("inspector-metrics-strip")
      .innerText();
    const updatedSummary = await inspector
      .getByTestId("inspector-prediction-summary")
      .innerText();
    expect(updatedMetrics).not.toBe(initialMetrics);
    expect(updatedSummary).not.toBe(initialSummary);
  });

  test("tablet push-detail shows Back button at 768x1024 and Pantry displays due bars", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");

    const milkRow = page.getByTestId("today-row-item-whole-milk");
    await expect(milkRow.getByRole("meter")).toBeVisible();
    await milkRow.locator(".hoot-stream-select").click();

    const inspector = page.getByTestId("item-inspector");
    await expect(inspector).toBeVisible();
    await expect(milkRow).toBeHidden();

    const backButton = inspector.getByRole("button", { name: /Back/ });
    await expect(backButton).toBeVisible();
    await backButton.click();
    await expect(milkRow).toBeVisible();

    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: /^Pantry/ })
      .click();
    await expect(
      page.getByTestId("pantry-row-item-whole-milk").getByRole("meter")
    ).toBeVisible();
  });

  test("mobile item tap pushes detail view with Back button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const milkRow = page.getByTestId("today-row-item-whole-milk");
    await milkRow.locator(".hoot-stream-select").click();

    const inspector = page.getByTestId("item-inspector");
    await expect(inspector).toBeVisible();
    await expect(milkRow).toBeHidden();

    const backButton = inspector.getByRole("button", { name: /Back/ });
    await expect(backButton).toBeVisible();
    await backButton.click();

    await expect(inspector).toBeHidden();
    await expect(milkRow).toBeVisible();
  });

  test("planning trip batching stages pinned items into Shop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: /^Planning/ })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Planning" })
    ).toBeVisible();

    // Pin an on-track/watch item (Plain Greek Yogurt) plus a due item into a batch
    await page
      .getByRole("checkbox", {
        name: "Include Plain Greek Yogurt in trip batch",
      })
      .click();
    await page
      .getByRole("checkbox", { name: "Include Whole Milk in trip batch" })
      .click();

    await page.getByLabel("Trip name").fill("Weekend Run");
    await page.getByLabel("Store (optional)").fill("Corner Market");
    await page.getByRole("button", { name: "Save trip batch" }).click();

    const savedBatches = page.getByTestId("planning-saved-batches");
    await expect(savedBatches).toContainText("Weekend Run");
    await expect(savedBatches).toContainText("Active in Shop");

    await savedBatches.getByRole("button", { name: "Open in Shop" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Shop" })
    ).toBeVisible();
    await expect(page.getByText(/Staged trip batch:/)).toContainText(
      "Weekend Run"
    );

    const yogurtRow = page.getByTestId("shop-row-item-greek-yogurt");
    await expect(yogurtRow).toBeVisible();
    await expect(yogurtRow).toContainText("Batch");
  });
});
