import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AlertBell, AlertEdgeFlash } from "../../components/AlertBell";
import { ErrorBanner } from "../../components/ErrorBanner";
import { ScreenBoundary } from "../../components/ScreenBoundary";
import { ServiceAlertBanner } from "../../components/ServiceAlertBanner";
import { GlobalSearch, InvestigationShortcut, SavedViewsMenu } from "../../components/WorkspaceTools";
import { DisplayPreferences } from "../../components/DisplayPreferences";
import { RoleSwitcher } from "../../components/RoleSwitcher";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { navigationCategory, ROUTE_DEFS } from "../../routeConfig";
import "../tokens.css";
import "../v2.css";
import "../workspace.css";
import { V2Sidebar } from "./V2Sidebar";
import { toV2PreviewPath } from "../routes";

const COLLAPSED_KEY = "efg-et:v2";

function storedCollapsed(key: string) {
  try { return localStorage.getItem(key) === "1"; }
  catch { return false; }
}

export function V2Shell() {
  const location = useLocation();
  const preview = location.pathname.startsWith('/preview/');
  const { user, signOut, authMode } = useAuth();
  const { saveError } = useWorkspace();
  const sidebarKey = `${COLLAPSED_KEY}:${user?.id ?? "anonymous"}:sidebar-collapsed`;
  const [collapsedByUser, setCollapsedByUser] = useState<Record<string, boolean>>(() => ({ [sidebarKey]: storedCollapsed(sidebarKey) }));
  const collapsed = collapsedByUser[sidebarKey] ?? storedCollapsed(sidebarKey);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const mobileMenu = useRef<HTMLButtonElement>(null);
  const mobileWasOpen = useRef(false);
  const routePath = portalPath(location.pathname);
  const title = titleForPath(routePath);

  useEffect(() => {
    try { localStorage.setItem(sidebarKey, collapsed ? "1" : "0"); }
    catch { /* The preference remains available for this browser session. */ }
  }, [collapsed, sidebarKey]);

  useEffect(() => {
    setMobileOpen(false);
    document.title = `${title} · EFG ET Portal`;
    if (location.pathname === '/router' || location.pathname.startsWith('/router/')) window.scrollTo({top:0,left:0,behavior:'instant'});
  }, [location.pathname, title]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setMobileOpen(false);
      }
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !["INPUT", "TEXTAREA", "SELECT"].includes((event.target as HTMLElement).tagName)) {
        const field = document.querySelector<HTMLInputElement>('#v2-main-content input[type="search"]');
        if (field) { event.preventDefault(); field.focus(); }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  useEffect(() => {
    if (mobileOpen) {
      window.requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>("#v2-primary-navigation a")?.focus());
    } else if (mobileWasOpen.current) {
      mobileMenu.current?.focus();
    }
    mobileWasOpen.current = mobileOpen;
  }, [mobileOpen]);

  const initials = (user?.displayName || user?.email || "ET")
    .split(/[\s.@]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div data-ui="v2" className={`v2-shell${collapsed ? " v2-shell--collapsed" : ""}`}>
      <a className="v2-skip-link" href="#v2-main-content">Skip to page content</a>
      <AlertEdgeFlash />
      <V2Sidebar collapsed={collapsed} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
      {mobileOpen && <button type="button" className="v2-shell__scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <div className="v2-shell__workspace" inert={mobileOpen ? true : undefined}>
        <header className="v2-topbar">
          <button ref={mobileMenu} type="button" className="v2-icon-button v2-topbar__mobile-menu" aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} aria-controls="v2-primary-navigation" onClick={() => setMobileOpen((open) => !open)}><MenuIcon /></button>
          <button type="button" className="v2-icon-button v2-topbar__collapse" aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-pressed={collapsed} onClick={() => setCollapsedByUser((current) => ({ ...current, [sidebarKey]: !collapsed }))}><CollapseIcon collapsed={collapsed} /></button>

          <div className="v2-topbar__context">
            <span>{navigationCategory(routePath)}</span>
            <strong>{title}</strong>
          </div>

          <button type="button" className="v2-command-trigger" onClick={() => setSearchOpen(true)} aria-label="Search EFG ET Portal"><SearchIcon /><span>Search orders, brokers, screens…</span><kbd>Ctrl K</kbd></button>

          <div className="v2-topbar__actions">
            <details className="v2-workspace-tools">
              <summary aria-label="Workspace tools" title="Workspace tools"><ToolsIcon /></summary>
              <div className="v2-workspace-tools__panel"><strong>My workspace</strong><DisplayPreferences /><SavedViewsMenu /><InvestigationShortcut /></div>
            </details>
            <AlertBell ordersBasePath={preview ? '/preview/orders' : '/orders'} monitoringBasePath={preview ? '/preview/monitoring' : '/monitoring'} />
            <details className="v2-user-menu">
              <summary aria-label="Open user menu"><span aria-hidden="true">{initials}</span><span><strong>{user?.displayName || user?.email?.split("@")[0] || "ET operator"}</strong><small>{user?.role.replaceAll("_", " ") || "Workspace user"}</small></span><ChevronIcon /></summary>
              <div>
                <header><strong>{user?.email || "EFG ET Portal"}</strong><small>{user?.isSuperAdmin ? "Super administrator" : user?.role.replaceAll("_", " ")}</small></header>
                {authMode === 'demo' && !user?.isSuperAdmin && <RoleSwitcher />}
                <button type="button" onClick={() => void signOut()}>Sign out</button>
              </div>
            </details>
          </div>
        </header>
        <ServiceAlertBanner />

        <main id="v2-main-content" className="v2-main" tabIndex={-1}>
          <span className="v2-route-announcement" role="status" aria-live="polite">{title} workspace loaded</span>
          {saveError && <ErrorBanner message={saveError} />}
          <div className="v2-page" data-workspace={navigationCategory(routePath)} data-route={routePath}><ScreenBoundary resetKey={`${location.pathname}${location.search}`}><Outlet /></ScreenBoundary></div>
        </main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} mapPath={preview ? toV2PreviewPath : undefined} />
    </div>
  );
}

function portalPath(pathname: string) {
  return pathname.replace(/^\/preview(?=\/|$)/, "") || "/";
}

function titleForPath(pathname: string) {
  if (pathname === "/router/rules") return "Routing Rules";
  if (pathname === "/router/brokers") return "B2B Brokers";
  return [...ROUTE_DEFS].sort((left, right) => right.path.length - left.path.length).find((route) => pathname === route.path || (route.path !== "/" && pathname.startsWith(`${route.path}/`)))?.label ?? "Workspace";
}

function MenuIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>; }
function ToolsIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>; }
function SearchIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>; }
function ChevronIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg>; }
function CollapseIcon({ collapsed }: { collapsed: boolean }) { return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/><path d={collapsed ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"}/></svg>; }
