import { expect, test } from "./fixtures";

test.describe("Item Inspector product edit", () => {
  test("loads the stored row from the catalog, saves a change, and updates every item with that barcode", async ({
    page,
  }) => {
    const storedRow = {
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
    };

    await page.route("**/api/products**", async (route) => {
      const request = route.request();
      if (request.method() === "PUT") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ profile: request.postDataJSON().profile, updatedItems: 2 }),
        });
        return;
      }
      if (request.url().endsWith("/api/products")) {
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(storedRow),
      });
    });

    await page.goto("/");

    // Give the household a second item that copied the same barcode.
    await page.evaluate(() => {
      const raw = window.localStorage.getItem("hoot.state.v1");
      const state = JSON.parse(raw!);
      const milk = state.items.find((item: { id: string }) => item.id === "item-whole-milk");
      state.items.push({ ...milk, id: "item-milk-copy", name: "Milk copy" });
      window.localStorage.setItem("hoot.state.v1", JSON.stringify(state));
    });
    await page.reload();

    await page
      .locator("nav:visible")
      .getByRole("button", { name: /^Catalog$/ })
      .click();

    await page
      .getByTestId("catalog-row-item-whole-milk")
      .getByRole("button", { name: /inspect whole milk/i })
      .click();

    await page.getByRole("tab", { name: "Product & Nutrition" }).click();
    await page.getByRole("button", { name: "Edit details" }).click();

    // The form shows the stored catalog row, not the item's own copy.
    await expect(page.getByLabel("Product name")).toHaveValue("Whole Milk (stored)");
    await expect(page.getByLabel("Brand")).toHaveValue("Stored Brand");

    await page.getByLabel("Brand").fill("Corrected Brand");

    const putRequest = page.waitForRequest(
      (request) => request.method() === "PUT" && request.url().includes("/api/products/")
    );
    await page.getByRole("button", { name: "Save product" }).click();

    const put = await putRequest;
    expect(put.postDataJSON().profile.brand).toBe("Corrected Brand");

    await expect(page.getByText("Saved to the product catalog.")).toBeVisible();
    await expect(page.getByTestId("nutrition-brand")).toHaveText("Corrected Brand");

    const brands = await page.evaluate(() => {
      const raw = window.localStorage.getItem("hoot.state.v1");
      const state = JSON.parse(raw!);
      return state.items
        .filter(
          (item: { productProfile?: { barcode?: string } }) =>
            item.productProfile?.barcode === "0041190468126"
        )
        .map((item: { productProfile?: { brand?: string } }) => item.productProfile?.brand);
    });

    expect(brands).toEqual(["Corrected Brand", "Corrected Brand"]);
  });
});
