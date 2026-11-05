import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";
import { ROUTE_DEFS, NAV_GROUPS } from "../routeConfig";
import { useAuth } from "../context/AuthContext";
import { canAccessScreen } from "../lib/permissions";
import type { ScreenKey } from "../api/types";
import {preloadRoute} from '../lib/routePreload';

interface SidebarProps {
  isOpen: boolean;
  onNavigate: () => void;
  /** Desktop "hide main nav" state — collapses the rail down to icons-only. The mobile drawer
   * (isOpen) is independent of this and always shows the full nav when open. */
  collapsed?: boolean;
}

export function Sidebar({ isOpen, onNavigate, collapsed = false }: SidebarProps) {
  const { user } = useAuth();

  const items = ROUTE_DEFS.filter((r) => canAccessScreen(user?.role ?? null, r.screen));

  const initials = user?.email
    .split("@")[0]
    .split(".")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() ?? "DM";

  return (
    <nav
      className={`sidebar${isOpen ? " sidebar--open" : ""}${collapsed ? " sidebar--collapsed" : ""}`}
      aria-label="Primary navigation"
    >
      <div className="sidebar__brand">
        <span className="sidebar__brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" role="presentation">
            <path d="M8 21.5V11l8-4.5 8 4.5v10.5L16 26z" />
            <path d="m11 18 3-3 3 2 4-5" />
          </svg>
        </span>
        <div className="sidebar__brand-text">
          <p className="sidebar__brand-title">EFG ET Portal</p>
          <p className="sidebar__brand-subtitle">Trading Operations</p>
        </div>
      </div>
      <div className="sidebar__groups">
      {NAV_GROUPS.map(group=>{const links=group.paths.flatMap(path=>items.filter(item=>item.path===path));return links.length>0&&<section key={group.label} className="sidebar__group" aria-label={group.label}>
      {!collapsed&&<h2 className="sidebar__group-title">{group.label}</h2>}
      <ul className="sidebar__list">
        {links.map((item) => (
          <li key={item.path}>
            <NavLink
              to={item.path}
              end={item.path === "/" || item.path === "/broker-client-analysis" || item.path === "/router"}
              onClick={onNavigate}
              onMouseEnter={()=>preloadRoute(item.path)}
              onFocus={()=>preloadRoute(item.path)}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `sidebar__link${isActive ? " sidebar__link--active" : ""}`
              }
            >
              <span className="sidebar__icon" aria-hidden="true">
                <NavIcon screen={item.screen} />
              </span>
              <span className="sidebar__link-text">{item.label}</span>
              <span className="sidebar__active-mark" aria-hidden="true" />
            </NavLink>
          </li>
        ))}
      </ul></section>;})}
      </div>
      <div className="sidebar__footer">
        <div className="sidebar__secure-state">
          <span className="sidebar__live-dot" aria-hidden="true" />
          <div>
            <strong>{user?'Signed in':'Workspace'}</strong>
            <span>DMA operations</span>
          </div>
        </div>
        <div className="sidebar__user">
          <span className="sidebar__avatar" aria-hidden="true">{initials}</span>
          <div>
            <strong>{user?.email.split("@")[0].replaceAll(".", " ") ?? "DMA operator"}</strong>
            <span>{user?.role.replaceAll("_", " ") ?? "Workspace user"}</span>
          </div>
        </div>
      </div>
    </nav>
  );
}

function NavIcon({ screen }: { screen: ScreenKey }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  const paths: Record<ScreenKey, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="4" rx="2" /><rect x="14" y="11" width="7" height="10" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /></>,
    orders: <><path d="M7 3h10l3 3v15H4V3z" /><path d="M8 9h8M8 13h8M8 17h5" /></>,
    codes: <><path d="M9 3 7 21M17 3l-2 18M4 9h16M3 15h16" /></>,
    tasks: <><path d="M9 11l2 2 4-5" /><path d="M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2z" /><path d="M7 17h10" /></>,
    investigation: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M7 10h6M10 7v6" /></>,
    "broker-client-analysis": <><circle cx="8" cy="7" r="3"/><path d="M2 21v-3a6 6 0 0 1 12 0v3M17 5h5M17 10h5M17 15h5M17 20h5"/></>,
    "atdl-analysis": <><path d="M3 20h18M6 16V9M12 16V4M18 16v-5"/><circle cx="18" cy="6" r="2"/></>,
    analysis: <><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /><path d="m4 7 6-4 6 6 5-4" /></>,
    performance: <><path d="M3 12h4l2-7 4 14 2-7h6" /></>,
    "service-monitoring": <><path d="M2 12h5l3-8 4 16 3-8h5"/></>,
    "service-management": <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 12h10M7 16h10"/></>,
    monitoring: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 14h2l1.5-5 3 8 1.5-4H18" /></>,
    "fix-parser": <><path d="M4 4h16v16H4z" /><path d="M7 8h3M7 12h6M7 16h4M16 8h1M16 12h1M14 16h3" /></>,
    router: <><path d="M4 7h13M14 4l3 3-3 3M20 17H7M10 14l-3 3 3 3" /></>,
    b2broker: <><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" /><path d="m8 10 4 2 4-2M12 12v5" /></>,
    "local-brokers": <><path d="M4 19V8l8-5 8 5v11" /><path d="M8 19v-6h8v6M3 19h18" /></>,
    securities: <><circle cx="12" cy="12" r="8" /><path d="M8 14c1 2 7 2 7-1 0-3-6-1-6-4 0-2 5-3 7-1M12 5v14" /></>,
    "business-logic": <><circle cx="6" cy="6" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="12" cy="18" r="2" /><path d="M8 7.5 11 16M16 7.5 13 16M8 6h8" /></>,
    "access-control": <><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
  };

  return <svg {...common}>{paths[screen]}</svg>;
}
