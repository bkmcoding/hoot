import { useEffect } from "react";
import { AddOrScanDialog } from "./components/AddOrScanDialog";
import { AppShell } from "./components/AppShell";
import { HootProvider, useHootStore, type HootRoute } from "./state/useHootStore";
import { CatalogView } from "./views/CatalogView";
import { PlanningView } from "./views/PlanningView";
import { SettingsView } from "./views/SettingsView";
import { ShopView } from "./views/ShopView";
import { TodayView } from "./views/TodayView";

const VALID_HASH_ROUTES = new Set<HootRoute>([
  "today",
  "shop",
  "catalog",
  "planning",
  "settings",
]);

function readHashRoute(): HootRoute | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#\/?/, "").trim().toLowerCase();
  if (raw === "pantry") return "catalog";
  return VALID_HASH_ROUTES.has(raw as HootRoute) ? (raw as HootRoute) : null;
}

function ActiveRouteContent() {
  const { activeRoute, setActiveRoute, setSelectedItemId } = useHootStore();

  useEffect(() => {
    const initial = readHashRoute();
    if (initial && initial !== activeRoute) {
      setSelectedItemId(null);
      setActiveRoute(initial);
    }

    const handleHashChange = () => {
      const next = readHashRoute();
      if (next) {
        setSelectedItemId(null);
        setActiveRoute(next);
      }
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
    // Sync initial hash once on mount and on subsequent hashchange events
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setActiveRoute, setSelectedItemId]);

  return (
    <>
      {activeRoute === "today" && <TodayView />}
      {activeRoute === "shop" && <ShopView />}
      {activeRoute === "catalog" && <CatalogView />}
      {activeRoute === "planning" && <PlanningView />}
      {activeRoute === "settings" && <SettingsView />}
      <AddOrScanDialog />
    </>
  );
}

export function App() {
  return (
    <HootProvider>
      <AppShell>
        <ActiveRouteContent />
      </AppShell>
    </HootProvider>
  );
}

export default App;
