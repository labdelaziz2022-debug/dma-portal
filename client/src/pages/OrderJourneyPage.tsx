import { OperationsExport } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { fetchOrderExecutions, fetchOrders } from "../api/screens/orders";
import { queryKeys } from "../api/queryKeys";
import { formatCairoDateTime } from "../lib/time";
import { formatDecimal, formatNumber } from "../lib/format";
import { Badge, toneForStatus } from "../components/Badge";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ErrorBanner } from "../components/ErrorBanner";
import { ApiError } from "../api/client";
import { useWorkspace } from "../context/WorkspaceContext";
import { useAuth } from "../context/AuthContext";
import { DataTable, type ColumnDef } from "../components/DataTable";
import type { OrderExecutionRow } from "../api/types";
import "./OperationsSuite.css";

function journeyRange(source: "today" | "historical") {
  const to = new Date();
  to.setUTCDate(to.getUTCDate() + 1);
  to.setUTCHours(0, 0, 0, 0);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - (source === "historical" ? 31 : 7));
  return { fromUtc: from.toISOString(), toUtc: to.toISOString() };
}

export function OrderJourneyPage() {
  const { orderId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const source = searchParams.get("source") === "historical" ? "historical" : "today";
  const { user } = useAuth();
  const { pinItem, investigationItems } = useWorkspace();
  const range = useMemo(() => journeyRange(source), [source]);
  const orderQuery = useQuery({ queryKey: ["order-journey", user?.id ?? "anonymous", source, orderId], queryFn: ({ signal }) => fetchOrders({ source, ...range, orderId, orderIdMode: "in", page: 1, pageSize: 1 }, signal), enabled: Boolean(orderId) });
  const order = orderQuery.data?.data[0];
  const executionsQuery = useQuery({ queryKey: queryKeys.orderExecutions(orderId, source, user?.id), queryFn: ({ signal }) => fetchOrderExecutions(orderId, source, signal), enabled: Boolean(order) });
  const executions = executionsQuery.data?.data ?? [];
  const executed = executions.reduce((sum, item) => sum + item.lastShares, 0);
  const avgPrice = executed > 0 ? executions.reduce((sum, item) => sum + item.price * item.lastShares, 0) / executed : null;
  const pinned = investigationItems.some((item) => item.kind === "order" && item.path.includes(`/orders/${encodeURIComponent(orderId)}/journey`));
  const executionColumns:ColumnDef<OrderExecutionRow>[]=[
    {key:'fill',label:'Fill',render:fill=>fill.fillNumber,sortAccessor:fill=>fill.fillNumber},
    {key:'operation',label:'Operation no.',render:fill=>fill.operationNumber,sortAccessor:fill=>fill.operationNumber},
    {key:'time',label:'Operation time (machine time)',render:fill=>new Date(fill.operationTime).toLocaleString(),sortAccessor:fill=>fill.operationTime},
    {key:'shares',label:'Last shares',render:fill=>formatNumber(fill.lastShares),sortAccessor:fill=>fill.lastShares,align:'right'},
    {key:'price',label:'Fill price',render:fill=>formatDecimal(fill.price),sortAccessor:fill=>fill.price,align:'right'},
    {key:'cumulative',label:'Cumulative',render:fill=>formatNumber(fill.cumulativeQuantity),sortAccessor:fill=>fill.cumulativeQuantity,align:'right'}
  ];

  if (orderQuery.isPending) return <div className="ops-page"><LoadingSkeleton variant="block" rows={5} /></div>;
  if (orderQuery.isError) return <div className="ops-page"><ErrorBanner message={orderQuery.error instanceof ApiError ? orderQuery.error.message : "Unable to load this order."} onRetry={() => void orderQuery.refetch()} /></div>;
  if (!order) return <div className="ops-page"><section className="ops-empty"><span>⌕</span><h1>Order {orderId} was not found</h1><p>It may be outside the {source === "today" ? "seven-day live" : "31-day archive"} search window or outside your entitlement.</p><Link className="btn btn--primary" to={`/orders?source=${source}&orderId=${encodeURIComponent(orderId)}`}>Search orders</Link></section></div>;

  const progress = order.quantity > 0 ? Math.min(100, (order.executedQuantity / order.quantity) * 100) : 0;
  return <div className="ops-page journey-page operations-workspace">
    <section className="ops-hero ops-hero--compact"><div><span className="ops-eyebrow"><i /> {source === "historical" ? "Archive" : "Live DMA"} order journey</span><h1>Order <span className="mono">#{order.orderId}</span></h1><p>{order.bloombergCode ?? order.stock} · {order.market} · {order.b2bBroker} · {order.account}</p></div><div className="ops-hero__actions"><button type="button" className="btn btn--secondary" disabled={orderQuery.isFetching||executionsQuery.isFetching} onClick={()=>{void orderQuery.refetch();void executionsQuery.refetch();}}>Refresh</button><Link className="btn btn--secondary" to={`/orders?source=${source}&orderId=${encodeURIComponent(order.orderId)}`}>← Back to orders</Link><button type="button" className="btn btn--primary" disabled={pinned} onClick={() => void pinItem({ kind: "order", title: `Order #${order.orderId}`, subtitle: `${order.bloombergCode ?? order.stock} · ${order.b2bBroker} · ${order.orderStatus}`, path: `/orders/${encodeURIComponent(order.orderId)}/journey?source=${source}`, metadata: { orderId: order.orderId, broker: order.b2bBroker, market: order.market } })}>{pinned ? "✓ Pinned to case" : "+ Pin to investigation"}</button></div></section>

    <section className="journey-summary">
      <article><span>Order status</span><strong><Badge tone={toneForStatus(order.orderStatus)}>{order.orderStatus}</Badge></strong><small>FIX {order.fixStatus}</small></article>
      <article><span>Ordered quantity</span><strong>{formatNumber(order.quantity)}</strong><small>@ {formatDecimal(order.price)}</small></article>
      <article className="is-accent"><span>Executed quantity</span><strong>{formatNumber(order.executedQuantity)}</strong><small>{progress.toFixed(1)}% filled</small></article>
      <article><span>Average fill</span><strong>{avgPrice === null ? "—" : formatDecimal(avgPrice)}</strong><small>{executions.length} execution{executions.length === 1 ? "" : "s"}</small></article>
    </section>

    {executionsQuery.isError && <ErrorBanner message="Execution history is unavailable. Order totals remain shown; retry to load fills." onRetry={()=>void executionsQuery.refetch()}/>}
    <p className="journey-source-status">Orders source: {source==='historical'?'archive':'live'} · Remaining quantity: {formatNumber(Math.max(0,order.quantity-order.executedQuantity))} · Individual client/market send and receive timestamps are not supplied by the Orders query. Use the FIX Parser with both logs for measured leg latency.</p>
    <div className="journey-layout">
      <section className="ops-panel journey-timeline"><header><div><span>Event sequence</span><h2>Lifecycle timeline</h2></div><small>UTC source · Cairo display</small></header><ol>
        <li className="is-complete"><i>1</i><div><strong>Order received</strong><p>New {order.orderType.toLowerCase()} request received from {order.b2bBroker}.</p><time>{formatCairoDateTime(order.orderTime)}</time></div></li>
        <li className={order.orderStatus.toLowerCase().includes("reject") ? "is-failed" : "is-complete"}><i>2</i><div><strong>{order.orderStatus.toLowerCase().includes("reject") ? "Order rejected" : "Current acceptance state"}</strong><p>{order.rejectReason ?? `${order.orderStatus} · FIX ${order.fixStatus}`}</p><time>Acceptance timestamp is not exposed by the Orders query</time></div></li>
        {executions.map((fill, index) => <li className="is-complete" key={fill.executionId}><i>{index + 3}</i><div><strong>Execution {fill.fillNumber}</strong><p>{formatNumber(fill.lastShares)} shares @ {formatDecimal(fill.price)} · cumulative {formatNumber(fill.cumulativeQuantity)}</p><time>{formatCairoDateTime(fill.operationTime)} · operation {fill.operationNumber}</time></div></li>)}
        {!executionsQuery.isPending && !executionsQuery.isError && !executions.length && <li><i>3</i><div><strong>Awaiting execution</strong><p>No rows are currently recorded in dma.Executions for this order.</p><time>Open order state</time></div></li>}
      </ol></section>

      <aside className="ops-panel journey-context"><header><div><span>Evidence</span><h2>Order context</h2></div></header><dl>
        <div><dt>Bloomberg</dt><dd>{order.bloombergCode ?? "—"}</dd></div><div><dt>Security ID</dt><dd>{order.securityId}</dd></div><div><dt>Market / ID</dt><dd>{order.market} / {order.marketId}</dd></div><div><dt>B2B broker</dt><dd>{order.b2bBroker}</dd></div><div><dt>Local broker</dt><dd>{order.localBrokerCode ?? "—"}</dd></div><div><dt>Account</dt><dd>{order.account}</dd></div><div><dt>ISIN</dt><dd>{order.isin ?? "—"}</dd></div><div><dt>SEDOL</dt><dd>{order.sedol ?? "—"}</dd></div><div><dt>Exchange symbol</dt><dd>{order.exchangeSymbol ?? "—"}</dd></div><div><dt>Expiry</dt><dd>{order.orderExpiryTerm}</dd></div>
      </dl>{order.rejectReason && <div className="journey-reject"><span>Rejection reason</span><strong>{order.rejectReason}</strong></div>}</aside>
    </div>
    <section className="ops-panel journey-fill-panel"><header className="operations-header__main"><h2>Fill history · {executions.length} loaded</h2><OperationsExport rows={executions} filename={`dma-order-${order.orderId}-fills.csv`}/></header>{executionsQuery.isPending?<LoadingSkeleton rows={3}/>:executionsQuery.isError?<p>Fill history could not be loaded.</p>:<DataTable caption={`Order ${order.orderId} fill history`} columns={executionColumns} rows={executions} getRowId={fill=>String(fill.executionId)}/>}</section>
  </div>;
}
