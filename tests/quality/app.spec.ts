import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { assertCleanLayoutAndA11y } from "./layout";

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900, isDesktop: true },
  { name: "desktop-980", width: 980, height: 760, isDesktop: true },
  { name: "tablet-768", width: 768, height: 1024, isDesktop: true },
  { name: "mobile-390", width: 390, height: 844, isDesktop: false },
  { name: "mobile-320", width: 320, height: 640, isDesktop: false },
] as const;

const DESKTOP_ROUTES = [
  { route: "today", label: "Today", heading: "Today" },
  { route: "shop", label: "Shop", heading: "Shop" },
  { route: "catalog", label: "Catalog", heading: "Catalog" },
  { route: "planning", label: "Planning", heading: "Planning" },
  { route: "settings", label: "Settings", heading: "Settings" },
] as const;

const MOBILE_ROUTES = [
  { route: "today", label: "Today", heading: "Today" },
  { route: "shop", label: "Shop", heading: "Shop" },
  { route: "catalog", label: "Catalog", heading: "Catalog" },
  { route: "settings", label: "Settings", heading: "Settings" },
] as const;

async function navigateViaShell(page: Page, label: string, isDesktop: boolean) {
  if (isDesktop && label === "Settings") {
    await page.getByTestId("rail-settings-button").click();
    return;
  }
  const nav = isDesktop
    ? page.getByRole("navigation", { name: "Primary" })
    : page.getByRole("navigation", { name: "Mobile navigation" });
  await nav.getByRole("button", { name: new RegExp(`^${label}`) }).click();
}

test.describe("App layout, typography, flat surfaces, and accessibility", () => {
  test("loads bundled IBM Plex Sans font and keeps resting surfaces shadow-free", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    const fontCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedFaces = Array.from(document.fonts).filter(
        (face) =>
          face.family.replace(/["']/g, "") === "IBM Plex Sans" &&
          face.status === "loaded"
      );
      const bodyFont = getComputedStyle(document.body).fontFamily;
      const heading = document.querySelector("h1");
      const headingFont = heading ? getComputedStyle(heading).fontFamily : "";
      return {
        loadedCount: loadedFaces.length,
        fontCheckResult: document.fonts.check('16px "IBM Plex Sans"'),
        bodyFont,
        headingFont,
      };
    });

    expect(fontCheck.loadedCount).toBeGreaterThan(0);
    expect(fontCheck.fontCheckResult).toBe(true);
    expect(fontCheck.bodyFont).toContain("IBM Plex Sans");
    expect(fontCheck.headingFont).toContain("IBM Plex Sans");

    const restingShadows = await page.evaluate(() => {
      const selectors = [
        ".hoot-paper-surface",
        ".hoot-rail",
        ".hoot-stream-row",
        ".hoot-empty-strip",
      ];
      const violations: Array<{ selector: string; boxShadow: string }> = [];
      for (const selector of selectors) {
        for (const element of document.querySelectorAll(selector)) {
          const style = getComputedStyle(element);
          if (style.display !== "none" && style.boxShadow !== "none") {
            violations.push({ selector, boxShadow: style.boxShadow });
          }
        }
      }
      return violations;
    });

    expect(restingShadows).toEqual([]);
  });

  for (const viewport of VIEWPORTS) {
    test(`zero horizontal overflow and zero WCAG 2.1 AA violations at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/");

      const routes = viewport.isDesktop ? DESKTOP_ROUTES : MOBILE_ROUTES;
      for (const entry of routes) {
        await navigateViaShell(page, entry.label, viewport.isDesktop);
        await expect(
          page.getByRole("heading", { level: 1, name: entry.heading })
        ).toBeVisible();
        await assertCleanLayoutAndA11y(
          page,
          `${viewport.name} -> ${entry.route}`
        );
      }

      await navigateViaShell(page, "Today", viewport.isDesktop);
      await page
        .getByTestId("today-row-item-whole-milk")
        .locator(".hoot-stream-select")
        .click();
      await expect(page.getByTestId("item-inspector")).toBeVisible();
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .map((anim) => anim.finished.catch(() => undefined))
        )
      );
      await assertCleanLayoutAndA11y(
        page,
        `${viewport.name} -> today-with-inspector`
      );

      await navigateViaShell(page, "Catalog", viewport.isDesktop);
      await page
        .getByTestId("catalog-row-item-whole-milk")
        .getByRole("button", { name: "Inspect Whole Milk" })
        .click();
      await expect(
        page.getByRole("dialog", { name: "Inspect catalog item" })
      ).toBeVisible();
      await assertCleanLayoutAndA11y(
        page,
        `${viewport.name} -> catalog-with-drawer`
      );
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("dialog", { name: "Inspect catalog item" })
      ).toBeHidden();

      await navigateViaShell(page, "Settings", viewport.isDesktop);
      await page.getByRole("tab", { name: "Household & Profiles" }).click();
      await page.getByRole("button", { name: "Edit profile for Alex" }).click();
      await expect(
        page.getByTestId("member-profile-panel-member-alex")
      ).toBeVisible();
      await assertCleanLayoutAndA11y(
        page,
        `${viewport.name} -> settings-with-profile-panel`
      );

      if (viewport.isDesktop) {
        const dock = page.getByTestId("rail-account-dock");
        await expect(dock).toBeVisible();
        await dock.getByTestId("profile-menu-trigger").click();
        await expect(page.getByTestId("profile-menu-popover")).toBeVisible();
        await assertCleanLayoutAndA11y(
          page,
          `${viewport.name} -> desktop-profile-popover`
        );
        await page.keyboard.press("Escape");
      }
    });
  }
});
