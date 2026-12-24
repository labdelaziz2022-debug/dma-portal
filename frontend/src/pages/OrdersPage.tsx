import {canCancel} from '../lib/permissions';
import { brokerReportingDay, cairoReportingDayRange } from '../lib/brokerAnalysisPeriod';
import {useInstantFilters} from '../lib/useInstantFilters';
import {orderJourneyPath} from '../lib/orderLifecycle';
import {PortalSelect} from '../components/PortalSelect';
import { exactOrderDay, validOrderPeriod } from '../lib/orderPeriod';
import { SearchField } from '../components/SearchField';
import {OrderIdentity} from '../components/OrderIdentity';
import {OrderApiFixMessages} from '../components/OrderApiFixMessages';
import {escapeCsvCell as csvCell} from "../lib/csv";
import { DataFreshness } from "../components/DataFreshness";
import { MonitoringColumnEditor, useMonitoringColumns } from "../components/MonitoringViewControls";
import { useAuth } from "../context/AuthContext";
import { createContext, useContext, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./OrdersPage.filters.css";
import "./OrdersPage.detail.css";
import { Link, useSearchParams } from "react-router-dom";
import { isCancelledError,  useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAllOrderRows,
  fetchOrderExecutions,
  fetchOrders,
  fetchOrdersScope,
} from "../api/screens/orders";
import { queryKeys } from "../api/queryKeys";
import { STALE_TIME } from "../lib/useScreenQuery";
import { filtersToSearchParams } from "../lib/filterUrl";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { OrderColumnLookup, columnTextMatches, type ColumnTextFilter } from "../components/OrderColumnLookup";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { Badge, toneForStatus } from "../components/Badge";
import { formatDecimal, formatNumber, downloadCsv } from "../lib/format";
import {
  formatCairoDate,
  formatCairoDateTime,
  formatCairoTime,
  formatElapsedTime,
} from "../lib/time";
import { ApiError } from "../api/client";
import type {
  OrderDateFilterMode,
  OrderExecutionRow,
  OrderNumberFilterMode,
  OrderRow,
  OrderSelectFilterMode,
  OrdersQueryParams,
  OrderTextFilterMode,
} from "../api/types";
import {
  dueOneTimeTimes,
  getScreenAutoRefreshConfig,
  isWithinActiveWindow,
  markOneTimeFired,
} from "../lib/autoRefresh";
import { useWorkspace } from "../context/WorkspaceContext";

const PRIMARY_ORDER_COLUMNS = ['orderTime', 'orderId', 'broker', 'clientName', 'security', 'market', 'side', 'quantity', 'price', 'status','orderExpiryTerm'];

const ORDER_EXPORT_COLUMNS = [
  "orderId",
  "marketId",
  "securityId",
  "orderType",
  "hubName",
  "b2bBroker",
  "localBrokerCode",
  "account",
  "clientName",
  "internationalBrokerName",
  "adviserName",
  "market",
  "stock",
  "quantity",
  "price",
  "executedQuantity",
  "executionCount",
  "orderStatus",
  "fixStatus",
  "orderExpiryTerm",
  "expiryDate",
  "executionTerm",
  "orderTime",
  "bloombergCode",
  "reutersId",
  "sedol",
  "isin",
  "exchangeSymbol",
  "rejectReason",
] as const satisfies readonly (keyof OrderRow)[];


function ordersToCsv(rows: readonly OrderRow[], columns: readonly (keyof OrderRow)[] = ORDER_EXPORT_COLUMNS): string {
  return [
    columns.join(","),
    ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(",")),
  ].join("\n");
}

interface OrdersFilters {
  source: "today" | "historical";
  search: string;
  fromUtc: string;
  toUtc: string;
  hubId: string;
  b2bBrokerId: string;
  status: string;
  statusMode: OrderSelectFilterMode;
  marketId: string;
  marketMode: OrderSelectFilterMode;
  orderSideId: string;
  orderSideMode: OrderSelectFilterMode;
  account: string;
  accountMode: OrderTextFilterMode;
  clientName: string;
  clientNameMode: OrderTextFilterMode;
  internationalBrokerSearch: string;
  internationalBrokerSearchMode: OrderTextFilterMode;
  securityId: string;
  securitySearch: string;
  securitySearchMode: OrderTextFilterMode;
  orderId: string;
  orderIdMode: OrderTextFilterMode;
  orderDate: string;
  orderDateMode: OrderDateFilterMode;
  quantity: string;
  quantityMode: OrderNumberFilterMode;
  executedQuantity: string;
  executedQuantityMode: OrderNumberFilterMode;
  price: string;
  priceMode: OrderNumberFilterMode;
  b2bBrokerSearch: string;
  b2bBrokerSearchMode: OrderTextFilterMode;
  localBrokerSearch: string;
  localBrokerSearchMode: OrderTextFilterMode;
  fixStatusSearch: string;
  fixStatusSearchMode: OrderTextFilterMode;
  rejectionReasonSearch: string;
  rejectionReasonSearchMode: OrderTextFilterMode;
  executionState: "" | "unexecuted" | "partial" | "completed";
}

function recentUtcRange(): { fromUtc: string; toUtc: string } {
  const now = new Date();
  const toUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  );
  const fromUtc = new Date(toUtc.getTime() - 7 * 24 * 60 * 60 * 1000);
  return { fromUtc: fromUtc.toISOString(), toUtc: toUtc.toISOString() };
}

function historicalUtcRange(): { fromUtc: string; toUtc: string } {
  const now = new Date();
  const toUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const fromUtc = new Date(toUtc.getTime() - 24 * 60 * 60 * 1000);
  return { fromUtc: fromUtc.toISOString(), toUtc: toUtc.toISOString() };
}

function defaultFilters(): OrdersFilters {
  const { fromUtc, toUtc } = recentUtcRange();
  return {
    source: "today",
    search: "",
    fromUtc,
    toUtc,
    hubId: "",
    b2bBrokerId: "",
    status: "",
    statusMode: "in",
    marketId: "",
    marketMode: "in",
    orderSideId: "",
    orderSideMode: "in",
    account: "",
    accountMode: "contains",
    clientName: "",
    clientNameMode: "contains",
    internationalBrokerSearch: "",
    internationalBrokerSearchMode: "contains",
    securityId: "",
    securitySearch: "",
    securitySearchMode: "contains",
    orderId: "",
    orderIdMode: "contains",
    orderDate: "",
    orderDateMode: "on",
    quantity: "",
    quantityMode: "equals",
    executedQuantity: "",
    executedQuantityMode: "equals",
    price: "",
    priceMode: "equals",
    b2bBrokerSearch: "",
    b2bBrokerSearchMode: "contains",
    localBrokerSearch: "",
    localBrokerSearchMode: "contains",
    fixStatusSearch: "",
    fixStatusSearchMode: "contains",
    rejectionReasonSearch: "",
    rejectionReasonSearchMode: "contains",
    executionState: "",
  };
}

const TABLE_FILTER_KEYS = [
  "orderId", "orderIdMode", "orderDate", "orderDateMode", "securitySearch", "securitySearchMode",
  "marketId", "marketMode", "orderSideId", "orderSideMode", "quantity", "quantityMode",
  "executedQuantity", "executedQuantityMode", "price", "priceMode", "account", "accountMode", "clientName", "clientNameMode", "internationalBrokerSearch", "internationalBrokerSearchMode",
  "b2bBrokerSearch", "b2bBrokerSearchMode", "localBrokerSearch", "localBrokerSearchMode", "status",
  "statusMode", "fixStatusSearch", "fixStatusSearchMode", "rejectionReasonSearch",
  "rejectionReasonSearchMode",
] as const satisfies readonly (keyof OrdersFilters)[];

function tableFilters(filters: OrdersFilters): Partial<OrdersFilters> {
  return Object.fromEntries(TABLE_FILTER_KEYS.map((key) => [key, filters[key]])) as Partial<OrdersFilters>;
}

