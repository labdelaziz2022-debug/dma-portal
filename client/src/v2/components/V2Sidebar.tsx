import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import type { ScreenKey } from "../../api/types";
import { useAuth } from "../../context/AuthContext";
import { canAccessScreen } from "../../lib/permissions";
import { preloadRoute } from "../../lib/routePreload";
import { NAV_GROUPS, ROUTE_DEFS } from "../../routeConfig";
import { toV2PreviewPath } from "../routes";

interface V2SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: () => void;
}

export function V2Sidebar({ collapsed, mobileOpen, onNavigate }: V2SidebarProps) {
  const { user } = useAuth();
  const preview = useLocation().pathname.startsWith('/preview/');
  const permitted = ROUTE_DEFS.filter((route) => canAccessScreen(user?.role ?? null, route.screen));

  return (
    <nav
      id="v2-primary-navigation"
      className={`v2-sidebar${collapsed ? " v2-sidebar--collapsed" : ""}${mobileOpen ? " v2-sidebar--mobile-open" : ""}`}
      aria-label="Primary navigation"
    >
      <div className="v2-sidebar__brand">
        <span className="v2-sidebar__mark" aria-hidden="true"><BrandMark /></span>
        <span className="v2-sidebar__brand-copy"><strong>EFG ET Portal</strong><small>Trading Operations</small></span>
      </div>

      <div className="v2-sidebar__groups">
        {NAV_GROUPS.map((group) => {
          const routes = group.paths.flatMap((path) => permitted.filter((route) => route.path === path));
          if (!routes.length) return null;
          return (
            <section className="v2-sidebar__group" key={group.label} aria-labelledby={`v2-nav-${group.label.replaceAll(" ", "-").toLowerCase()}`}>
              <h2 id={`v2-nav-${group.label.replaceAll(" ", "-").toLowerCase()}`}>{group.label}</h2>
              <ul>
                {routes.map((route) => {
                  const destination = preview ? toV2PreviewPath(route.path) : route.path;
                  return <li key={route.path}>
                    <NavLink
                      to={destination}
                      end={route.path === "/" || route.path === "/broker-client-analysis" || route.path === "/router"}
                      aria-label={route.label}
                      title={collapsed ? route.label : undefined}
                      className={({ isActive }) => `v2-sidebar__link${isActive ? " v2-sidebar__link--active" : ""}`}
                      onClick={onNavigate}
                      onMouseEnter={() => preloadRoute(route.path)}
                      onFocus={() => preloadRoute(route.path)}
                      data-tooltip={route.label}
                    >
                      <span className="v2-sidebar__icon" aria-hidden="true"><V2NavIcon screen={route.screen} /></span>
                      <span className="v2-sidebar__label">{route.label}</span>
                    </NavLink>
                  </li>;
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </nav>
  );
}

function BrandMark() {
  return <svg viewBox="0 0 32 32"><path d="M7 10.5 16 5l9 5.5v11L16 27l-9-5.5z"/><path d="m10 19 4-4 3 2 5-6"/></svg>;
}

function V2NavIcon({ screen }: { screen: ScreenKey }) {
  const paths: Partial<Record<ScreenKey, ReactNode>> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/></>,
    orders: <><path d="M6 3h12l3 3v15H3V3z"/><path d="M8 9h8M8 13h8M8 17h5"/></>,
    monitoring: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 14h2l2-6 3 9 2-4h2"/></>,
    tasks: <><path d="m8 11 2.5 2.5L16 7"/><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 17h10"/></>,
    investigation: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6M10 7v6"/></>,
    analysis: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/><path d="m4 7 6-4 6 6 5-4"/></>,
    performance: <path d="M3 12h4l2-7 4 14 2-7h6"/>,
    "fix-parser": <><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h4M7 12h9M7 16h6"/></>,
    router: <><path d="M4 7h13M14 4l3 3-3 3M20 17H7M10 14l-3 3 3 3"/></>,
    securities: <><circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 7 2 7-1 0-3-6-1-6-4 0-2 5-3 7-1M12 5v14"/></>,
    "access-control": <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
    "service-management": <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 12h10M7 16h10"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[screen] ?? <><circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/></>}</svg>;
}
