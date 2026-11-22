import {useDebouncedValue} from "../lib/useDebouncedValue";
import { useEffect,useMemo,useRef,useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { fetchOrders } from "../api/screens/orders";
import { searchB2Brokers } from "../api/screens/b2broker";
import { searchSecurities } from "../api/screens/securities";
import { fetchLocalBrokerMarkets } from "../api/screens/localBrokers";
import type { OrderRow, ScreenKey } from "../api/types";
import { canAccessScreen } from "../lib/permissions";
import { ROUTE_DEFS } from "../routeConfig";
import { useAuth } from "../context/AuthContext";
import { useMonitoringAlerts } from "../context/MonitoringAlertsContext";
import { useWorkspace } from "../context/WorkspaceContext";
import {useExperience} from '../context/ExperienceContext';
import "./WorkspaceTools.css";

function todayRange(day:string): { fromUtc: string; toUtc: string } {
  const now = new Date(`${day}T00:00:00Z`);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate() + 1);
  return { fromUtc: from.toISOString(), toUtc: to.toISOString() };
}

interface SearchResult {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  path: string;
  kind: "order" | "broker" | "security" | "monitor" | "screen" | "local-broker";
}

function readRecentSearches(key:string):string[]{
  try {const value=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(value)?value.filter(item=>typeof item==='string').slice(0,6):[];}
  catch{return [];}
}

