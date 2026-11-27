import { AddOrScanDialog } from "./components/AddOrScanDialog";
import { AppShell } from "./components/AppShell";
import { HootProvider, useHootStore } from "./state/useHootStore";
import { PantryView } from "./views/PantryView";
import { ShopView } from "./views/ShopView";
import { TodayView } from "./views/TodayView";

const ROUTE_SUMMARIES = {
  today: {
    title: "Today",
    subtitle: "Urgency-ordered household restock stream.",
  },
  shop: {
    title: "Shop",
    subtitle: "Aisle-grouped shopping run with staged in-cart tracking.",
  },
  pantry: {
    title: "Pantry",
    subtitle: "Tracked staples, consumption rhythms, and product profiles.",
  },
  planning: {
    title: "Planning",
    subtitle: "Multi-week restock forecast and upcoming trip batches.",
  },
  settings: {
    title: "Settings",
    subtitle: "Household profile, dietary rules, and prediction defaults.",
  },
} as const;

function ActiveRouteContent() {
  const { activeRoute, items } = useHootStore();

  if (activeRoute === "today") {
    return (
      <>
        <TodayView />
        <AddOrScanDialog />
      </>
    );
  }

  if (activeRoute === "shop") {
    return (
      <>
        <ShopView />
        <AddOrScanDialog />
      </>
    );
  }

  if (activeRoute === "pantry") {
    return (
      <>
        <PantryView />
        <AddOrScanDialog />
      </>
    );
  }

  const meta = ROUTE_SUMMARIES[activeRoute];

  return (
    <section aria-labelledby="view-heading">
      <div className="hoot-view-header">
        <div>
          <h1 id="view-heading" className="hoot-view-title">
            {meta.title}
          </h1>
          <p className="hoot-view-subtitle">{meta.subtitle}</p>
        </div>
      </div>
      <p className="hoot-view-subtitle">
        <span className="tabular-nums">{items.length}</span> household items loaded.
      </p>
      <AddOrScanDialog />
    </section>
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
