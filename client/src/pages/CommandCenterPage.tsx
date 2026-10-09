import { MarketReadinessPanel } from "../components/MarketReadinessPanel";
import { Link, useNavigate } from "react-router-dom";
import { fetchOverview } from "../api/screens/overview";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { formatNumber } from "../lib/format";
import { formatCairoTime } from "../lib/time";
import { Badge, toneForHealth, toneForStatus } from "../components/Badge";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ApiError } from "../api/client";
import { useMonitoringAlerts } from "../context/MonitoringAlertsContext";
import { useWorkspace } from "../context/WorkspaceContext";
import "./OperationsSuite.css";

export function CommandCenterPage() {
  const navigate = useNavigate();
  const { cards, pendingEvents, acknowledge, mute, requestDesktopPermission, desktopPermission } = useMonitoringAlerts();
  const { investigationItems, pinItem } = useWorkspace();
  const query = useScreenQuery({ queryKey: queryKeys.overview(), queryFn: (signal) => fetchOverview(signal), staleTime: STALE_TIME.reporting, screenKey: "overview" });
  const bundle = query.data?.data[0];
  const critical = pendingEvents.filter((event) => event.severity === "critical").length;
  const alertingCards = cards.filter((card) => card.pendingAlertCount > 0 || card.newRowCount > 0).length;
  const health = bundle?.systemHealth ?? [];
  const healthySystems = health.filter((item) => item.status === "healthy").length;
  const latestOrders = bundle?.latestOrders ?? [];

  return <div className="ops-page command-center">
    <section className="ops-hero">
      <div>
        <span className="ops-eyebrow"><i /> Live operations workspace</span>
        <h1>DMA command center</h1>
        <p>What needs attention now, with one-click access to the order, alert, configuration, and evidence behind it.</p>
      </div>
      <div className="ops-hero__actions">
        {desktopPermission !== "granted" && <button type="button" className="btn btn--secondary" onClick={() => void requestDesktopPermission()}>Enable Windows alerts</button>}
        <button type="button" className="btn btn--secondary" onClick={query.refresh} disabled={query.isRefreshing}>{query.isRefreshing ? "Refreshing…" : "Refresh command center"}</button>
        <Link className="btn btn--primary" to="/monitoring">Open alert inbox</Link>
      </div>
    </section>

    {query.isError && <ErrorBanner message={query.error instanceof ApiError ? query.error.message : "Unable to load command-center totals."} onRetry={query.refresh} />}
    {query.isPending && <LoadingSkeleton variant="cards" rows={5} />}

    <section className="ops-priority-strip" aria-label="Operational priorities">
      <Link className={pendingEvents.length ? "is-critical" : "is-healthy"} to="/monitoring"><span>Needs action</span><strong>{formatNumber(pendingEvents.length)}</strong><small>{critical} critical · {alertingCards} alerting cards</small></Link>
      <Link to="/orders"><span>Orders today</span><strong>{formatNumber(bundle?.ordersToday ?? 0)}</strong><small>{formatNumber(bundle?.rejectedOrders ?? 0)} rejected</small></Link>
      <Link to="/orders?executionState=completed"><span>Successfully routed</span><strong>{formatNumber(bundle?.successfullyRouted ?? 0)}</strong><small>Live DMA-enabled markets</small></Link>
      <Link to="/performance"><span>Platform health</span><strong>{healthySystems}/{health.length || 3}</strong><small>Systems reporting healthy</small></Link>
      <Link to="/investigation"><span>Case workspace</span><strong>{formatNumber(investigationItems.length)}</strong><small>Pinned evidence items</small></Link>
    </section>

    <MarketReadinessPanel />

    <div className="ops-command-grid">
      <section className="ops-panel ops-panel--alerts">
        <header><div><span>Action center</span><h2>New operational alerts</h2></div><Link to="/monitoring">All alerts ↗</Link></header>
        <div className="ops-action-list">
          {pendingEvents.slice(0, 6).map((event) => <article key={event.id} className={`ops-alert-row ops-alert-row--${event.severity}`}>
            <button type="button" className="ops-alert-row__open" onClick={() => navigate(`/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`)}>
              <i /><span><b>{event.cardTitle}</b><small>{event.b2bBroker ?? "Unknown broker"} · {event.rejectionReason ?? `${event.newRowCount} new rows`}</small></span><Badge tone={event.severity === "critical" ? "bad" : event.severity === "warning" ? "warn" : "info"}>{event.severity}</Badge>
            </button>
            <div><button type="button" onClick={() => void pinItem({ kind: "monitor", title: event.cardTitle, subtitle: `${event.b2bBroker ?? "Unknown broker"} · ${event.rejectionReason ?? "New result"}`, path: `/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`, metadata: { eventId: event.id } })}>Pin</button><button type="button" onClick={() => void mute(event.cardId, "once")}>Mute once</button><button type="button" onClick={() => void acknowledge(event.cardId)}>Acknowledge</button></div>
          </article>)}
          {pendingEvents.length === 0 && <div className="ops-positive"><span>✓</span><div><strong>No unacknowledged alerts</strong><p>The action center is clear. Monitoring continues in the background.</p></div></div>}
        </div>
      </section>

      <section className="ops-panel">
        <header><div><span>Live infrastructure</span><h2>System health</h2></div><Link to="/performance">Performance ↗</Link></header>
        <div className="ops-health-list">
          {health.map((item) => <article key={item.system}><i className={`is-${item.status}`} /><div><strong>{item.system}</strong><small>{item.message}</small></div><Badge tone={toneForHealth(item.status)}>{item.status}</Badge></article>)}
          {!health.length && <p className="ops-muted">Health data is loading.</p>}
        </div>
        <div className="ops-quick-actions">
          <Link to="/orders">Search orders <span>→</span></Link><Link to="/fix-parser">Parse FIX log <span>→</span></Link><Link to="/b2broker">Inspect broker <span>→</span></Link><Link to="/tasks">Assign task <span>→</span></Link>
        </div>
      </section>
    </div>

    <section className="ops-panel ops-panel--orders">
      <header><div><span>Live order feed</span><h2>Latest DMA orders</h2></div><Link to="/orders">Advanced search ↗</Link></header>
      <div className="ops-order-table"><table><thead><tr><th>Order</th><th>Security</th><th>Broker</th><th>Market</th><th>Quantity</th><th>Status</th><th>Time</th><th /></tr></thead><tbody>
        {latestOrders.slice(0, 10).map((order) => <tr key={order.orderId}><td className="mono">#{order.orderId}</td><td><strong>{order.bloombergCode ?? order.stock}</strong><small>{order.stock}</small></td><td className="mono">{order.b2bBroker}</td><td>{order.market}</td><td className="mono numeric">{formatNumber(order.quantity)}</td><td><Badge tone={toneForStatus(order.orderStatus)}>{order.orderStatus}</Badge></td><td className="mono">{formatCairoTime(order.orderTime)}</td><td><Link to={`/orders/${encodeURIComponent(order.orderId)}/journey?source=today`}>Journey →</Link></td></tr>)}
      </tbody></table>{!latestOrders.length && <p className="ops-muted">No orders are available in the current live scope.</p>}</div>
    </section>
  </div>;
}