export function GlobalSearch({ open, onClose, mapPath = (path: string) => path }: { open: boolean; onClose: () => void; mapPath?: (path: string) => string }) {
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cards } = useMonitoringAlerts();
  const { pinItem } = useWorkspace();
  const recentKey=`efg-et:v2:${user?.id??'anonymous'}:recent-searches`;
  const [recent,setRecent]=useState<string[]>(()=>readRecentSearches(recentKey));
  useEffect(()=>setRecent(readRecentSearches(recentKey)),[recentKey]);
  const typed=search.trim().toLowerCase(),normalized=useDebouncedValue(typed),pendingSearch=typed!==normalized;
  const enabled=open&&!pendingSearch&&normalized.length>=2;
  const day=new Date().toISOString().slice(0,10);
  const range=useMemo(()=>todayRange(day),[day]);
  const identityScope=[user?.id,user?.role,user?.desks??[]];
  const dialog=useRef<HTMLDialogElement>(null),searchInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{const node=dialog.current;if(!node)return;if(open&&!node.open){node.showModal();searchInput.current?.focus();}else if(!open&&node.open)node.close();},[open]);
  const orderAccess = Boolean(user && canAccessScreen(user.role, "orders"));
  const brokerAccess = Boolean(user && canAccessScreen(user.role, "b2broker"));
  const securityAccess = Boolean(user && canAccessScreen(user.role, "securities"));
  const localBrokerAccess = Boolean(user && canAccessScreen(user.role, "local-brokers"));

  const orders = useQuery({
    queryKey: ["global-search", "orders",identityScope, normalized,range],
    queryFn: ({ signal }) => fetchOrders({ source: "today", ...range, search: normalized, page: 1, pageSize: 5 }, signal),
    enabled: enabled && orderAccess,
    staleTime: 20_000,
  });
  const brokers = useQuery({
    queryKey: ["global-search", "brokers",identityScope, normalized],
    queryFn: ({ signal }) => searchB2Brokers({ query: normalized }, signal),
    enabled: enabled && brokerAccess,
    staleTime: 60_000,
  });
  const securities = useQuery({
    queryKey: ["global-search", "securities",identityScope, normalized],
    queryFn: ({ signal }) => searchSecurities({ query: normalized, page: 1, pageSize: 5 }, signal),
    enabled: enabled && securityAccess,
    staleTime: 60_000,
  });
  const localBrokers = useQuery({
    queryKey: ["global-search", "local-brokers",identityScope],
    queryFn: ({ signal }) => fetchLocalBrokerMarkets(undefined, signal),
    enabled: enabled && localBrokerAccess,
    staleTime: 60_000,
  });

  const results = useMemo<SearchResult[]>(() => {
    const screenResults = ROUTE_DEFS
      .filter((route) => user && canAccessScreen(user.role, route.screen) && route.label.toLowerCase().includes(typed))
      .slice(0, 4)
      .map((route) => ({ id: `screen-${route.path}`, category: "Screen", title: route.label, subtitle: "Open workspace", path: route.path, kind: "screen" as const }));
    if (!enabled) return typed ? screenResults : ROUTE_DEFS.filter(route=>user&&canAccessScreen(user.role,route.screen)).slice(0, 6).map((route) => ({ id: `screen-${route.path}`, category: "Screen", title: route.label, subtitle: "Open workspace", path: route.path, kind: "screen" as const }));
    const orderResults = (orders.data?.data ?? []).map((order: OrderRow) => ({
      id: `order-${order.orderId}`,
      category: "Order",
      title: `#${order.orderId} · ${order.bloombergCode ?? order.stock}`,
      subtitle: `${order.b2bBroker} · ${order.market} · ${order.orderStatus}`,
      path: `/orders/${encodeURIComponent(order.orderId)}/journey?source=today`,
      kind: "order" as const,
    }));
    const brokerResults = (brokers.data?.data ?? []).slice(0, 5).map((broker) => ({
      id: `broker-${broker.b2bBrokerId}`,
      category: "B2B broker",
      title: broker.code,
      subtitle: `${broker.hub} · ${broker.suspended ? "Suspended" : "Active"}`,
      path: `/b2broker?b2bBrokerId=${encodeURIComponent(broker.b2bBrokerId)}`,
      kind: "broker" as const,
    }));
    const securityResults = (securities.data?.data ?? []).slice(0, 5).map((security) => ({
      id: `security-${security.securityId}`,
      category: "Security",
      title: security.bloombergCode ?? security.exchangeSymbol ?? security.securityId,
      subtitle: `${security.market} · Security ${security.securityId}`,
      path: `/securities?query=${encodeURIComponent(security.bloombergCode ?? security.securityId)}`,
      kind: "security" as const,
    }));
    const seenLocal = new Set<string>();
    const localResults = (localBrokers.data?.data ?? []).filter((row) => {
      const match = `${row.localBrokerCode} ${row.market} ${row.b2bBroker ?? ""}`.toLowerCase().includes(normalized);
      if (!match || seenLocal.has(row.localBrokerId)) return false;
      seenLocal.add(row.localBrokerId);
      return true;
    }).slice(0, 4).map((row) => ({
      id: `local-${row.localBrokerId}`,
      category: "Local broker",
      title: row.localBrokerCode,
      subtitle: `${row.market} · ${row.b2bBroker ?? "No B2B mapping"}`,
      path: `/local-brokers?localBroker=${encodeURIComponent(row.localBrokerCode)}`,
      kind: "local-broker" as const,
    }));
    const monitorResults = cards.filter((card) => `${card.title} ${card.id}`.toLowerCase().includes(normalized)).slice(0, 4).map((card) => ({
      id: `monitor-${card.id}`,
      category: "Monitor",
      title: card.title,
      subtitle: `${card.effectiveRowCount} active rows · ${card.severity}`,
      path: `/monitoring/${encodeURIComponent(card.id)}`,
      kind: "monitor" as const,
    }));
    return [...screenResults, ...orderResults, ...brokerResults, ...securityResults, ...localResults, ...monitorResults];
  }, [normalized,typed, enabled, orders.data, brokers.data, securities.data, localBrokers.data, cards, user]);

  function go(path: string) {
    if(search.trim().length>=2){const next=[search.trim(),...recent.filter(item=>item.toLowerCase()!==search.trim().toLowerCase())].slice(0,6);setRecent(next);try{localStorage.setItem(recentKey,JSON.stringify(next));}catch{/* Recent searches remain for this session. */}}
    navigate(mapPath(path));
    setSearch("");
    onClose();
  }

  const loading = (pendingSearch&&typed.length>=2) || (enabled&&(orders.isFetching || brokers.isFetching || securities.isFetching || localBrokers.isFetching));
  return (
    <dialog ref={dialog} className="quick-search workspace-search portal-global-search" aria-label="Search EFG ET Portal" onCancel={event=>{event.preventDefault();onClose();}} onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
      <div className="quick-search__dialog workspace-search__dialog" onMouseDown={(event) => event.stopPropagation()}>
        <div className="quick-search__input-wrap">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg>
          <input ref={searchInput} type="search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && results[0]) go(results[0].path); }} placeholder="Search order ID, Bloomberg, broker, security or screen…" aria-label="Search all portal data" />
          {search&&<button type="button" className="portal-global-search__clear" aria-label="Clear global search" onClick={()=>{setSearch('');searchInput.current?.focus();}}>Clear</button>}
          <button type="button" className="portal-global-search__clear" aria-label="Close search" onClick={onClose}>×</button><kbd>ESC</kbd>
        </div>
        <div className="workspace-search__hint"><span>Search & commands</span><small>Enter opens the first result · minimum 2 characters for live data</small></div>
        {!typed&&<div className="workspace-search__commands" aria-label="Quick commands"><button onClick={()=>go('/tasks?create=1')}>＋ Create task</button>{orderAccess&&<button onClick={()=>go('/force-cancel')}>⇄ Force cancel review</button>}<button onClick={()=>go('/investigation')}>⌕ Open investigation</button>{canAccessScreen(user?.role??null,'monitoring')&&<button onClick={()=>go('/monitoring')}>◉ Open work inbox</button>}</div>}
        {!typed&&recent.length>0&&<div className="workspace-search__recent"><header><strong>Recent searches</strong><button type="button" onClick={()=>{setRecent([]);try{localStorage.removeItem(recentKey);}catch{/* Cleared for this session. */}}}>Clear</button></header>{recent.map(item=><button type="button" key={item} onClick={()=>setSearch(item)}>↗ {item}</button>)}</div>}
        <div className="quick-search__results workspace-search__results">
          {results.map((result) => (
            <div className="workspace-search__result" key={result.id}>
              <button type="button" onClick={() => go(result.path)}>
                <span className="workspace-search__category">{result.category}</span>
                <span><strong>{result.title}</strong><small>{result.subtitle}</small></span>
                <span aria-hidden="true">↗</span>
              </button>
              {result.kind !== "screen" && <button type="button" className="workspace-search__pin" title="Pin to investigation" aria-label={`Pin ${result.title} to investigation`} onClick={() => void pinItem({ kind: result.kind as Exclude<SearchResult["kind"], "screen">, title: result.title, subtitle: result.subtitle, path: result.path, metadata: {} })}>＋</button>}
            </div>
          ))}
          {loading && <p className="quick-search__empty">Searching live portal data…</p>}
          {enabled&&(orders.isError||brokers.isError||securities.isError||localBrokers.isError)&&<p className="quick-search__empty" role="status">Some search sources are unavailable. Available matches are still shown; try Refresh on the relevant screen.</p>}
          {!loading && results.length === 0 && <p className="quick-search__empty" role="status">No matches. Try a shorter order ID, broker code or Bloomberg identifier, or clear the search above.</p>}
        </div>
      </div>
    </dialog>
  );
}

