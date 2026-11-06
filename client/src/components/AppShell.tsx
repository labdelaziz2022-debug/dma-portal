import {DisplayPreferences} from './DisplayPreferences';
import { ServiceAlertBanner } from './ServiceAlertBanner';
import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { RoleSwitcher } from "./RoleSwitcher";
import { AlertBell, AlertEdgeFlash } from "./AlertBell";
import { useWorkspace } from "../context/WorkspaceContext";
import { ErrorBanner } from "./ErrorBanner";
import { ROUTE_DEFS, navigationCategory } from "../routeConfig";
import { GlobalSearch, InvestigationShortcut, SavedViewsMenu } from "./WorkspaceTools";
import {PortalOnboarding} from './PortalOnboarding';
import { ScreenBoundary } from './ScreenBoundary';

const SIDEBAR_COLLAPSED_KEY = "dma-portal.ui.sidebarCollapsed";

function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function AppShell() {
  const { saveError } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();
  // Desktop-width "hide the main nav" toggle — separate from the mobile drawer above, which is
  // its own open/closed overlay. Persisted so the choice survives a reload.
  const [collapsed, setCollapsed] = useState(() => loadSidebarCollapsed());

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch {
      // localStorage unavailable — the choice just won't persist across reloads.
    }
  }, [collapsed]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
      if (event.key === "Escape") setSearchOpen(false);
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !['INPUT','TEXTAREA','SELECT'].includes((event.target as HTMLElement).tagName)) {
        const field=document.querySelector<HTMLInputElement>('#main-content input[type="search"]');
        if(field){event.preventDefault();field.focus();}
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(()=>{if(location.pathname==='/router'||location.pathname.startsWith('/router/')){window.scrollTo({top:0,left:0,behavior:'instant'});const content=document.getElementById('main-content');if(content)content.scrollLeft=0;}},[location.pathname]);

  useEffect(() => {
    document.title = `${currentTitleForPath(location.pathname)} · EFG ET Portal`;
  }, [location.pathname]);

  const currentRoute = [...ROUTE_DEFS].sort((a,b)=>b.path.length-a.path.length).find((route) =>
    location.pathname === route.path || (route.path !== "/" && location.pathname.startsWith(route.path)),
  );
  const currentTitle=location.pathname==='/router/rules'?'Routing Rules':location.pathname==='/router/brokers'?'B2B Brokers':currentRoute?.label??'Control center';

  return (
    <div className={`app-shell portal-theme${collapsed ? " app-shell--sidebar-collapsed" : ""}`}>
      <a className="portal-skip-link" href="#main-content">Skip to page content</a>
      <AlertEdgeFlash />
      <Sidebar isOpen={drawerOpen} onNavigate={() => setDrawerOpen(false)} collapsed={collapsed} />
      {drawerOpen && (
        <button
          className="app-shell__scrim"
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <div className="app-shell__main">
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {currentTitle} workspace loaded
        </span>
        <div className="app-shell__topbar">
          <button
            type="button"
            className="app-shell__menu-btn"
            aria-label="Toggle navigation"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <span className="topbar-icon topbar-icon--menu" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="app-shell__collapse-btn"
            aria-label={collapsed ? "Show main navigation" : "Hide main navigation"}
            aria-pressed={collapsed}
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Show main navigation" : "Hide main navigation"}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="M9 4v16" />
              <path d={collapsed ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"} />
            </svg>
          </button>
          <div className="app-shell__context">
            <span className="app-shell__context-eyebrow">EFG ET Portal</span>
            <span className="app-shell__context-page">{currentTitle}</span>
          </div>
          <div className="app-shell__topbar-spacer" />
          <div className="app-shell__market-state">
            <span aria-hidden="true" />
            Operations portal
          </div>
          <button type="button" className="quick-search__trigger" onClick={() => setSearchOpen(true)}>
            <small>GLOBAL</small>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m16 16 4 4" />
            </svg>
            <span>Search the portal…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <DisplayPreferences />
          <SavedViewsMenu />
          <InvestigationShortcut />
          <AlertBell />
          <RoleSwitcher />
        </div>
        <ServiceAlertBanner />
        <main className="app-shell__content et-modern-content" id="main-content" tabIndex={-1}>
          {location.pathname!=='/'&&<div className="et-workspace-breadcrumb" aria-label="Workspace category"><span>{navigationCategory(location.pathname)}</span><span aria-hidden="true">/</span><strong>{currentTitle}</strong></div>}
          {saveError && <ErrorBanner message={saveError} />}
          <ScreenBoundary resetKey={`${location.pathname}${location.search}`}>
            <Outlet />
          </ScreenBoundary>
        </main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PortalOnboarding />
    </div>
  );
}

function currentTitleForPath(pathname: string) {
  if (pathname === '/router/rules') return 'Routing Rules';
  if (pathname === '/router/brokers') return 'B2B Brokers';
  return [...ROUTE_DEFS].sort((a,b)=>b.path.length-a.path.length).find((route) =>
    pathname === route.path || (route.path !== '/' && pathname.startsWith(route.path)),
  )?.label ?? 'Control center';
}
