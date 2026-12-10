import { useEffect, useRef } from "react";
import { AddOrScanDialog } from "./components/AddOrScanDialog";
import { AppShell } from "./components/AppShell";
import { buildAppPath, parseAppLocation } from "./state/router";
import { HootProvider, useHootStore } from "./state/useHootStore";
import { CatalogView } from "./views/CatalogView";
import { PlanningView } from "./views/PlanningView";
import { SettingsView } from "./views/SettingsView";
import { ShopView } from "./views/ShopView";
import { TodayView } from "./views/TodayView";

function ActiveRouteContent() {
  const {
    activeRoute,
    setActiveRoute,
    settingsTab,
    setSettingsTab,
    selectedItemId,
    setSelectedItemId,
    household,
  } = useHootStore();

  const initializedRef = useRef(false);
  const applyingPopStateRef = useRef(false);

  // 1. Hydrate initial route/tab/item from window.location and listen to popstate / hashchange
  useEffect(() => {
    const applyFromWindow = (isInitial: boolean) => {
      const parsed = parseAppLocation(
        window.location.pathname,
        window.location.hash
      );
      applyingPopStateRef.current = true;

      let targetRoute = parsed.route;
      if (isInitial && !parsed.isExplicit) {
        const activeMember = household.members.find(
          (m) => m.id === household.activeMemberId
        );
        if (activeMember?.defaultView) {
          targetRoute = activeMember.defaultView;
        }
      }

      setActiveRoute(targetRoute);
      setSettingsTab(parsed.settingsTab);
      setSelectedItemId(parsed.selectedItemId);

      const canonical = buildAppPath({
        route: targetRoute,
        settingsTab: parsed.settingsTab,
        selectedItemId: parsed.selectedItemId,
      });
      if (
        isInitial &&
        (window.location.pathname !== canonical || window.location.hash !== "")
      ) {
        window.history.replaceState(null, "", canonical);
      }

      // Release popstate guard on next microtask after React state commits
      queueMicrotask(() => {
        applyingPopStateRef.current = false;
      });
    };

    if (!initializedRef.current) {
      initializedRef.current = true;
      applyFromWindow(true);
    }

    const handlePopState = () => applyFromWindow(false);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("hashchange", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("hashchange", handlePopState);
    };
    // Run once on mount to bind browser history listeners
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Push new history entry whenever activeRoute, settingsTab, or selectedItemId changes
  useEffect(() => {
    if (!initializedRef.current || applyingPopStateRef.current) return;
    const nextPath = buildAppPath({
      route: activeRoute,
      settingsTab,
      selectedItemId,
    });
    if (window.location.pathname !== nextPath || window.location.hash !== "") {
      window.history.pushState(null, "", nextPath);
    }
  }, [activeRoute, settingsTab, selectedItemId]);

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
