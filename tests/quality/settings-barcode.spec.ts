import { expect, test } from "@playwright/test";

test.describe("Barcode lookup and Settings rules", () => {
  test("barcode lookup on existing Catalog item offers Quick-log and Open/Add without duplicating", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "+ Add / Scan" }).click();
    const dialog = page.getByRole("dialog", { name: "Add or scan item" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Barcode / UPC").fill("0041190468126");

    const matchRegion = dialog.getByRole("region", {
      name: "Matched existing item",
    });
    await expect(matchRegion).toBeVisible();
    await expect(matchRegion).toContainText("Already tracked in Catalog");
    await expect(matchRegion).toContainText("Whole Milk");
    await expect(
      matchRegion.getByRole("button", { name: "Quick-log purchase" })
    ).toBeVisible();
    await expect(
      matchRegion.getByRole("button", { name: "Open item" })
    ).toBeVisible();
    await expect(
      matchRegion.getByRole("button", { name: "Add to Shop" })
    ).toBeVisible();

    const beforeCounts = await page.evaluate(() => {
      const raw = window.localStorage.getItem("hoot.state.v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const milk = parsed.items.find(
        (item: { id: string }) => item.id === "item-whole-milk"
      );
      return {
        itemCount: parsed.items.length,
        milkPurchases: milk ? milk.purchases.length : 0,
      };
    });

    await matchRegion.getByRole("button", { name: "Quick-log purchase" }).click();
    await expect(dialog).toBeHidden();

    const afterQuickLog = await page.evaluate(() => {
      const raw = window.localStorage.getItem("hoot.state.v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const milk = parsed.items.find(
        (item: { id: string }) => item.id === "item-whole-milk"
      );
      return {
        itemCount: parsed.items.length,
        milkPurchases: milk ? milk.purchases.length : 0,
      };
    });

    expect(afterQuickLog?.itemCount).toBe(beforeCounts?.itemCount);
    expect(afterQuickLog?.milkPurchases).toBe(
      (beforeCounts?.milkPurchases ?? 0) + 1
    );

    // Re-open with another existing barcode (Sourdough Loaf) and verify Add to Shop
    await page.getByRole("button", { name: "+ Add / Scan" }).click();
    await page
      .getByRole("dialog", { name: "Add or scan item" })
      .getByLabel("Barcode / UPC")
      .fill("0734730601012");
    await page
      .getByRole("region", { name: "Matched existing item" })
      .getByRole("button", { name: "Add to Shop" })
      .click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Shop" })
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Stage Sourdough Loaf in cart" })
    ).toBeChecked();
  });

  test("Settings Advanced Mode reveals pattern tuning controls and allergens trigger live conflict badges", async ({
    page,
  }) => {
    await page.goto("/");

    const settingsNavBtn = page
      .locator("nav:visible")
      .getByRole("button", { name: /^Settings/ });
    await settingsNavBtn.click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" })
    ).toBeVisible();

    await expect(page.getByTestId("settings-advanced-controls")).toHaveCount(0);

    const advancedSwitch = page.getByRole("switch", { name: "Advanced Mode" });
    await expect(advancedSwitch).toHaveAttribute("aria-checked", "false");
    await advancedSwitch.click();
    await expect(advancedSwitch).toHaveAttribute("aria-checked", "true");

    const advancedControls = page.getByTestId("settings-advanced-controls");
    await expect(advancedControls).toBeVisible();
    await expect(
      advancedControls.getByLabel("Recency bias (weight)")
    ).toBeVisible();
    await expect(
      advancedControls.getByRole("switch", { name: "Seasonality sensitivity" })
    ).toBeVisible();
    await expect(
      advancedControls.getByLabel("Confidence strictness")
    ).toBeVisible();

    await advancedControls
      .getByRole("switch", { name: "Seasonality sensitivity" })
      .click();
    await advancedControls
      .getByLabel("Confidence strictness")
      .selectOption("strict");

    // Toggle Dairy allergen flag and confirm live conflict summary + badge on Today
    const conflictSummary = page.getByTestId("settings-allergen-conflicts");
    await expect(conflictSummary).toContainText("2 tracked items flagged");

    await page.getByRole("checkbox", { name: "Dairy" }).click();
    await expect(conflictSummary).toContainText("4 tracked items flagged");
    await expect(conflictSummary).toContainText("Whole Milk");

    // Add and remove a household member while still on Settings
    await page.getByLabel("New member name").fill("Jordan");
    await page.getByRole("button", { name: "Add member" }).click();
    const removeJordanBtn = page.getByRole("button", { name: "Remove Jordan" });
    await expect(removeJordanBtn).toBeVisible();
    await removeJordanBtn.click();
    await expect(removeJordanBtn).toBeHidden();

    await page
      .locator("nav:visible")
      .getByRole("button", { name: /^Today/ })
      .click();

    const milkRow = page.getByTestId("today-row-item-whole-milk");
    await expect(milkRow).toBeVisible();
    await expect(milkRow.getByRole("note")).toContainText("Allergen: Dairy");
  });
});