function filtersFromSearchParams(params: URLSearchParams): OrdersFilters {
  const base = defaultFilters();
  const keys = [
    "search",
    "hubId",
    "b2bBrokerId",
    "status",
    "statusMode",
    "marketId",
    "marketMode",
    "orderSideId",
    "orderSideMode",
    "account",
    "accountMode",
    "clientName",
    "clientNameMode",
    "internationalBrokerSearch",
    "internationalBrokerSearchMode",
    "securityId",
    "securitySearch",
    "securitySearchMode",
    "orderId",
    "orderIdMode",
    "orderDate",
    "orderDateMode",
    "quantity",
    "quantityMode",
    "executedQuantity",
    "executedQuantityMode",
    "price",
    "priceMode",
    "b2bBrokerSearch",
    "b2bBrokerSearchMode",
    "localBrokerSearch",
    "localBrokerSearchMode",
    "fixStatusSearch",
    "fixStatusSearchMode",
    "rejectionReasonSearch",
    "rejectionReasonSearchMode",
    "executionState",
  ] as const satisfies readonly Exclude<keyof OrdersFilters, "source">[];
  const next = { ...base };
  next.source = params.get("source") === "historical" ? "historical" : "today";
  if (next.source === "historical") Object.assign(next, historicalUtcRange());
  for (const key of ["fromUtc", "toUtc"] as const) {
    const value = params.get(key);
    if (value && Number.isFinite(Date.parse(value))) next[key] = new Date(value).toISOString();
  }
  const writable = next as unknown as Record<string, string>;
  for (const key of keys) {
    const value = params.get(key);
    if (value !== null) writable[key] = value;
  }
  next.statusMode = next.statusMode === "exclude" ? "exclude" : "in";
  next.marketMode = next.marketMode === "exclude" ? "exclude" : "in";
  next.orderSideMode = next.orderSideMode === "exclude" ? "exclude" : "in";
  for (const key of ["accountMode", "clientNameMode", "internationalBrokerSearchMode", "securitySearchMode", "orderIdMode", "b2bBrokerSearchMode", "localBrokerSearchMode", "fixStatusSearchMode", "rejectionReasonSearchMode"] as const) {
    next[key] = next[key] === "in" || next[key] === "exclude" ? next[key] : "contains";
  }
  for (const key of ["quantityMode", "executedQuantityMode", "priceMode"] as const) {
    next[key] = ["in", "exclude", "gte", "lte"].includes(next[key]) ? next[key] : "equals";
  }
  next.orderDateMode = next.orderDateMode === "before" || next.orderDateMode === "after" ? next.orderDateMode : "on";
  next.executionState = ["unexecuted", "partial", "completed"].includes(next.executionState) ? next.executionState : "";
  return next;
}

function toQueryParams(filters: OrdersFilters): OrdersQueryParams {
  return {
    source: filters.source,
    search: filters.search || undefined,
    fromUtc: filters.fromUtc || undefined,
    toUtc: filters.toUtc || undefined,
    hubId: filters.hubId || undefined,
    b2bBrokerId: filters.b2bBrokerId || undefined,
    status: filters.status || undefined,
    statusMode: filters.statusMode,
    marketId: filters.marketId || undefined,
    marketMode: filters.marketMode,
    orderSideId: filters.orderSideId || undefined,
    orderSideMode: filters.orderSideMode,
    account: filters.account || undefined,
    accountMode: filters.accountMode,
    clientName: filters.clientName || undefined,
    clientNameMode: filters.clientNameMode,
    internationalBrokerSearch: filters.internationalBrokerSearch || undefined,
    internationalBrokerSearchMode: filters.internationalBrokerSearchMode,
    securityId: filters.securityId || undefined,
    securitySearch: filters.securitySearch || undefined,
    securitySearchMode: filters.securitySearchMode,
    orderId: filters.orderId || undefined,
    orderIdMode: filters.orderIdMode,
    orderDate: filters.orderDate || undefined,
    orderDateMode: filters.orderDateMode,
    quantity: filters.quantity || undefined,
    quantityMode: filters.quantityMode,
    executedQuantity: filters.executedQuantity || undefined,
    executedQuantityMode: filters.executedQuantityMode,
    price: filters.price || undefined,
    priceMode: filters.priceMode,
    b2bBrokerSearch: filters.b2bBrokerSearch || undefined,
    b2bBrokerSearchMode: filters.b2bBrokerSearchMode,
    localBrokerSearch: filters.localBrokerSearch || undefined,
    localBrokerSearchMode: filters.localBrokerSearchMode,
    fixStatusSearch: filters.fixStatusSearch || undefined,
    fixStatusSearchMode: filters.fixStatusSearchMode,
    rejectionReasonSearch: filters.rejectionReasonSearch || undefined,
    rejectionReasonSearchMode: filters.rejectionReasonSearchMode,
    executionState: filters.executionState || undefined,
    pageSize: 100,
  };
}

function paginationItems(current: number, total: number): (number | string)[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const visible = [...new Set([1, total, current - 1, current, current + 1])]
    .filter((item) => item >= 1 && item <= total)
    .sort((a, b) => a - b);
  const items: (number | string)[] = [];
  visible.forEach((item, index) => {
    const previous = visible[index - 1];
    if (previous && item - previous > 1) items.push(`ellipsis-${previous}`);
    items.push(item);
  });
  return items;
}

function toUtcInputValue(iso: string): string {
  return iso ? iso.slice(0, 16) : "";
}

function fromUtcInputValue(value: string): string {
  return value ? new Date(`${value}:00.000Z`).toISOString() : "";
}

function percentage(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, (part / whole) * 100));
}

const TEXT_FILTER_OPTIONS = [
  { value: "contains", label: "Contains" },
  { value: "in", label: "In list" },
  { value: "exclude", label: "Exclude" },
] as const;

const NUMBER_FILTER_OPTIONS = [
  { value: "equals", label: "Equals" },
  { value: "in", label: "In list" },
  { value: "exclude", label: "Exclude" },
  { value: "gte", label: "At least" },
  { value: "lte", label: "At most" },
] as const;

const SELECT_FILTER_OPTIONS = [
  { value: "in", label: "Include" },
  { value: "exclude", label: "Exclude" },
] as const;

const DATE_FILTER_OPTIONS = [
  { value: "on", label: "On" },
  { value: "before", label: "Before" },
  { value: "after", label: "After" },
] as const;

