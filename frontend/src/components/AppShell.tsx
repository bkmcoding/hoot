import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useHootStore, type HootRoute } from "../state/useHootStore";
import { BrandMark } from "./BrandMark";
import { MemberAvatar } from "./MemberAvatar";

interface NavItem {
  id: HootRoute;
  label: string;
}

const DESKTOP_NAV: NavItem[] = [
  { id: "today", label: "Today" },
  { id: "shop", label: "Shop" },
  { id: "catalog", label: "Catalog" },
  { id: "planning", label: "Planning" },
];

const MOBILE_NAV: NavItem[] = [
  { id: "today", label: "Today" },
  { id: "shop", label: "Shop" },
  { id: "catalog", label: "Catalog" },
  { id: "settings", label: "Settings" },
];

function SettingsGearIcon() {
  return (
    <svg className="hoot-tab-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="2.75" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 3.2V4.7M10 15.3V16.8M16.8 10H15.3M4.7 10H3.2M14.8 5.2L13.7 6.3M6.3 13.7L5.2 14.8M14.8 14.8L13.7 13.7M6.3 6.3L5.2 5.2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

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
      return <SettingsGearIcon />;
  }
}

export interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const {
    items,
    household,
    predictionsById,
    inCartSession,
    activeRoute,
    setActiveRoute,
    setSelectedItemId,
    setActiveMember,
    openAddDialog,
    toast,
    dismissToast,
    undoLast,
  } = useHootStore();

  const [profileMenuOrigin, setProfileMenuOrigin] = useState<
    "rail" | "mobile" | null
  >(null);
  const profileMenuOpen = profileMenuOrigin !== null;
  const railFooterRef = useRef<HTMLDivElement | null>(null);
  const mobileProfileRef = useRef<HTMLDivElement | null>(null);

  const activeMember = useMemo(
    () =>
      household.members.find(
        (member) => member.id === household.activeMemberId
      ) ??
      household.members[0] ??
      null,
    [household.activeMemberId, household.members]
  );

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        railFooterRef.current?.contains(target) ||
        mobileProfileRef.current?.contains(target)
      ) {
        return;
      }
      setProfileMenuOrigin(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileMenuOrigin(null);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

  const navigateTo = (route: HootRoute) => {
    setProfileMenuOrigin(null);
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

  const renderProfilePopover = (origin: "rail" | "mobile") => {
    if (profileMenuOrigin !== origin) return null;
    const isMobile = origin === "mobile";
    return (
      <div
        className={`hoot-profile-popover${isMobile ? " is-mobile" : ""}`}
        data-testid="profile-menu-popover"
        role="dialog"
        aria-label="Account profile menu"
      >
        <div className="hoot-profile-popover-head">
          <MemberAvatar
            name={activeMember?.name ?? "Household"}
            avatarUrl={activeMember?.avatarUrl}
            preset={activeMember?.avatarPreset}
            size="md"
          />
          <div className="hoot-profile-popover-info">
            <span className="hoot-profile-popover-name">
              {activeMember?.name ?? "Household"}
            </span>
            <span className="hoot-profile-popover-role">
              {activeMember
                ? activeMember.role === "child"
                  ? "Child profile"
                  : "Adult profile"
                : "Shared household"}
            </span>
            {activeMember?.dietaryNote && (
              <span className="hoot-profile-popover-note">
                {activeMember.dietaryNote}
              </span>
            )}
          </div>
        </div>

        <div className="hoot-profile-popover-section">
          <span className="hoot-profile-popover-label">Switch profile</span>
          <div className="hoot-profile-switcher-list">
            {household.members.map((member) => {
              const isActive = member.id === activeMember?.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  className={`hoot-profile-switcher-btn${isActive ? " is-active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    setActiveMember(member.id);
                    setProfileMenuOrigin(null);
                  }}
                >
                  <MemberAvatar
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    preset={member.avatarPreset}
                    size="sm"
                  />
                  <span className="hoot-profile-switcher-name">{member.name}</span>
                  {isActive && (
                    <span className="hoot-profile-switcher-badge">Active</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hoot-profile-popover-foot">
          <button
            type="button"
            className="hoot-btn-outline hoot-profile-manage-btn"
            onClick={() => navigateTo("settings")}
          >
            Manage profiles
          </button>
          <span className="hoot-profile-login-hint">
            Local profile · Sign-in coming later
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="hoot-shell">
      <header className="hoot-mobile-header">
        <BrandMark size="sm" onClick={() => navigateTo("today")} />
        <div className="hoot-mobile-header-actions" ref={mobileProfileRef}>
          <button
            type="button"
            className="hoot-add-trigger"
            onClick={() => openAddDialog()}
          >
            + Add / Scan
          </button>
          <button
            type="button"
            className="hoot-mobile-profile-btn"
            aria-label={`Profile menu for ${activeMember?.name ?? "Household"}`}
            aria-expanded={profileMenuOrigin === "mobile"}
            aria-haspopup="dialog"
            onClick={() =>
              setProfileMenuOrigin((cur) => (cur === "mobile" ? null : "mobile"))
            }
          >
            <MemberAvatar
              name={activeMember?.name ?? "Household"}
              avatarUrl={activeMember?.avatarUrl}
              preset={activeMember?.avatarPreset}
              size="sm"
            />
          </button>
          {renderProfilePopover("mobile")}
        </div>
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

        <div className="hoot-rail-footer" ref={railFooterRef}>
          <div className="hoot-rail-count tabular-nums">
            {items.length} household items
          </div>

          {renderProfilePopover("rail")}

          <div className="hoot-account-dock" data-testid="rail-account-dock">
            <button
              type="button"
              className="hoot-account-trigger"
              data-testid="profile-menu-trigger"
              aria-expanded={profileMenuOrigin === "rail"}
              aria-haspopup="dialog"
              aria-label={`Profile menu for ${activeMember?.name ?? "Household"}`}
              onClick={() =>
                setProfileMenuOrigin((cur) => (cur === "rail" ? null : "rail"))
              }
            >
              <MemberAvatar
                name={activeMember?.name ?? "Household"}
                avatarUrl={activeMember?.avatarUrl}
                preset={activeMember?.avatarPreset}
                size="sm"
              />
              <span className="hoot-account-meta">
                <span className="hoot-account-name">
                  {activeMember?.name ?? "Household"}
                </span>
                <span className="hoot-account-sub">
                  {activeMember
                    ? activeMember.role === "child"
                      ? "Child"
                      : "Adult"
                    : "Shared"}
                </span>
              </span>
            </button>

            <button
              type="button"
              className="hoot-rail-settings-btn"
              data-testid="rail-settings-button"
              aria-label="Settings"
              title="Settings"
              aria-current={activeRoute === "settings" ? "page" : undefined}
              onClick={() => navigateTo("settings")}
            >
              <SettingsGearIcon />
            </button>
          </div>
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
