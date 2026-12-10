import { describe, expect, it } from "vitest";
import { buildAppPath, parseAppLocation } from "../../frontend/src/state/router";

describe("App URL router", () => {
  it("treats root path as non-explicit today default", () => {
    expect(parseAppLocation("/")).toEqual({
      route: "today",
      settingsTab: "app",
      selectedItemId: null,
      isExplicit: false,
    });
  });

  it("parses top-level routes, settings tabs, and item inspector deep links", () => {
    expect(parseAppLocation("/shop")).toEqual({
      route: "shop",
      settingsTab: "app",
      selectedItemId: null,
      isExplicit: true,
    });

    expect(parseAppLocation("/settings/dietary")).toEqual({
      route: "settings",
      settingsTab: "dietary",
      selectedItemId: null,
      isExplicit: true,
    });

    expect(parseAppLocation("/settings/profiles")).toEqual({
      route: "settings",
      settingsTab: "profiles",
      selectedItemId: null,
      isExplicit: true,
    });

    expect(parseAppLocation("/catalog/item/item-whole-milk")).toEqual({
      route: "catalog",
      settingsTab: "app",
      selectedItemId: "item-whole-milk",
      isExplicit: true,
    });

    expect(parseAppLocation("/today/item/item%201")).toEqual({
      route: "today",
      settingsTab: "app",
      selectedItemId: "item 1",
      isExplicit: true,
    });
  });

  it("supports legacy hash routes and builds canonical paths", () => {
    expect(parseAppLocation("/", "#/pantry")).toEqual({
      route: "catalog",
      settingsTab: "app",
      selectedItemId: null,
      isExplicit: true,
    });

    expect(
      buildAppPath({ route: "settings", settingsTab: "app" })
    ).toBe("/settings/application");
    expect(
      buildAppPath({ route: "settings", settingsTab: "profiles" })
    ).toBe("/settings/profiles");
    expect(
      buildAppPath({
        route: "today",
        selectedItemId: "item-eggs",
      })
    ).toBe("/today/item/item-eggs");
    expect(
      buildAppPath({
        route: "shop",
        selectedItemId: "item-eggs",
      })
    ).toBe("/shop");
  });
});