function OrderColumnFilter({
  label,
  mode,
  options,
  onModeChange,
  children,
}: {
  label: string;
  mode: string;
  options: readonly { value: string; label: string }[];
  onModeChange: (value: string) => void;
  children: ReactNode;
}) {
  return <div className="order-column-filter-group"><PortalSelect className="order-column-filter-operator" aria-label={`${label} filter operator`} value={mode} onChange={(event) => onModeChange(event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</PortalSelect>{children}</div>;
}

function OrderExecutionPanel({ order, source }: { order: OrderRow; source: OrdersFilters["source"] }) {
  const orderId = String(order.orderId);
  const { user } = useAuth();
  const { investigationItems, pinItem } = useWorkspace();
  const pinned = investigationItems.some((item) => item.kind === "order" && item.path.includes(`/orders/${encodeURIComponent(orderId)}/journey`));
  const executionsQuery = useQuery({
    queryKey: queryKeys.orderExecutions(orderId, source, user?.id),
    queryFn: ({ signal }) => fetchOrderExecutions(orderId, source, signal),
    staleTime: STALE_TIME.reporting,
  });
  const executions = executionsQuery.data?.data ?? [];
  const executedQuantity = executions.reduce((sum, fill) => sum + fill.lastShares, 0);
  const weightedAverage = executedQuantity
    ? executions.reduce((sum, fill) => sum + fill.price * fill.lastShares, 0) /
      executedQuantity
    : null;
  const remaining = Math.max(0, order.quantity - executedQuantity);
  const fillProgress = percentage(executedQuantity, order.quantity);
  const taskPath = `/tasks?create=1&title=${encodeURIComponent(`Review order #${orderId}`)}&details=${encodeURIComponent(`${order.bloombergCode ?? order.stock} · ${order.b2bBroker} · ${order.orderStatus}`)}`;
  const executionColumns:ColumnDef<OrderExecutionRow>[]=[
    {key:'fill',label:'Fill',render:fill=><span className="order-fill-badge">{fill.fillNumber}</span>,sortAccessor:fill=>fill.fillNumber},
    {key:'operation',label:'Operation no.',render:fill=>fill.operationNumber,sortAccessor:fill=>fill.operationNumber,monospace:true},
    {key:'time',label:'Operation time',render:fill=>formatCairoDateTime(fill.operationTime),sortAccessor:fill=>fill.operationTime,monospace:true},
    {key:'shares',label:'Last shares',render:fill=>formatNumber(fill.lastShares),sortAccessor:fill=>fill.lastShares,align:'right',monospace:true},
    {key:'price',label:'Fill price',render:fill=>formatDecimal(fill.price),sortAccessor:fill=>fill.price,align:'right',monospace:true},
    {key:'cumulative',label:'Cumulative',render:fill=>formatNumber(fill.cumulativeQuantity),sortAccessor:fill=>fill.cumulativeQuantity,align:'right',monospace:true}
  ];

  return (
    <section className="order-execution-panel" aria-label={`Executions for order ${orderId}`}>
      <header className="order-execution-panel__header">
        <div className="order-execution-panel__title">
          <span>Execution detail</span>
          <h3>
            Order <span className="mono">#{orderId}</span>
          </h3>
          <p>
            {order.bloombergCode ?? "Bloomberg unavailable"} · {order.market} · {order.orderType}
          </p>
        </div>
        <div className="order-execution-panel__statuses">
          <Badge tone={toneForStatus(order.orderStatus)}>{order.orderStatus}</Badge>
          <span className="order-fix-status">FIX {order.fixStatus}</span>
          {canCancel(user,order.marketId) && source === "today" && order.executedQuantity < order.quantity && <Link className="btn btn--secondary order-force-cancel" to={`/force-cancel?orderId=${encodeURIComponent(orderId)}`} title="Review eligibility and cancellation destination for this order">Force cancel ↗</Link>}
          <button type="button" className="btn btn--secondary" onClick={() => void navigator.clipboard.writeText(orderId)}>Copy ID</button>
          <Link className="btn btn--secondary" to={taskPath}>Create task</Link>
          <Link className="btn btn--secondary" to={orderJourneyPath(orderId,source,order.orderTime)}>Full journey ↗</Link>
          <button type="button" className="btn btn--secondary" disabled={pinned} onClick={() => void pinItem({ kind: "order", title: `Order #${orderId}`, subtitle: `${order.bloombergCode ?? order.stock} · ${order.b2bBroker} · ${order.orderStatus}`, path: orderJourneyPath(orderId,source,order.orderTime), metadata: { orderId, broker: order.b2bBroker, market: order.market } })}>
            {pinned ? "✓ Pinned" : "+ Pin to case"}
          </button>
        </div>
      </header>

      <div className="order-execution-metrics">
        <div>
          <span>Qty</span>
          <strong>{formatNumber(order.quantity)}</strong>
        </div>
        <div className="order-execution-metrics__accent">
          <span>Executed</span>
          <strong>{formatNumber(executedQuantity)}</strong>
        </div>
        <div>
          <span>Remaining</span>
          <strong>{formatNumber(remaining)}</strong>
        </div>
        <div>
          <span>Fill progress</span>
          <strong>{fillProgress.toFixed(1)}%</strong>
        </div>
        <div>
          <span>Avg. fill price</span>
          <strong>{weightedAverage === null ? "—" : formatDecimal(weightedAverage)}</strong>
        </div>
      </div>

      <div className="order-execution-context">
        <span><b>Stock</b> {order.stock || "Unavailable"}</span><span><b>Hub</b> {order.hubName || "Unavailable"}</span>
        <span><b>Adviser</b> {order.adviserName || "Unavailable"}</span><span><b>Expiry term</b> {order.orderExpiryTerm || "Unavailable"}</span>
        <span><b>Expiry date</b> {order.expiryDate ? formatCairoDateTime(order.expiryDate) : "Not specified"}</span><span><b>Execution term</b> {order.executionTerm || "Unavailable"}</span>
        <span><b>Reuters ID</b> {order.reutersId || "Unavailable"}</span>
      </div>
      <div className="order-execution-panel__body">
        <div className="order-execution-overview">
        <aside className="order-security-card">
          <div className="order-security-card__heading">
            <span>Order context</span>
            <strong>{order.bloombergCode ?? "Bloomberg unavailable"}</strong>
          </div>
          <dl>
            <div><dt>Security ID</dt><dd className="mono">{order.securityId}</dd></div>
            <div><dt>Market ID</dt><dd className="mono">{order.marketId}</dd></div>
            <div><dt>SEDOL</dt><dd className="mono">{order.sedol ?? "—"}</dd></div>
            <div><dt>ISIN</dt><dd className="mono">{order.isin ?? "—"}</dd></div>
            <div><dt>Exchange symbol</dt><dd className="mono">{order.exchangeSymbol ?? "—"}</dd></div>
            <div><dt>Bloomberg</dt><dd className="mono">{order.bloombergCode ?? "—"}</dd></div>
            <div><dt>End client</dt><dd><OrderIdentity id={order.clientId} name={order.clientName} kind="Client"/></dd></div>
            <div><dt>International broker</dt><dd><OrderIdentity id={order.internationalBrokerId} name={order.internationalBrokerName} kind="IB"/></dd></div>
            <div><dt>Request account</dt><dd className="mono">{order.account}</dd></div>
            <div><dt>B2B broker</dt><dd className="mono">{order.b2bBroker}</dd></div>
            <div><dt>Local broker</dt><dd className="mono">{order.localBrokerCode ?? "—"}</dd></div>
          </dl>
          {order.rejectReason && (
            <div className="order-security-card__reject">
              <span>Reject reason</span>
              <p>{order.rejectReason}</p>
            </div>
          )}
        </aside>

        <div className="order-executions">
          <div className="order-executions__heading">
            <div>
              <span>Fill history</span>
              <h4>Executions</h4>
            </div>
            <span className="order-executions__count">
              {executions.length} {executions.length === 1 ? "fill" : "fills"}
            </span>
          </div>

          {executionsQuery.isPending && <LoadingSkeleton rows={3} />}
          {executionsQuery.isError && (
            <ErrorBanner
              message={
                executionsQuery.error instanceof ApiError
                  ? executionsQuery.error.message
                  : "Failed to load executions."
              }
              onRetry={() => void executionsQuery.refetch()}
            />
          )}
          {!executionsQuery.isPending && !executionsQuery.isError && executions.length === 0 && (
            <div className="order-executions__empty">
              <span>○</span>
              <div>
                <strong>No executions yet</strong>
                <p>This order has no fill records in dma.Executions.</p>
              </div>
            </div>
          )}
          {executions.length > 0 && (
            <DataTable embedded caption={`Order ${orderId} executions`} columns={executionColumns} rows={executions} getRowId={fill=>String(fill.executionId)}/>
          )}
        </div>
        </div>
        <OrderApiFixMessages orderId={orderId} source={source} orderTime={order.orderTime} orderedQuantity={order.quantity} executedQuantity={executedQuantity}/>
      </div>
    </section>
  );
}

function OrderDetailsDrawer({order,source,onClose}:{order:OrderRow|undefined;source:OrdersFilters["source"];onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(order&&!dialog.current?.open)dialog.current?.showModal();else if(!order&&dialog.current?.open)dialog.current?.close();},[order]);
 return <dialog ref={dialog} className="portal-order-drawer portal-order-workspace" aria-label={order?`Full-screen details for order ${order.orderId}`:'Order details'} onCancel={onClose} onClose={onClose}><div className="portal-order-drawer__toolbar"><div><span>DMA ORDER WORKSPACE</span><strong>{order?`Order #${order.orderId}`:'Order details'}</strong><small>Complete order details, executions and FIX message journey</small></div><div><kbd>Esc</kbd><button type="button" className="btn btn--secondary" onClick={onClose} aria-label="Close full-screen order details">Close details</button></div></div>{order&&<OrderExecutionPanel order={order} source={source}/>}</dialog>;
}

const OrderClock = createContext(0);
function OrderAge({ timestamp }: { timestamp: string }) {
  return <span>{formatElapsedTime(timestamp, useContext(OrderClock))}</span>;
}
function lookupValue(column: ColumnDef<OrderRow>, row: OrderRow) {
  const value = column.key === 'orderId' ? row.orderId : column.key === 'orderTime'
    ? row.orderTime.slice(0,19) : column.sortAccessor?.(row);
  return String(value ?? '').trim() || '—';
}

export function OrdersPage() {
  const queryClient = useQueryClient();
  const { user: columnUser } = useAuth();
  const orderViewerKey = JSON.stringify([columnUser?.id,columnUser?.role,columnUser?.access,columnUser?.desks,columnUser?.canRevealNin]);
  const [searchParams,setSearchParams] = useSearchParams();
  const filterStorageKey=`efg-et:orders:${columnUser?.id??'anonymous'}:filters`;
  const initialFilters = useMemo(() => {const fromUrl=filtersFromSearchParams(searchParams);if(searchParams.toString())return fromUrl;try{const saved=JSON.parse(sessionStorage.getItem(filterStorageKey)??'null') as OrdersFilters|null;return saved&&typeof saved==='object'?{...fromUrl,...saved}:fromUrl;}catch{return fromUrl;}}, [searchParams,filterStorageKey]);
  const [draft, setDraft] = useState<OrdersFilters>(initialFilters);
  const [applied, setApplied] = useState<OrdersFilters>(initialFilters);
  const [page, setPage] = useState(1);
  useEffect(() => {
    setDraft(initialFilters);
    setApplied(initialFilters);
    setPage(1);
    setExpandedRowId(null);
  }, [initialFilters]);
  useEffect(()=>{try{sessionStorage.setItem(filterStorageKey,JSON.stringify(applied));}catch{/* Keep filters for this mounted screen. */}},[applied,filterStorageKey]);
  useEffect(()=>{
    const next=filtersToSearchParams(applied,defaultFilters(),applied.source==='historical'?['source','fromUtc','toUtc']:[]);
    if(next.toString()!==searchParams.toString())setSearchParams(next,{replace:true});
  },[applied,searchParams,setSearchParams]);
  const [archiveDateMode, setArchiveDateMode] = useState<"exact" | "range">(initialFilters.toUtc === new Date(Date.parse(initialFilters.fromUtc.slice(0,10) + "T00:00:00.000Z") + 86400000).toISOString() && initialFilters.fromUtc.endsWith("T00:00:00.000Z") ? "exact" : "range");
  const [dateError, setDateError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(()=>{
    if(!filtersOpen)return;
    const outside=(event:MouseEvent)=>{
      if(event.target instanceof Element&&!event.target.closest('#orders-search-panel,[aria-controls="orders-search-panel"],.portal-option-picker,dialog'))setFiltersOpen(false);
    };
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented)setFiltersOpen(false);};
    document.addEventListener('click',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('click',outside);document.removeEventListener('keydown',escape);};
  },[filtersOpen]);
  const [pageColumnFilters, setPageColumnFilters] = useState<Record<string, string[]>>({});
  const [textFilters, setTextFilters] = useState<Record<string, ColumnTextFilter>>({});
  const [lookupsOpened, setLookupsOpened] = useState('');
  const selectedRows = useRef(new Map<string, OrderRow>());
  const exportController = useRef<AbortController | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(()=>new Set());
  useEffect(() => {
    setSelectedOrderIds(new Set());
    selectedRows.current.clear();
    return () => exportController.current?.abort();
  }, [orderViewerKey]);
  useInstantFilters(draft,value=>{
    if(JSON.stringify(value)===JSON.stringify(applied))return;
    if(!validOrderPeriod(value.fromUtc,value.toUtc,value.source)){setDateError('Choose a valid date period.');return;}
    setDateError('');setApplied(value);setPage(1);setExpandedRowId(null);setSelectedOrderIds(new Set());
  });
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [refreshConfig, setRefreshConfig] = useState(() => getScreenAutoRefreshConfig("orders"));
  const refreshInFlightRef = useRef(false);
  const listFetchingRef = useRef(false);
  const lastAutoRefreshAtRef = useRef(Date.now());

  const scopeParams = useMemo(
    () => ({ source: applied.source, fromUtc: applied.fromUtc, toUtc: applied.toUtc }),
    [applied.source, applied.fromUtc, applied.toUtc],
  );
  const scopeQuery = useQuery({
    queryKey: queryKeys.ordersScope(scopeParams, columnUser?.id),
    queryFn: ({ signal }) => fetchOrdersScope(scopeParams, signal),
    staleTime: STALE_TIME.reference,
  });
  const scope = scopeQuery.data?.data[0];
  const brokerOptions = useMemo(
    () =>
      (scope?.hubs ?? [])
        .filter((hub) => !draft.hubId || String(hub.hubId) === draft.hubId)
        .flatMap((hub) =>
          hub.b2bBrokers.map((broker) => ({
            ...broker,
            hubName: hub.hubName,
          })),
        ),
    [scope, draft.hubId],
  );

  const [sorting, setSorting] = useState<{ key: string; direction: "asc" | "desc" }>({ key: "orderId", direction: "desc" });
  // Resolve a single selected code against the signed-in user's market scope.
  // Preserve an existing advanced market constraint and intersect it locally.
  const marketChoices=pageColumnFilters.market??[];
  const marketMatches=marketChoices.length===1&&!applied.marketId
    ? scope?.markets.filter(m=>m.code.trim().toUpperCase()===marketChoices[0].trim().toUpperCase()) : undefined;
  const marketId=marketMatches?.length===1?String(marketMatches[0].marketId):undefined;
  const [quick,setQuick]=useState({text:'',column:''});
  const hasGrid = !!quick.text.trim() || Object.keys(pageColumnFilters).some(key=>key!=="market"||!marketId) || Object.values(textFilters).some(filter => filter.query.trim());
  const grid=hasGrid?JSON.stringify({quick,selected:pageColumnFilters,text:textFilters}):undefined;
  const exportParams = useMemo(() => ({ ...toQueryParams(applied),grid,
    ...(marketId?{marketId,marketMode:'in' as const}:{}),
    sortKey: sorting.key, sortDirection: sorting.direction }), [applied, sorting,marketId,grid]);
  const appliedParams = useMemo(
    () => ({ ...exportParams, page, pageSize: 100 }),
    [exportParams, page],
  );
  const today = brokerReportingDay();
  // Recompute when the reporting day changes, rather than on every age tick.
  const todayParams = useMemo(() => ({
    source: 'today' as const, ...cairoReportingDayRange(new Date(`${today}T12:00:00Z`)),
    sortKey: 'orderId', sortDirection: 'desc' as const,
  }), [today]);
  const todayCount = useQuery({
    queryKey: ['orders-today-count', columnUser?.id, orderViewerKey, today],
    queryFn: async ({signal}) => (await fetchOrders({...todayParams,page:1,pageSize:1},signal)).totalCount ?? 0,
    staleTime: STALE_TIME.reporting,
  });
  const listQuery = useQuery({
    queryKey: queryKeys.orders(appliedParams, columnUser?.id),
    queryFn: ({ signal }) => fetchOrders(appliedParams, signal),
    placeholderData: previous=>grid||marketChoices.length?undefined:previous,
    staleTime: STALE_TIME.reporting,
  });
  const pageFiltersActive=hasGrid&&!!listQuery.data&&listQuery.data.appliedScope.dataSource!=='sqlserver';
  const facetParams={...exportParams,grid:undefined,facet:lookupsOpened,page:1,pageSize:1};
  const lookupQuery=useQuery({
    queryKey:['orders-full-result',columnUser?.id,orderViewerKey,facetParams],
    enabled:!!lookupsOpened&&listQuery.data?.appliedScope.dataSource==='sqlserver',
    queryFn:({signal})=>fetchOrders(facetParams,signal),
    staleTime:STALE_TIME.reporting,
  });
  const allOrdersQuery = useQuery({
    queryKey: ['orders-full-result', columnUser?.id, orderViewerKey, {...exportParams,grid:undefined}],
    queryFn: ({signal}) => fetchAllOrderRows({...exportParams,grid:undefined}, signal),
    enabled: (!!lookupsOpened&&!!listQuery.data&&listQuery.data.appliedScope.dataSource!=='sqlserver') || pageFiltersActive,
    staleTime: STALE_TIME.reporting,
  });
  listFetchingRef.current = listQuery.isFetching;

  const refreshFromDatabase = useCallback(async () => {
    if (refreshInFlightRef.current || listFetchingRef.current) return;
    refreshInFlightRef.current = true;
    setIsManualRefreshing(true);
    setRefreshError(null);
    try {
      const refresh = Date.now();
      await Promise.all([
        queryClient.fetchQuery({
          queryKey: queryKeys.orders(appliedParams, columnUser?.id),
          queryFn: ({ signal }) => fetchOrders({ ...appliedParams, refresh }, signal),
          staleTime: 0,
        }),
        queryClient.fetchQuery({
          queryKey: queryKeys.ordersScope(scopeParams, columnUser?.id),
          queryFn: ({ signal }) => fetchOrdersScope({ ...scopeParams, refresh }, signal),
          staleTime: 0,
        }),
      ]);
      if (lookupsOpened) void queryClient.invalidateQueries({queryKey:['orders-full-result',columnUser?.id]});
      void queryClient.invalidateQueries({queryKey:['orders-today-count',columnUser?.id]});
      void queryClient.invalidateQueries({
        queryKey: ["screen", "orders", "executions"],
        refetchType: "active",
      });
    } catch (error) {
      if (isCancelledError(error) || (error instanceof Error && error.name === "AbortError")) return;
      setRefreshError(
        error instanceof ApiError
          ? error.message
          : "The latest Orders data could not be read from SQL Server.",
      );
    } finally {
      refreshInFlightRef.current = false;
      setIsManualRefreshing(false);
    }
  }, [appliedParams, columnUser?.id, lookupsOpened, queryClient, scopeParams]);

  useEffect(() => {
    const checkSchedule = () => {
      const config = getScreenAutoRefreshConfig("orders");
      setRefreshConfig((current) =>
        JSON.stringify(current) === JSON.stringify(config) ? current : config,
      );

      const due = dueOneTimeTimes("orders", config);
      let shouldRefresh = false;
      if (due.length > 0) {
        due.forEach((time) => markOneTimeFired("orders", time));
        shouldRefresh = true;
      }
      if (config.enabled && isWithinActiveWindow(config)) {
        const dueMs = Math.max(1, config.intervalMinutes) * 60_000;
        if (Date.now() - lastAutoRefreshAtRef.current >= dueMs) {
          lastAutoRefreshAtRef.current = Date.now();
          shouldRefresh = true;
        }
      }
      if (shouldRefresh) void refreshFromDatabase();
    };

    const interval = window.setInterval(checkSchedule, 30_000);
    return () => window.clearInterval(interval);
  }, [refreshFromDatabase]);

  const rows = useMemo(() => listQuery.data?.data ?? [], [listQuery.data]);
  const lastPage = listQuery.data;
  const summaryAvailable = !!lastPage?.summary;
  const summary = lastPage?.summary ?? {matchingOrders:0,orderedQuantity:0,executedQuantity:0,executionCount:0,completedOrders:0};
  const filteredFillRate = percentage(summary.executedQuantity, summary.orderedQuantity);

  const activeScope = useMemo(() => {
    const labels: {key:keyof OrdersFilters;label:string}[] = [];
    if (applied.marketId) {
      labels.push({key:'marketId',label:scope?.markets.find((market) => String(market.marketId) === applied.marketId)?.code ?? `Market ${applied.marketId}`});
    }
    if (applied.status) labels.push({key:'status',label:applied.status});
    if (applied.hubId) {
      labels.push({key:'hubId',label:scope?.hubs.find((hub) => String(hub.hubId) === applied.hubId)?.hubName ?? `Hub ${applied.hubId}`});
    }
    if (applied.b2bBrokerId) {
      const broker = (scope?.hubs ?? []).flatMap((hub) => hub.b2bBrokers).find((item) => String(item.b2bBrokerId) === applied.b2bBrokerId);
      labels.push({key:'b2bBrokerId',label:broker?.code ?? `Broker ${applied.b2bBrokerId}`});
    }
    if (applied.b2bBrokerSearch) labels.push({key:'b2bBrokerSearch',label:`B2B broker: ${applied.b2bBrokerSearch}`});
    if (applied.orderSideId) {
      labels.push({key:'orderSideId',label:scope?.sides.find((side) => String(side.orderSideId) === applied.orderSideId)?.name ?? `Side ${applied.orderSideId}`});
    }
    if (applied.securityId) labels.push({key:'securityId',label:`Security ID: ${applied.securityId}`});
    if (applied.securitySearch) labels.push({key:'securitySearch',label:`Security: ${applied.securitySearch}`});
    if (applied.account) labels.push({key:'account',label:`Account: ${applied.account}`});
    if (applied.clientName) labels.push({key:'clientName',label:`End client: ${applied.clientName}`});
    if (applied.internationalBrokerSearch) labels.push({key:'internationalBrokerSearch',label:`International broker: ${applied.internationalBrokerSearch}`});
    if (applied.localBrokerSearch) labels.push({key:'localBrokerSearch',label:`Local broker: ${applied.localBrokerSearch}`});
    if (applied.executionState) labels.push({key:'executionState',label:`Execution: ${applied.executionState}`});
    if (applied.fixStatusSearch) labels.push({key:'fixStatusSearch',label:`FIX status: ${applied.fixStatusSearch}`});
    if (applied.rejectionReasonSearch) labels.push({key:'rejectionReasonSearch',label:`Reject reason: ${applied.rejectionReasonSearch}`});
    return labels;
  }, [applied, scope]);

  function clearActiveFilter(key:keyof OrdersFilters) {
    const value=defaultFilters()[key];
    const next={...applied,[key]:value};
    setDraft(current=>({...current,[key]:value}));
    setApplied(next);
    setPage(1);setExpandedRowId(null);setSelectedOrderIds(new Set());
  }

  const columns = useMemo<ColumnDef<OrderRow>[]>(
    () => [
      {key:"clientName",label:"End client",filter:<OrderColumnFilter label="End client" mode={draft.clientNameMode} options={TEXT_FILTER_OPTIONS} onModeChange={mode=>setDraft(current=>({...current,clientNameMode:mode as OrderTextFilterMode}))}><input className="order-column-filter" aria-label="Filter by end client" value={draft.clientName} onChange={event=>setDraft(current=>({...current,clientName:event.target.value}))} placeholder="Client name"/></OrderColumnFilter>,render:row=><OrderIdentity id={row.clientId} name={row.clientName} kind="Client"/>,sortAccessor:row=>row.clientName},
      {key:"internationalBrokerName",label:"International broker",filter:<OrderColumnFilter label="International broker" mode={draft.internationalBrokerSearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={mode=>setDraft(current=>({...current,internationalBrokerSearchMode:mode as OrderTextFilterMode}))}><input className="order-column-filter" aria-label="Filter by international broker" value={draft.internationalBrokerSearch} onChange={event=>setDraft(current=>({...current,internationalBrokerSearch:event.target.value}))} placeholder="IB name"/></OrderColumnFilter>,render:row=><OrderIdentity id={row.internationalBrokerId} name={row.internationalBrokerName} kind="IB"/>,sortAccessor:row=>row.internationalBrokerName??''},
      {key:"adviserName",label:"Adviser",render:row=>row.adviserName||"—",sortAccessor:row=>row.adviserName??""},
      {
        key: "orderId",
        label: "Order",
        filter: (
          <OrderColumnFilter label="Order ID" mode={draft.orderIdMode} options={TEXT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, orderIdMode: mode as OrderTextFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by order ID"
            value={draft.orderId}
            onChange={(event) => setDraft((current) => ({ ...current, orderId: event.target.value }))}
            placeholder={draft.orderIdMode === "in" ? "IDs: 1, 2, 3" : draft.orderIdMode === "exclude" ? "Exclude ID" : "Contains ID"}
          /></OrderColumnFilter>
        ),
        render: (row) => (
          <div className="order-cell">
            <span className={`order-cell__chevron${expandedRowId === String(row.orderId) ? " is-open" : ""}`} aria-hidden="true">›</span>
            <div>
              <button type="button" className="orders-id-button mono" onClick={()=>setExpandedRowId(String(row.orderId))}>#{row.orderId}</button>
              <span>{row.executionCount} {row.executionCount === 1 ? "fill" : "fills"}</span>
            </div>
          </div>
        ),
        sortAccessor: (row) => Number(row.orderId),
      },
      {
        key: "orderTime",
        label: "Order time",
        filter: (
          <OrderColumnFilter label="Order date" mode={draft.orderDateMode} options={DATE_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, orderDateMode: mode as OrderDateFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by order date"
            type="date"
            value={draft.orderDate}
            onChange={(event) => setDraft((current) => ({ ...current, orderDate: event.target.value }))}
          /></OrderColumnFilter>
        ),
        render: (row) => (
          <div className="order-time-cell">
            <time dateTime={row.orderTime} title={formatCairoDateTime(row.orderTime)}>
              {draft.source === 'historical' ? `${formatCairoDate(row.orderTime)} ` : ''}{formatCairoTime(row.orderTime)}
            </time>
            <OrderAge timestamp={row.orderTime}/>
          </div>
        ),
        sortAccessor: (row) => row.orderTime,
      },
      {
        key: "security",
        label: "Bloomberg",
        filter: (
          <OrderColumnFilter label="Bloomberg" mode={draft.securitySearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, securitySearchMode: mode as OrderTextFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by Bloomberg code"
            value={draft.securitySearch}
            onChange={(event) => setDraft((current) => ({ ...current, securitySearch: event.target.value }))}
            placeholder={draft.securitySearchMode === "in" ? "Codes: A, B" : "Bloomberg code"}
          /></OrderColumnFilter>
        ),
        render: (row) => (
          <div className="order-security-cell">
            <strong>{row.bloombergCode ?? "—"}</strong>
            <span className="mono">SEC {row.securityId}</span>
          </div>
        ),
        sortAccessor: (row) => row.bloombergCode ?? "",
      },
      {
        key: "market",
        label: "Market",
        filter: (
          <OrderColumnFilter label="Market" mode={draft.marketMode} options={SELECT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, marketMode: mode as OrderSelectFilterMode }))}><select
            className="order-column-filter"
            aria-label="Filter by market"
            value={draft.marketId}
            onChange={(event) => setDraft((current) => ({ ...current, marketId: event.target.value }))}
          >
            <option value="">All</option>
            {scope?.markets.map((market) => <option key={market.marketId} value={market.marketId}>{market.code}</option>)}
          </select></OrderColumnFilter>
        ),
        render: (row) => <span className="order-market-chip">{row.market}</span>,
        sortAccessor: (row) => row.market,
      },
      {
        key: "side",
        label: "Side",
        filter: (
          <OrderColumnFilter label="Order side" mode={draft.orderSideMode} options={SELECT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, orderSideMode: mode as OrderSelectFilterMode }))}><select
            className="order-column-filter"
            aria-label="Filter by order side"
            value={draft.orderSideId}
            onChange={(event) => setDraft((current) => ({ ...current, orderSideId: event.target.value }))}
          >
            <option value="">All</option>
            {scope?.sides.map((side) => <option key={side.orderSideId} value={side.orderSideId}>{side.name}</option>)}
          </select></OrderColumnFilter>
        ),
        render: (row) => <span className={`order-side order-side--${row.orderType.toLowerCase()}`}>{row.orderType}</span>,
        sortAccessor: (row) => row.orderType,
      },
      {
        key: "quantity",
        label: "Qty",
        filter: (
          <OrderColumnFilter label="Ordered quantity" mode={draft.quantityMode} options={NUMBER_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, quantityMode: mode as OrderNumberFilterMode }))}><input
            className="order-column-filter order-column-filter--numeric"
            aria-label="Filter by ordered quantity"
            value={draft.quantity}
            onChange={(event) => setDraft((current) => ({ ...current, quantity: event.target.value }))}
            placeholder={draft.quantityMode === "in" || draft.quantityMode === "exclude" ? "10, 20" : "Value"}
            inputMode="decimal"
          /></OrderColumnFilter>
        ),
        align: "right",
        monospace: true,
        render: (row) => formatNumber(row.quantity),
        sortAccessor: (row) => row.quantity,
      },
      {
        key: "executedQuantity",
        label: "Executed",
        filter: (
          <OrderColumnFilter label="Executed quantity" mode={draft.executedQuantityMode} options={NUMBER_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, executedQuantityMode: mode as OrderNumberFilterMode }))}><input
            className="order-column-filter order-column-filter--numeric"
            aria-label="Filter by executed quantity"
            value={draft.executedQuantity}
            onChange={(event) => setDraft((current) => ({ ...current, executedQuantity: event.target.value }))}
            placeholder={draft.executedQuantityMode === "in" || draft.executedQuantityMode === "exclude" ? "0, 100" : "Value"}
            inputMode="decimal"
          /></OrderColumnFilter>
        ),
        align: "right",
        render: (row) => {
          const progress = percentage(row.executedQuantity, row.quantity);
          return (
            <div className="order-fill-cell">
              <div><strong className="mono">{formatNumber(row.executedQuantity)}</strong><span>{progress.toFixed(0)}%</span></div>
              <span className="order-fill-cell__track"><i style={{ width: `${progress}%` }} /></span>
            </div>
          );
        },
        sortAccessor: (row) => row.executedQuantity,
      },
      {
        key: "price",
        label: "Price",
        filter: (
          <OrderColumnFilter label="Price" mode={draft.priceMode} options={NUMBER_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, priceMode: mode as OrderNumberFilterMode }))}><input
            className="order-column-filter order-column-filter--numeric"
            aria-label="Filter by price"
            value={draft.price}
            onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))}
            placeholder={draft.priceMode === "in" || draft.priceMode === "exclude" ? "10.5, 11" : "Value"}
            inputMode="decimal"
          /></OrderColumnFilter>
        ),
        align: "right",
        monospace: true,
        render: (row) => formatDecimal(row.price),
        sortAccessor: (row) => row.price,
      },
      {
        key: "account",
        label: "Request account",
        filter: (
          <OrderColumnFilter label="Request account" mode={draft.accountMode} options={TEXT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, accountMode: mode as OrderTextFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by request account"
            value={draft.account}
            onChange={(event) => setDraft((current) => ({ ...current, account: event.target.value }))}
            placeholder={draft.accountMode === "in" ? "Accounts: A, B" : "Account"}
          /></OrderColumnFilter>
        ),
        monospace: true,
        render: (row) => row.account,
        sortAccessor: (row) => row.account,
      },
      {
        key: "broker",
        label: "B2B broker",
        filter: (
          <OrderColumnFilter label="B2B broker" mode={draft.b2bBrokerSearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, b2bBrokerSearchMode: mode as OrderTextFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by B2B broker"
            list="orders-broker-codes"
            placeholder="Broker code"
            value={draft.b2bBrokerSearch}
            onChange={(event) => setDraft((current) => ({ ...current, b2bBrokerSearch: event.target.value }))}
          /></OrderColumnFilter>
        ),
        monospace: true,
        render: (row) => row.b2bBroker,
        sortAccessor: (row) => row.b2bBroker,
      },
      {
        key: "localBroker",
        label: "Local broker",
        filter: (
          <OrderColumnFilter label="Local broker" mode={draft.localBrokerSearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, localBrokerSearchMode: mode as OrderTextFilterMode }))}><input
            className="order-column-filter"
            aria-label="Filter by local broker"
            value={draft.localBrokerSearch}
            onChange={(event) => setDraft((current) => ({ ...current, localBrokerSearch: event.target.value }))}
            placeholder={draft.localBrokerSearchMode === "in" ? "Codes: A, B" : "Local broker"}
          /></OrderColumnFilter>
        ),
        monospace: true,
        render: (row) => row.localBrokerCode ?? "—",
        sortAccessor: (row) => row.localBrokerCode ?? "",
      },
      {
        key: "status",
        label: "Order status",
        filter: (
          <OrderColumnFilter label="Order status" mode={draft.statusMode} options={SELECT_FILTER_OPTIONS} onModeChange={(mode) => setDraft((current) => ({ ...current, statusMode: mode as OrderSelectFilterMode }))}><select
            className="order-column-filter"
            aria-label="Filter by order status"
            value={draft.status}
            onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value }))}
          >
            <option value="">All</option>
            {scope?.statuses.map((status) => <option key={status.orderStatusId} value={status.name}>{status.name}</option>)}
          </select></OrderColumnFilter>
        ),
        render: (row) => (
          <div className="order-status-cell">
            <Badge tone={toneForStatus(row.orderStatus)}>{row.orderStatus}</Badge>
          </div>
        ),
        sortAccessor: (row) => row.orderStatus,
      },
      {key:"orderExpiryTerm",label:"Expire Term",render:row=>row.orderExpiryTerm||"—",sortAccessor:row=>row.orderExpiryTerm},
      {key:"fixStatus",label:"FIX status",filter:<OrderColumnFilter label="FIX status" mode={draft.fixStatusSearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={mode=>setDraft(current=>({...current,fixStatusSearchMode:mode as OrderTextFilterMode}))}><input className="order-column-filter" aria-label="Filter by FIX status" value={draft.fixStatusSearch} onChange={event=>setDraft(current=>({...current,fixStatusSearch:event.target.value}))} placeholder="FIX status"/></OrderColumnFilter>,render:row=><Badge tone={toneForStatus(row.fixStatus)}>{row.fixStatus}</Badge>,sortAccessor:row=>row.fixStatus},
      {key:"rejectReason",label:"Rejection reason",filter:<OrderColumnFilter label="Rejection reason" mode={draft.rejectionReasonSearchMode} options={TEXT_FILTER_OPTIONS} onModeChange={mode=>setDraft(current=>({...current,rejectionReasonSearchMode:mode as OrderTextFilterMode}))}><input className="order-column-filter" aria-label="Filter by rejection reason" value={draft.rejectionReasonSearch} onChange={event=>setDraft(current=>({...current,rejectionReasonSearch:event.target.value}))} placeholder="Reason"/></OrderColumnFilter>,render:row=>row.rejectReason||"—",sortAccessor:row=>row.rejectReason??''},
      {key:"isin",label:"ISIN",render:row=>row.isin||"—",sortAccessor:row=>row.isin??'',monospace:true},
      {key:"exchangeSymbol",label:"Exchange symbol",render:row=>row.exchangeSymbol||"—",sortAccessor:row=>row.exchangeSymbol??'',monospace:true},
    ],
    [draft, expandedRowId, scope],
  );

  const orderColumnView = useMonitoringColumns([
    ...PRIMARY_ORDER_COLUMNS,
    ...columns.map(column => column.key).filter(key => !PRIMARY_ORDER_COLUMNS.includes(key)),
  ], columnUser?.id, 'orders');
  const matchingOrders = useMemo(() => pageFiltersActive ? allOrdersQuery.data?.filter(row => (!quick.text.trim()||columns.some(c=>(!quick.column||quick.column===c.key)&&lookupValue(c,row).toLowerCase().includes(quick.text.trim().toLowerCase())))&&columns.every(column => {
    const selected = column.key==="market"&&marketId?undefined:pageColumnFilters[column.key];
    const text = textFilters[column.key];
    if (!selected && !text?.query.trim()) return true;
    const value = lookupValue(column, row);
    return (!selected || selected.includes(value)) && (!text || columnTextMatches(value, text));
  })) : undefined,[allOrdersQuery.data,columns,pageColumnFilters,pageFiltersActive,textFilters,quick,marketId]);
  const totalCount = pageFiltersActive ? matchingOrders?.length ?? 0 : lastPage?.totalCount ?? rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / 100));
  const firstVisible = totalCount === 0 ? 0 : (page - 1) * 100 + 1;
  const lastVisible = Math.min(page * 100, totalCount);
  const visibleRows = pageFiltersActive ? matchingOrders?.slice((page - 1) * 100, page * 100) ?? [] : rows;
  const columnOptions = useMemo(() => Object.fromEntries(columns.map(column => [
    column.key, [...new Set([...(pageColumnFilters[column.key] ?? []),
      ...(column.key==="market"?(scope?.markets??[]).map(m=>m.code.trim()):[]),
      ...(column.key===lookupsOpened?lookupQuery.data?.values??[]:[]),
      ...(allOrdersQuery.data ?? rows).map(row => lookupValue(column,row))])]
      .sort((left,right)=>left.localeCompare(right,undefined,{numeric:true})),
  ])), [allOrdersQuery.data,columns,pageColumnFilters,rows,scope,lookupQuery.data,lookupsOpened]);
  const arrangedColumns = orderColumnView.visible.flatMap<ColumnDef<OrderRow>>(setting => {
    const column = columns.find(item => item.key === setting.key);
    if (!column) return [];
    const label = setting.label === setting.key ? column.label : setting.label;
    const values = pageColumnFilters[column.key] ?? [];
    return [{ ...column, label, filter: (
      <OrderColumnLookup label={label} options={columnOptions[column.key]} values={values} inputType={column.align==='right'?'number':'text'} onOpen={()=>{if(column.key!=="market"||!scope?.markets.length)setLookupsOpened(column.key);}}
        textFilter={textFilters[column.key] ?? { mode: 'contains', query: '' }}
        onTextFilter={filter => {setTextFilters(current=>({...current,[column.key]:filter}));setPage(1);}}
        onChange={next => {
        setPage(1);
        setSelectedOrderIds(new Set());
        setPageColumnFilters(current => {
          const updated = { ...current };
          if (next.length) updated[column.key] = next;
          else delete updated[column.key];
          return updated;
        });
      }}>{column.filter}</OrderColumnLookup>
    ) }];
  });

  function applyFilters() {
    if (!validOrderPeriod(draft.fromUtc, draft.toUtc, draft.source)) {
      setDateError(`Choose a valid period of up to ${draft.source === "historical" ? 31 : 7} days. The end must follow the start.`);
      return;
    }
    setDateError("");
    setApplied(draft);
    setPage(1);
    setExpandedRowId(null);
  }

  function resetFilters() {
    const range = draft.source === "historical" ? historicalUtcRange() : recentUtcRange();
    const next = { ...defaultFilters(), ...tableFilters(draft), source: draft.source, ...range };
    setDraft(next);
    setApplied(next);
    setPage(1);
    setExpandedRowId(null);
    setSelectedOrderIds(new Set());
  }

  function changeSource(source: OrdersFilters["source"]) {
    const range = source === "historical" ? historicalUtcRange() : recentUtcRange();
    setArchiveDateMode("exact");
    setDateError("");
    const next = { ...defaultFilters(), source, ...range };
    setDraft(next);
    setApplied(next);
    setPage(1);
    setExpandedRowId(null);
    setSelectedOrderIds(new Set());
  }

  function clearTableFilters() {
    setQuick({text:'',column:''});
    setPageColumnFilters({});
    setTextFilters({});
    const clean = tableFilters(defaultFilters());
    setDraft((current) => ({ ...current, ...clean }));
    setApplied((current) => ({ ...current, ...clean }));
    setPage(1);
    setExpandedRowId(null);
    setSelectedOrderIds(new Set());
  }

  async function exportOrders(kind: 'today' | 'filtered' | 'selected') {
    setExportError(null);
    setIsExporting(true);
    const controller = new AbortController();
    exportController.current = controller;
    try {
      const data = kind === 'selected' ? [...selectedOrderIds].flatMap(id => {
        const row = selectedRows.current.get(id);
        return row ? [row] : [];
      }) : kind === 'today' ? await fetchAllOrderRows(todayParams,controller.signal)
        : matchingOrders ?? (grid?undefined:allOrdersQuery.data) ?? await fetchAllOrderRows(exportParams,controller.signal);
      if(!controller.signal.aborted)downloadCsv(`dma-orders-${kind}-${Date.now()}.csv`, ordersToCsv(data));
    } catch (error) {
      if(!controller.signal.aborted)setExportError(error instanceof Error ? error.message : 'Could not export orders.');
    } finally { exportController.current=null;setIsExporting(false); }
  }


  return (
    <OrderClock.Provider value={now}>
    <div className="orders-page">
      <datalist id="orders-broker-codes">
        {scope?.hubs.flatMap(hub => hub.b2bBrokers.map(broker => <option key={broker.b2bBrokerId} value={broker.code} />))}
      </datalist>
      <header className="orders-workspace-header">
        <h1>DMA Orders</h1>
        <div className="orders-source-switch" role="tablist" aria-label="Order data source">
          <button type="button" role="tab" aria-selected={draft.source === "today"} className={draft.source === "today" ? "is-active" : ""} onClick={() => changeSource("today")}>Today</button>
          <button type="button" role="tab" aria-selected={draft.source === "historical"} className={draft.source === "historical" ? "is-active" : ""} onClick={() => changeSource("historical")}>Historical</button>
        </div>
        <div className="orders-workspace-header__actions">
          <button type="button" className="btn btn--secondary" aria-expanded={filtersOpen} aria-controls="orders-search-panel" onClick={() => setFiltersOpen(open => !open)}>Advanced filters</button>
          <MonitoringColumnEditor view={orderColumnView} />
          <button type="button" className="btn btn--secondary" disabled={listQuery.isFetching || isManualRefreshing} aria-busy={listQuery.isFetching || isManualRefreshing} onClick={() => void refreshFromDatabase()}>{listQuery.isFetching || isManualRefreshing ? "Refreshing…" : "↻ Refresh"}</button>
        </div>
      </header>
      {dateError && <p role="alert" className="orders-date-error">{dateError}</p>}
      <form
        id="orders-search-panel" aria-label="Advanced filters"
        className="orders-filter-panel"
        hidden={!filtersOpen}
        onSubmit={(event) => {
          event.preventDefault();
          applyFilters();
        }}
      >
        <div className="orders-filter-panel__heading">
          <strong>Advanced filters</strong>
          <div className="orders-filter-panel__heading-actions">
            <button type="button" className="btn btn--ghost" onClick={resetFilters}>Reset advanced filters</button>
          </div>
        </div>

        <div className="orders-filter-panel__main">
          <SearchField label="Global order search" value={draft.search} onChange={search => setDraft(current => ({ ...current, search }))} placeholder="Order ID, broker, account or security…" hint="Search updates automatically across all results" />
          {draft.source === "historical" && <label className="orders-filter-field"><span>Archive period</span><PortalSelect value={archiveDateMode} onChange={event => {
            const mode = event.target.value as "exact" | "range";
            setArchiveDateMode(mode);
            if (mode === "exact") {
              const date = draft.fromUtc.slice(0, 10);
              setDraft(current => ({ ...current, ...exactOrderDay(date) }));
            }
          }}><option value="exact">Exact date</option><option value="range">Date range</option></PortalSelect></label>}
          {draft.source === "historical" && archiveDateMode === "exact" ? <label className="orders-filter-field"><span>Archive date · UTC</span><input required type="date" value={draft.fromUtc.slice(0, 10)} onChange={event => {
            const date = event.target.value;
            if (!date) return;
            setDraft(current => ({ ...current, ...exactOrderDay(date) }));
          }} /></label> : <>
          <label className="orders-filter-field"><span>From · UTC</span><input required type="datetime-local" value={toUtcInputValue(draft.fromUtc)} onChange={event => setDraft({ ...draft, fromUtc: fromUtcInputValue(event.target.value) })} /></label>
          <label className="orders-filter-field"><span>To · UTC · exclusive</span><input required type="datetime-local" value={toUtcInputValue(draft.toUtc)} onChange={event => setDraft({ ...draft, toUtc: fromUtcInputValue(event.target.value) })} /></label>
          </>}
        </div>
        <div className="orders-filter-panel__advanced">
            <label className="orders-filter-field">
              <span>Hub</span>
              <PortalSelect value={draft.hubId} onChange={(event) => setDraft({ ...draft, hubId: event.target.value, b2bBrokerId: "" })}>
                <option value="">All hubs</option>
                {scope?.hubs.map((hub) => <option key={hub.hubId} value={hub.hubId}>{hub.hubName}</option>)}
              </PortalSelect>
            </label>
            <label className="orders-filter-field">
              <span>B2B broker</span>
              <PortalSelect value={draft.b2bBrokerId} onChange={(event) => setDraft({ ...draft, b2bBrokerId: event.target.value })}>
                <option value="">All brokers</option>
                {brokerOptions.map((broker) => <option key={broker.b2bBrokerId} value={broker.b2bBrokerId}>{broker.code} · {broker.hubName}</option>)}
              </PortalSelect>
            </label>
            <label className="orders-filter-field">
              <span>Security ID</span>
              <input value={draft.securityId} onChange={event => setDraft(current => ({ ...current, securityId: event.target.value }))} />
            </label>
            <label className="orders-filter-field">
              <span>Execution state</span>
              <PortalSelect value={draft.executionState} onChange={(event) => setDraft({ ...draft, executionState: event.target.value as OrdersFilters["executionState"] })}><option value="">Any execution state</option><option value="unexecuted">Unexecuted · 0 shares</option><option value="partial">Partially executed</option><option value="completed">Fully executed</option></PortalSelect>
            </label>
        </div>
      </form>

      {scopeQuery.isError && <ErrorBanner message="Filter options could not be loaded." onRetry={() => void scopeQuery.refetch()} />}
      {refreshError && <ErrorBanner message={refreshError} onRetry={() => void refreshFromDatabase()} />}
      {exportError && <ErrorBanner message={exportError} />}
      {(lastPage?.warnings ?? []).map((warning) => <p className="warnings-note" key={warning}>{warning}</p>)}

      <div className="orders-active-scope">
        <span className="orders-active-scope__label">Active view</span>
        {lastPage?.appliedScope.dataSource === "sqlserver" && (
          <span className="orders-active-scope__live">
            <i />{applied.source === "historical" ? "Archive · Arch_dma" : "Live · DMA"} · {refreshConfig.enabled ? `${refreshConfig.intervalMinutes}m auto` : "manual"}
          </span>
        )}
        <span>{formatCairoDate(applied.fromUtc)} – {formatCairoDate(new Date(new Date(applied.toUtc).getTime() - 1).toISOString())}</span>
        {applied.search && <button type="button" onClick={()=>clearActiveFilter('search')} title="Remove global search filter">Search: {applied.search}<b aria-hidden="true">×</b></button>}
        {activeScope.map((filter) => <button type="button" key={filter.key} onClick={()=>clearActiveFilter(filter.key)} title={`Remove ${filter.label} filter`}>{filter.label}<b aria-hidden="true">×</b></button>)}
        {(applied.search||activeScope.length>0)&&<button type="button" className="orders-active-scope__clear" onClick={resetFilters}>Reset advanced filters</button>}
        {Object.entries(pageColumnFilters).map(([key, values]) =>
          <span key={key}>{columns.find(column => column.key === key)?.label}: {values.length} selected</span>)}
        {!applied.search && activeScope.length === 0 && !pageFiltersActive && !marketId && <span>All entitled order flow</span>}
      </div>

      <details className="orders-view-details">
      <summary>Order summary</summary>
      <DataFreshness screenTitle="DMA Orders" updatedAtUtc={lastPage?.lastUpdatedUtc} fetching={listQuery.isFetching||isManualRefreshing} error={listQuery.isError||!!refreshError}/>
      <section className="orders-summary" aria-label="All filtered orders summary">
        <article className="orders-summary__card orders-summary__card--primary">
          <span className="orders-summary__icon">↗</span>
          <div><p>Matching orders</p><strong>{summaryAvailable?formatNumber(summary.matchingOrders):"—"}</strong><span>All filtered orders · {rows.length} on page {page}</span></div>
        </article>
        <article className="orders-summary__card">
          <span className="orders-summary__icon">□</span>
          <div><p>Ordered quantity</p><strong>{summaryAvailable?formatNumber(summary.orderedQuantity):"—"}</strong><span>Across all filtered orders</span></div>
        </article>
        <article className="orders-summary__card">
          <span className="orders-summary__icon">✓</span>
          <div><p>Executed quantity</p><strong>{summaryAvailable?formatNumber(summary.executedQuantity):"—"}</strong><span>{summaryAvailable?formatNumber(summary.executionCount):"—"} fills · all filtered orders</span></div>
        </article>
        <article className="orders-summary__card orders-summary__card--progress">
          <span className="orders-summary__icon">◔</span>
          <div><p>Filtered fill rate</p><strong>{summaryAvailable?`${filteredFillRate.toFixed(1)}%`:"—"}</strong><span>{summaryAvailable?formatNumber(summary.completedOrders):"—"} completed orders</span><span className="orders-summary__track"><i style={{ width: `${filteredFillRate}%` }} /></span></div>
        </article>
      </section>
      </details>

      <div className="orders-table-heading">
        <div className="orders-table-heading__actions">
          <span className="orders-table-heading__count">{firstVisible}–{lastVisible} of {formatNumber(totalCount)}</span>
          <button type="button" className="btn btn--ghost orders-clear-filters" onClick={clearTableFilters}>Clear Filters</button>
        </div>
      </div>

      {selectedOrderIds.size > 0 && <div className="orders-bulk-actions" role="region" aria-label="Selected order actions">
        <div><strong>{selectedOrderIds.size.toLocaleString()} selected</strong><span>Select up to 100 orders from this result set.</span></div>
        <div>
          <button type="button" className="btn btn--secondary" disabled={!visibleRows.length||visibleRows.every(row=>selectedOrderIds.has(String(row.orderId)))} onClick={()=>setSelectedOrderIds(current=>{const next=new Set(current);for(const row of visibleRows){if(next.size>=100)break;next.add(String(row.orderId));selectedRows.current.set(String(row.orderId),row);}return next;})}>Select this page</button>
          <button type="button" className="btn btn--ghost" disabled={!selectedOrderIds.size} onClick={()=>setSelectedOrderIds(new Set())}>Clear</button>
          {canCancel(columnUser)&&applied.source === 'today' && <Link className="btn btn--primary" to={`/force-cancel?orderIds=${encodeURIComponent([...selectedOrderIds].join(','))}`}>Force cancel selected ↗</Link>}
        </div>
      </div>}

      {listQuery.isError && (
        <ErrorBanner
          message={listQuery.error instanceof ApiError ? listQuery.error.message : "Failed to load orders."}
          onRetry={() => void listQuery.refetch()}
        />
      )}
      {listQuery.isPending && <LoadingSkeleton rows={10} />}
      {(lookupQuery.isFetching||allOrdersQuery.isFetching) && <p role="status" className="orders-page-filter-status">Loading values across all order pages…</p>}
      {lookupQuery.isError&&<ErrorBanner message="Could not load column values." onRetry={()=>void lookupQuery.refetch()}/>}
      {allOrdersQuery.isError && <ErrorBanner message="Could not load all matching orders." onRetry={()=>void allOrdersQuery.refetch()} />}
      {pageFiltersActive && matchingOrders && <p className="orders-page-filter-status" role="status">{totalCount} of {allOrdersQuery.data?.length} orders match the column filters.</p>}
      <div className="orders-ledger" onKeyDownCapture={event=>{if(event.key==="Enter"&&(event.target as HTMLElement).closest(".orders-column-lookup__server input")){event.preventDefault();applyFilters();}}}>
      {(
        <>
          <DataTable
            selectable
            selectedIds={selectedOrderIds}
            onToggleSelect={(id)=>setSelectedOrderIds(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else if(next.size<100){const row=visibleRows.find(order=>String(order.orderId)===id);if(row){next.add(id);selectedRows.current.set(id,row);}}return next;})}
            sorting={sorting}
            onSortChange={(key, direction) => { setSorting({ key, direction }); setPage(1); setExpandedRowId(null); }}
            columns={arrangedColumns}
            rows={visibleRows}
            emptyStatus={pageFiltersActive&&!matchingOrders
              ? allOrdersQuery.isError?'Could not load all orders. Retry the search.':'Searching all order pages…'
              : listQuery.isPending?'Loading orders…':listQuery.isError?'Could not load orders.':undefined}
            globalSearch={{...quick,change:(text,column)=>{setQuick({text,column});setPage(1);setExpandedRowId(null);}}}
            defaultDensity="compact"
            defaultFiltersVisible
            fullscreenActions={clearSearch=><>
              <button type="button" className="btn btn--secondary" disabled={page<=1||listQuery.isFetching} onClick={()=>setPage(page-1)}>Previous</button>
              <span>Page {page} / {totalPages}</span>
              <button type="button" className="btn btn--secondary" disabled={page>=totalPages||listQuery.isFetching} onClick={()=>setPage(page+1)}>Show more orders</button>
              <button type="button" className="btn btn--ghost orders-clear-filters" onClick={()=>{clearSearch();clearTableFilters();}}>Clear Filters</button>
              <button type="button" className="btn btn--ghost" disabled={!selectedOrderIds.size} onClick={()=>setSelectedOrderIds(new Set())}>Clear selection</button>
              {canCancel(columnUser)&&selectedOrderIds.size>0&&applied.source==='today'&&<Link className="btn btn--primary" to={`/force-cancel?orderIds=${encodeURIComponent([...selectedOrderIds].join(','))}`}>Force cancel selected ({selectedOrderIds.size}) ↗</Link>}
            </>}
            exportMenu={<details className="portal-table-export orders-export-menu">
              <summary className="btn btn--ghost">{isExporting ? 'Exporting…' : 'Export'}</summary>
              <div>
                <button type="button" disabled={isExporting||todayCount.data===undefined} onClick={()=>void exportOrders('today')}>All Today’s Orders ({todayCount.data?.toLocaleString() ?? '…'})</button>
                <button type="button" disabled={isExporting||(pageFiltersActive&&!matchingOrders)} onClick={()=>void exportOrders('filtered')}>Filtered Orders ({totalCount.toLocaleString()})</button>
                <button type="button" disabled={isExporting||!selectedOrderIds.size} onClick={()=>void exportOrders('selected')}>Selected Orders ({selectedOrderIds.size.toLocaleString()})</button>
              </div>
            </details>}
            getRowId={(row) => String(row.orderId)}
            expandedRowId={expandedRowId}
            caption="DMA orders"

          />
          <OrderDetailsDrawer order={visibleRows.find(row=>String(row.orderId)===expandedRowId)} source={applied.source} onClose={()=>setExpandedRowId(null)}/>
          <nav className="orders-pagination" aria-label="Orders pages">
            <div className="orders-pagination__meta">
              <strong>Page {page} of {totalPages}</strong>
              <span>100 orders per page</span>
            </div>
            <div className="orders-pagination__controls">
              <button
                type="button"
                className="orders-pagination__arrow"
                disabled={page === 1 || listQuery.isFetching}
                onClick={() => { setPage((current) => Math.max(1, current - 1)); setExpandedRowId(null); }}
              >
                ‹ <span>Previous</span>
              </button>
              {paginationItems(page, totalPages).map((item) =>
                typeof item === "number" ? (
                  <button
                    type="button"
                    key={item}
                    className={`orders-pagination__page${item === page ? " is-active" : ""}`}
                    aria-current={item === page ? "page" : undefined}
                    disabled={listQuery.isFetching}
                    onClick={() => { setPage(item); setExpandedRowId(null); }}
                  >
                    {item}
                  </button>
                ) : (
                  <span className="orders-pagination__ellipsis" key={item}>…</span>
                ),
              )}
              <button
                type="button"
                className="orders-pagination__arrow"
                disabled={page >= totalPages || listQuery.isFetching}
                onClick={() => { setPage((current) => Math.min(totalPages, current + 1)); setExpandedRowId(null); }}
              >
                <span>Next</span> ›
              </button>
            </div>
          </nav>
        </>
      )}
      </div>
    </div>
    </OrderClock.Provider>
  );
}
