import { expect, test, type Page } from "@playwright/test";
import { assertCleanLayoutAndA11y } from "./layout";

// The standard widths from AGENTS.md. The base test (not ./fixtures) is used
// because this spec must leave remote sync enabled so the mock API is called.
const WIDTHS = [
  { width: 320, height: 640, isDesktop: false },
  { width: 390, height: 844, isDesktop: false },
  { width: 980, height: 760, isDesktop: true },
  { width: 1440, height: 900, isDesktop: true },
] as const;

const LOCAL_NAME = "Local Pantry";
const SERVER_NAME = "Server Pantry";

interface SyncState {
  revision?: number;
  household?: Record<string, unknown>;
  [key: string]: unknown;
}

interface MockSyncServer {
  state: SyncState | null;
}

async function installMockSyncServer(
  page: Page,
  server: MockSyncServer
): Promise<void> {
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === "/api/households" && request.method() === "GET") {
      await route.fulfill({ status: 200, json: [] });
      return;
    }

    if (url.pathname !== "/api/state") {
      await route.fulfill({ status: 404, body: "" });
      return;
    }

    if (request.method() === "GET") {
      if (!server.state) {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
      await route.fulfill({ status: 200, json: server.state });
      return;
    }

    if (request.method() === "PUT") {
      const body = request.postDataJSON() as SyncState;
      const revision = typeof body.revision === "number" ? body.revision : 0;
      const currentRevision =
        typeof server.state?.revision === "number" ? server.state.revision : 0;

      // The API rejects a stale revision and returns the current server copy.
      if (server.state && revision !== currentRevision) {
        await route.fulfill({ status: 409, json: server.state });
        return;
      }

      server.state = {
        ...body,
        revision: currentRevision + 1,
        lastUpdated: new Date().toISOString(),
      };
      await route.fulfill({ status: 200, json: server.state });
      return;
    }

    await route.fulfill({ status: 404, body: "" });
  });
}

async function navigateToSettings(page: Page, isDesktop: boolean) {
  if (isDesktop) {
    await page.getByTestId("rail-settings-button").click();
    return;
  }
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("button", { name: /^Settings/ })
    .click();
}

for (const viewport of WIDTHS) {
  for (const choice of ["server", "local"] as const) {
    test(`conflict panel at ${viewport.width}px ${
      choice === "server" ? "uses the server copy" : "keeps this device copy"
    }`, async ({ page }) => {
      const server: MockSyncServer = { state: null };

      // Keep API calls same-origin so no CORS preflight reaches a live server.
      await page.addInitScript(() => {
        (window as unknown as { HOOT_API_BASE?: string }).HOOT_API_BASE =
          window.location.origin;
      });
      await installMockSyncServer(page, server);

      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/");

      // No server copy exists yet, so the app seeds the mock at revision 0.
      await expect.poll(() => server.state?.revision).toBe(1);

      // Another device writes revision 2 while this page is open.
      server.state = {
        ...server.state,
        revision: 2,
        lastUpdated: new Date().toISOString(),
        household: { ...(server.state?.household ?? {}), name: SERVER_NAME },
      };

      await navigateToSettings(page, viewport.isDesktop);
      await page.getByRole("tab", { name: "Household & Profiles" }).click();
      const householdName = page.getByLabel("Household name", { exact: true });
      await householdName.fill(LOCAL_NAME);
      await householdName.press("Enter");

      // The next push is stale and the local change collides with the server
      // name, so the app must show the conflict panel on the Application tab.
      await page.getByRole("tab", { name: "Application" }).click();
      const syncSection = page.locator(
        'section[aria-labelledby="settings-sync-heading"]'
      );
      const panel = syncSection.getByRole("status");
      await expect(
        panel.getByText("This household changed on another device.")
      ).toBeVisible();
      await expect(
        panel.getByRole("button", { name: "Use server copy" })
      ).toBeVisible();
      await expect(
        panel.getByRole("button", { name: "Keep this device" })
      ).toBeVisible();
      await expect(syncSection.locator(".hoot-group-count")).toHaveText(
        "Conflict"
      );

      const conflictToast = page
        .getByRole("status")
        .filter({ hasText: "Sync conflict" });
      await expect(conflictToast).toBeVisible();
      await expect(conflictToast).toContainText(
        "Open Settings and choose a copy to keep."
      );

      await assertCleanLayoutAndA11y(
        page,
        `${viewport.width}px conflict panel`
      );

      // The toast is fixed over the page, so dismiss it before choosing.
      await conflictToast
        .getByRole("button", { name: "Dismiss notification" })
        .click();
      await expect(conflictToast).toBeHidden();

      if (choice === "server") {
        await panel.getByRole("button", { name: "Use server copy" }).click();
      } else {
        await panel.getByRole("button", { name: "Keep this device" }).click();
      }

      await expect(panel).toBeHidden();
      await expect(syncSection.locator(".hoot-group-count")).toHaveText(
        "Synced"
      );

      await page.getByRole("tab", { name: "Household & Profiles" }).click();
      await expect(
        page.getByLabel("Household name", { exact: true })
      ).toHaveValue(choice === "server" ? SERVER_NAME : LOCAL_NAME);

      expect(server.state?.household?.name).toBe(
        choice === "server" ? SERVER_NAME : LOCAL_NAME
      );
      expect(server.state?.revision).toBe(choice === "server" ? 2 : 3);
    });
  }
}
