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

export function CommandCenterPage() {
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
    <MarketSchedulePanel onRefresh={query.refresh}/>
    <section className="ops-panel home-attention"><header><h2>Needs attention</h2><DataFreshness updatedAtUtc={lastSyncAtUtc} error={pollingError} intervalMs={4000}/><Link to="/monitoring">All alerts →</Link></header>
      {issueGroups.slice(0,4).map(group=>{const event=group.latest;return <Link className="home-attention-row" key={event.id} to={`/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`}><i className={event.severity==='critical'?'is-critical':''} aria-hidden="true"/><span><strong>{event.b2bBroker ?? event.cardTitle}</strong><small>{event.rejectionReason ?? `${event.newRowCount} new results`}</small></span><b>Open alert →</b></Link>;})}
      {!pendingEvents.length&&<p className="home-clear">{pollingError?'Alert updates unavailable; retrying automatically.':alertsLoading?'Loading alerts…':"No new alerts. You're all caught up."}</p>}
    </section>
  </div>;
}
