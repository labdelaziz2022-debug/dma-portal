import { DataFreshness } from '../components/DataFreshness';
import { groupMonitoringEvents } from '../lib/notificationGroups';
import { MarketSchedulePanel } from '../components/MarketSchedulePanel';
import { Link } from 'react-router-dom';
import { fetchOverview } from '../api/screens/overview';
import { queryKeys } from '../api/queryKeys';
import { useScreenQuery, STALE_TIME } from '../lib/useScreenQuery';
import { formatNumber } from '../lib/format';
import { ErrorBanner } from '../components/ErrorBanner';
import { useMonitoringAlerts } from '../context/MonitoringAlertsContext';
import './OperationsSuite.css';
import {useMemo,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {canAccessScreen} from '../lib/permissions';
import {ROUTE_DEFS} from '../routeConfig';
import {PortalSelect} from '../components/PortalSelect';

export function CommandCenterPage() {
  const {user}=useAuth();
  const shortcutKey=`dma.ux.home-shortcuts:${user?.id??'anonymous'}`;
  const allowed=useMemo(()=>ROUTE_DEFS.filter(route=>user&&canAccessScreen(user,route.screen,route.path)),[user]);
  const defaults=useMemo(()=>allowed.filter(route=>['/orders','/monitoring','/tasks','/investigation'].includes(route.path)).slice(0,4).map(route=>route.path),[allowed]);
  const [shortcutPaths,setShortcutPaths]=useState<string[]>(()=>{try{const value=JSON.parse(localStorage.getItem(shortcutKey)??'[]');return Array.isArray(value)&&value.length?value.slice(0,6):defaults;}catch{return defaults;}});
  const [shortcutDraft,setShortcutDraft]=useState('');
  const shortcuts=shortcutPaths.flatMap(path=>allowed.find(route=>route.path===path)??[]);
  function saveShortcuts(next:string[]){setShortcutPaths(next);try{localStorage.setItem(shortcutKey,JSON.stringify(next));}catch{/* Keep browser-session choices. */}}
  const {pendingEvents,isLoading:alertsLoading,pollingError,lastSyncAtUtc}=useMonitoringAlerts();
  const query=useScreenQuery({queryKey:queryKeys.overview(),queryFn:signal=>fetchOverview(signal),staleTime:STALE_TIME.reporting,screenKey:'overview'});
  const bundle=query.isError?undefined:query.data?.data[0];
  const issueGroups=groupMonitoringEvents(pendingEvents);
  const health=bundle?.systemHealth ?? [];
  const number=(value:number|undefined)=>value===undefined?'—':formatNumber(value);
  return <div className="ops-page home-minimal">
    <header className="home-heading"><div><h1>Home</h1><p>Your trading day, at a glance.</p></div><DataFreshness screenTitle="Overview" updatedAtUtc={query.data?.lastUpdatedUtc} fetching={query.isRefreshing} error={query.isError}/></header>
    {query.isError&&<ErrorBanner message="Order totals are unavailable. Open Orders for details; market phases and alerts remain available." onRetry={query.refresh}/>}
    <section className="home-summary" aria-label="Today's summary" aria-busy={query.isPending}>
      <Link to="/orders"><span>Orders today</span><strong>{number(bundle?.ordersToday)}</strong></Link>
      <Link to="/orders?status=Rejected"><span>Rejections</span><strong>{number(bundle?.rejectedOrders)}</strong>{Boolean(bundle?.rejectedOrders)&&<small className="home-attention-badge">Needs a look</small>}</Link>
      <Link to="/monitoring"><span>Open issues</span><strong>{alertsLoading?'—':formatNumber(issueGroups.length)}</strong></Link>
      <Link to="/performance"><span>Platform health</span><strong>{health.length?`${health.filter(item=>item.status==='healthy').length} / ${health.length}`:'—'}</strong><small>{health.length?'Reporting checks':'Not available'}</small></Link>
    </section>
    <section className="home-shortcuts" aria-label="My shortcuts"><header><div><h2>My workspace</h2><p>Quick access for your role</p></div><details><summary className="btn btn--ghost">Customize</summary><div><PortalSelect aria-label="Add workspace shortcut" value={shortcutDraft} onChange={event=>setShortcutDraft(event.target.value)}><option value="">Choose a screen…</option>{allowed.filter(route=>!shortcutPaths.includes(route.path)).map(route=><option key={route.path} value={route.path}>{route.label}</option>)}</PortalSelect><button className="btn btn--primary" disabled={!shortcutDraft} onClick={()=>{saveShortcuts([...shortcutPaths,shortcutDraft].slice(0,6));setShortcutDraft('');}}>Add shortcut</button><button className="btn btn--secondary" onClick={()=>saveShortcuts(defaults)}>Reset for my role</button></div></details></header><div>{shortcuts.map(route=><article key={route.path}><Link to={route.path}><span aria-hidden="true">{route.icon}</span><strong>{route.label}</strong><small>Open workspace →</small></Link><button type="button" aria-label={`Remove ${route.label} shortcut`} onClick={()=>saveShortcuts(shortcutPaths.filter(path=>path!==route.path))}>×</button></article>)}</div></section>
    <MarketSchedulePanel onRefresh={query.refresh}/>
    <section className="ops-panel home-attention"><header><h2>Needs attention</h2><DataFreshness updatedAtUtc={lastSyncAtUtc} error={pollingError} intervalMs={4000}/><Link to="/monitoring">All alerts →</Link></header>
      {issueGroups.slice(0,4).map(group=>{const event=group.latest;return <Link className="home-attention-row" key={event.id} to={`/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`}><i className={event.severity==='critical'?'is-critical':''} aria-hidden="true"/><span><strong>{event.b2bBroker ?? event.cardTitle}</strong><small>{event.rejectionReason ?? `${event.newRowCount} new results`}</small></span><b>Open alert →</b></Link>;})}
      {!pendingEvents.length&&<p className="home-clear">{pollingError?'Alert updates unavailable; retrying automatically.':alertsLoading?'Loading alerts…':"No new alerts. You're all caught up."}</p>}
    </section>
  </div>;
}
