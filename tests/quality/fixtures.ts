import { test as base } from "@playwright/test";

// Browser tests use the seeded local state, not the live API. Set the offline
// switch before the app loads so a running PostgreSQL server cannot change the
// fixtures under the test.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      (window as unknown as { HOOT_OFFLINE?: boolean }).HOOT_OFFLINE = true;
    });
    await use(page);
  },
});

export { expect } from "@playwright/test";
