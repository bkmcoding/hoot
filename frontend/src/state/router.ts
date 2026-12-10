import type { HootRoute, SettingsTab } from "./useHootStore";

export interface ParsedLocation {
  route: HootRoute;
  settingsTab: SettingsTab;
  selectedItemId: string | null;
  isExplicit: boolean;
}

const TOP_ROUTES = new Set<HootRoute>([
  "today",
  "shop",
  "catalog",
  "planning",
  "settings",
]);

function parseSettingsSegment(segment: string | undefined): SettingsTab {
  if (segment === "dietary") return "dietary";
  if (segment === "profiles") return "profiles";
  return "app";
}

function parseSegments(segments: string[]): Omit<ParsedLocation, "isExplicit"> {
  if (segments.length === 0) {
    return { route: "today", settingsTab: "app", selectedItemId: null };
  }

  const head = segments[0].toLowerCase();

  if (head === "pantry") {
    const itemId =
      segments[1]?.toLowerCase() === "item" && segments[2]
        ? decodeURIComponent(segments[2])
        : null;
    return { route: "catalog", settingsTab: "app", selectedItemId: itemId };
  }

  if (head === "settings") {
    return {
      route: "settings",
      settingsTab: parseSettingsSegment(segments[1]?.toLowerCase()),
      selectedItemId: null,
    };
  }

  if (TOP_ROUTES.has(head as HootRoute)) {
    const route = head as HootRoute;
    const supportsInspector = route === "today" || route === "catalog";
    const itemId =
      supportsInspector &&
      segments[1]?.toLowerCase() === "item" &&
      segments[2]
        ? decodeURIComponent(segments[2])
        : null;
    return { route, settingsTab: "app", selectedItemId: itemId };
  }

  return { route: "today", settingsTab: "app", selectedItemId: null };
}

export function parseAppLocation(pathname: string, hash = ""): ParsedLocation {
  const cleanHash = hash.replace(/^#\/?/, "").trim();
  const cleanPath = pathname.replace(/^\/+|\/+$/g, "").trim();

  if (cleanHash.length > 0) {
    const segments = cleanHash.split("/").filter(Boolean);
    return {
      ...parseSegments(segments),
      isExplicit: true,
    };
  }

  if (cleanPath.length > 0) {
    const segments = cleanPath.split("/").filter(Boolean);
    return {
      ...parseSegments(segments),
      isExplicit: true,
    };
  }

  return {
    route: "today",
    settingsTab: "app",
    selectedItemId: null,
    isExplicit: false,
  };
}

export function buildAppPath(loc: {
  route: HootRoute;
  settingsTab?: SettingsTab;
  selectedItemId?: string | null;
}): string {
  if (loc.route === "settings") {
    const tab = loc.settingsTab ?? "app";
    if (tab === "dietary") return "/settings/dietary";
    if (tab === "profiles") return "/settings/profiles";
    return "/settings/application";
  }

  if (
    (loc.route === "today" || loc.route === "catalog") &&
    loc.selectedItemId &&
    loc.selectedItemId.trim().length > 0
  ) {
    return `/${loc.route}/item/${encodeURIComponent(loc.selectedItemId.trim())}`;
  }

  return `/${loc.route}`;
}