export function SavedViewsMenu() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { savedViews, saveView, removeView, restoreView } = useWorkspace();
  const {announce}=useExperience();
  const currentRoute = ROUTE_DEFS.find((route) => location.pathname === route.path || (route.path !== "/" && location.pathname.startsWith(route.path)));
  const path = `${location.pathname}${location.search}`;
  const alreadySaved = savedViews.some((view) => view.path === path);

  return <div className="workspace-menu">
    <button type="button" className="workspace-tool-btn" onClick={() => setOpen((value) => !value)} aria-expanded={open} title="Saved views">
      <span aria-hidden="true">☆</span><span className="workspace-tool-btn__label">Views</span>{savedViews.length > 0 && <b>{savedViews.length}</b>}
    </button>
    {open && <div className="workspace-menu__panel">
      <header><div><span>Personal workspace</span><strong>Saved views</strong></div><button type="button" onClick={() => setOpen(false)}>×</button></header>
      <button type="button" className="workspace-menu__save" disabled={alreadySaved} onClick={() => void saveView({ name: currentRoute?.label ?? "Portal view", path, screen: (currentRoute?.screen ?? "overview") as ScreenKey })}>
        {alreadySaved ? "✓ This filtered view is saved" : "+ Save current filters and page"}
      </button>
      <div className="workspace-menu__list">
        {savedViews.map((view) => <div key={view.id}><button type="button" onClick={() => { navigate(view.path); setOpen(false); }}><strong>{view.name}</strong><small>{view.path}</small></button><button type="button" aria-label={`Remove ${view.name}`} onClick={() => void removeView(view.id).then(()=>announce(`${view.name} removed.`,{label:'Undo',run:()=>restoreView(view)}))}>×</button></div>)}
        {savedViews.length === 0 && <p>No saved views yet. Save a filtered orders or monitoring screen here.</p>}
      </div>
    </div>}
  </div>;
}

export function InvestigationShortcut() {
  const navigate = useNavigate();
  const { investigationItems } = useWorkspace();
  return <button type="button" className="workspace-tool-btn" onClick={() => navigate("/investigation")} title="Investigation workspace"><span aria-hidden="true">⌕</span><span className="workspace-tool-btn__label">Case</span>{investigationItems.length > 0 && <b>{investigationItems.length}</b>}</button>;
}
