import type { ReactNode } from "react";
import { useMemo } from "react";
import { useHootStore, type HootRoute } from "../state/useHootStore";
import { BrandMark } from "./BrandMark";

interface NavItem {
  id: HootRoute;
  label: string;
}

const DESKTOP_NAV: NavItem[] = [
  { id: "today", label: "Today" },
  { id: "shop", label: "Shop" },
  { id: "catalog", label: "Catalog" },
  { id: "planning", label: "Planning" },
  { id: "settings", label: "Settings" },
];

const MOBILE_NAV: NavItem[] = [
  { id: "today", label: "Today" },
  { id: "shop", label: "Shop" },
  { id: "catalog", label: "Catalog" },
  { id: "settings", label: "Settings" },
];

function NavIcon({ route }: { route: HootRoute }) {
  switch (route) {
    case "today":
      return (
        <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 6.5V10L12.5 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "shop":
      return (
        <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M3.5 4.5H5.5L7 12.5H15L16.5 6.5H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="8" cy="15.5" r="1" fill="currentColor" />
          <circle cx="14.25" cy="15.5" r="1" fill="currentColor" />
        </svg>
      );
    case "catalog":
      return (
        <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="3.5" y="4" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M3.5 8H16.5M3.5 12H16.5M8.5 8V16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "planning":
      return (
        <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="3.5" y="4.5" width="13" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M3.5 8.5H16.5M7 3V5.5M13 3V5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "settings":
      return (
        <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M4 6H16M4 10H16M4 14H16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="7.5" cy="6" r="1.5" fill="var(--bg-paper)" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="12.5" cy="10" r="1.5" fill="var(--bg-paper)" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8.5" cy="14" r="1.5" fill="var(--bg-paper)" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
  }
}

export interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const {
    items,
    predictionsById,
    inCartSession,
    activeRoute,
    setActiveRoute,
    setSelectedItemId,
    openAddDialog,
    toast,
    dismissToast,
    undoLast,
  } = useHootStore();

  const navigateTo = (route: HootRoute) => {
    setSelectedItemId(null);
    setActiveRoute(route);
  };

  const { dueCount, stagedCount } = useMemo(() => {
    let due = 0;
    for (const item of items) {
      if (item.isPaused || (item.isOneTime && (item.completed || item.purchases.length > 0))) {
        continue;
      }
      const pred = predictionsById[item.id];
      if (pred && (pred.zone === "overdue" || pred.zone === "dueSoon")) {
        due += 1;
      }
    }
    const staged = Object.values(inCartSession.entries).filter((entry) => entry.checked).length;
    return { dueCount: due, stagedCount: staged };
  }, [items, predictionsById, inCartSession.entries]);

  const badgeFor = (route: HootRoute): number | null => {
    if (route === "today" && dueCount > 0) return dueCount;
    if (route === "shop" && stagedCount > 0) return stagedCount;
    return null;
  };

  return (
    <div className="hoot-shell">
      <header className="hoot-mobile-header">
        <BrandMark size="sm" onClick={() => navigateTo("today")} />
        <button
          type="button"
          className="hoot-add-trigger"
          onClick={() => openAddDialog()}
        >
          + Add / Scan
        </button>
      </header>

      <aside className="hoot-rail" aria-label="Workspace navigation">
        <div className="hoot-rail-header">
          <BrandMark onClick={() => navigateTo("today")} />
        </div>

        <button
          type="button"
          className="hoot-add-trigger hoot-rail-add"
          onClick={() => openAddDialog()}
        >
          + Add / Scan
        </button>

        <nav className="hoot-rail-nav" aria-label="Primary">
          {DESKTOP_NAV.map((item) => {
            const count = badgeFor(item.id);
            const isCurrent = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="hoot-rail-link"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => navigateTo(item.id)}
              >
                <span className="hoot-rail-link-inner">
                  <NavIcon route={item.id} />
                  <span>{item.label}</span>
                </span>
                {count !== null && (
                  <span className="hoot-nav-count tabular-nums">{count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hoot-rail-footer">
          <span className="tabular-nums">{items.length}</span> household items
        </div>
      </aside>

      <main className="hoot-workspace" id="main-content">
        <div className="hoot-paper-surface">{children}</div>
      </main>

      <nav className="hoot-mobile-nav" aria-label="Mobile navigation">
        {MOBILE_NAV.map((item) => {
          const count = badgeFor(item.id);
          const isCurrent = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="hoot-mobile-tab"
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => navigateTo(item.id)}
            >
              <NavIcon route={item.id} />
              <span className="hoot-tab-label-row">
                <span>{item.label}</span>
                {count !== null && (
                  <span className="hoot-nav-count tabular-nums">{count}</span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {toast && (
        <div className="hoot-toast-region" role="status" aria-live="polite">
          <div className="hoot-toast">
            <span className="hoot-toast-message">{toast.message}</span>
            <div className="hoot-toast-actions">
              {toast.canUndo && (
                <button
                  type="button"
                  className="hoot-toast-undo"
                  onClick={() => undoLast()}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                className="hoot-toast-dismiss"
                aria-label="Dismiss notification"
                onClick={() => dismissToast()}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
