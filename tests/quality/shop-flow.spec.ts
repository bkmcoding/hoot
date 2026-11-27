import { expect, test } from "@playwright/test";

test.describe("Shop workflow end-to-end", () => {
  test("staged check-off and edits survive reload, skip/unskip works, and Finish trip renders receipt without rating prompts", async ({
    page,
  }) => {
    await page.goto("/");

    await page
      .getByRole("button", { name: "Start shop run" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();

    const milkCheckbox = page.getByRole("checkbox", {
      name: "Stage Whole Milk in cart",
    });
    await milkCheckbox.click();
    await expect(milkCheckbox).toBeChecked();

    await page
      .getByRole("button", {
        name: "Edit quantity and price for Whole Milk",
      })
      .click();

    const editor = page.getByTestId("shop-editor-item-whole-milk");
    await expect(editor).toBeVisible();
    await editor
      .getByRole("spinbutton", { name: "Quantity for Whole Milk" })
      .fill("2");
    await editor
      .getByRole("spinbutton", { name: "Unit price for Whole Milk" })
      .fill("5.25");
    await editor.getByRole("button", { name: "Done" }).click();

    const milkRow = page.getByTestId("shop-row-item-whole-milk");
    await expect(milkRow).toContainText("$10.50");
    await expect(milkRow).toContainText("2 gallon");

    await page
      .getByRole("button", { name: "Skip Sourdough Loaf for this trip" })
      .click();
    await expect(page.getByTestId("shop-row-item-sourdough-loaf")).toHaveCount(0);

    const skippedToggle = page.getByRole("button", {
      name: /Skipped for this trip \(1\)/,
    });
    await expect(skippedToggle).toBeVisible();
    await skippedToggle.click();
    await expect(page.getByTestId("shop-skipped-item-sourdough-loaf")).toBeVisible();

    await page
      .getByRole("button", { name: "Unskip Sourdough Loaf" })
      .click();
    await expect(page.getByTestId("shop-row-item-sourdough-loaf")).toBeVisible();

    await page.reload();
    await expect(page.getByText(/1 staged in cart/)).toBeVisible();

    await page.getByRole("button", { name: "Start shop run" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();

    const reloadedMilkCheckbox = page.getByRole("checkbox", {
      name: "Stage Whole Milk in cart",
    });
    await expect(reloadedMilkCheckbox).toBeChecked();
    await expect(page.getByTestId("shop-row-item-whole-milk")).toContainText(
      "$10.50"
    );
    await expect(page.getByTestId("shop-row-item-whole-milk")).toContainText(
      "2 gallon"
    );

    const finishButton = page.getByRole("button", { name: "Finish trip (1)" });
    await expect(finishButton).toBeEnabled();
    await finishButton.click();

    const receipt = page.getByTestId("shop-trip-receipt");
    await expect(receipt).toBeVisible();
    await expect(
      receipt.getByRole("heading", { level: 1, name: "Trip complete" })
    ).toBeVisible();
    await expect(receipt).toContainText("Whole Milk");
    await expect(receipt).toContainText("2 gallon");
    await expect(receipt).toContainText("$10.50");

    // Verify zero post-trip prediction rating prompts exist
    await expect(receipt).not.toContainText(/rate|rating|accurate|accuracy|feedback/i);
    await expect(
      receipt.getByRole("button")
    ).toHaveCount(2);

    await receipt.getByRole("button", { name: "Back to Today" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    await expect(page.getByTestId("today-row-item-whole-milk")).toHaveCount(0);
  });
});
