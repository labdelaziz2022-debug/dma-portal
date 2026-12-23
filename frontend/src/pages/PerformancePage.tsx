import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import { DataFreshness } from "../components/DataFreshness";
import { ActiveFilterSummary } from "../components/OperationsWorkspace";
import { describeActiveFilters } from "../lib/filterSummary";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  exportPerformanceMessagesCsv,
  fetchPerformance,
  fetchPerformanceMessages,
  fetchPerformanceReference,
} from "../api/screens/performance";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { ErrorBanner } from "../components/ErrorBanner";
import { EmptyState } from "../components/EmptyState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Tabs, TabPanel } from "../components/Tabs";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { LineChart } from "../components/charts/LineChart";
import { MultiSelectChecklist } from "../components/MultiSelectChecklist";
import { formatMs, formatMsCompact, formatNumber, downloadCsv } from "../lib/format";
import { formatCairoDateTime, formatCairoTime } from "../lib/time";
import { ApiError } from "../api/client";
import { useAlertsStore } from "../context/AlertsContext";
import {usePersistentState} from '../lib/usePersistentState';
import { isBreached, type PerformanceAlert } from "../lib/alerts";
import {
  dueOneTimeTimes,
  getScreenAutoRefreshConfig,
  isWithinActiveWindow,
  markOneTimeFired,
} from "../lib/autoRefresh";
import type {
  AggregationMode,
  DailyTrendPoint,
  HubRoundTripSummary,
  MarketRoundTripSummary,
  PerformanceBundle,
  PerformanceMessageRow,
  PerformanceMessagesQueryParams,
  PerformanceQueryParams,
  PerformanceSource,
} from "../api/types";

interface Filters {
  source: PerformanceSource;
  aggregation: AggregationMode;
  // Empty array means "not yet initialized" (reference still loading) OR "user explicitly
  // deselected everything" — both are handled as "show nothing" once reference has loaded; see
  // the init effect below, which sets these to the FULL option list as soon as options are known.
  hubServiceCodes: string[];
  marketServiceCodes: string[];
  msgTypes: string[];
  fromDate: string; // historical bundle range only
  toDate: string; // historical bundle range only
  fromTime: string; // UTC HH:mm:ss — intraday seconds-window filter
  toTime: string;
  businessDate: string; // historical raw-messages single day
  search: string;
}

function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
}

function defaultFilters(): Filters {
  return {
    source: "today",
    aggregation: "raw",
    hubServiceCodes: [],
    marketServiceCodes: [],
    msgTypes: [],
    fromDate: "",
    toDate: "",
    fromTime: "",
    toTime: "",
    businessDate: "",
    search: "",
  };
}

function csv(values: string[]): string | undefined {
  return values.length > 0 ? values.join(",") : undefined;
}

function toBundleParams(f: Filters, noCache?: boolean): PerformanceQueryParams {
  return {
    source: f.source,
    aggregation: f.aggregation,
    hubServiceCode: csv(f.hubServiceCodes),
    marketServiceCode: csv(f.marketServiceCodes),
    msgType: csv(f.msgTypes),
    fromDate: f.source === "historical" ? f.fromDate || undefined : undefined,
    toDate: f.source === "historical" ? f.toDate || undefined : undefined,
    fromTime: f.fromTime || undefined,
    toTime: f.toTime || undefined,
    noCache: noCache || undefined,
  };
}

function toMessagesParams(f: Filters): PerformanceMessagesQueryParams {
  return {
    source: f.source,
    hubServiceCode: csv(f.hubServiceCodes),
    marketServiceCode: csv(f.marketServiceCodes),
    msgType: csv(f.msgTypes),
    fromTime: f.fromTime || undefined,
    toTime: f.toTime || undefined,
    businessDate: f.source === "historical" ? f.businessDate || undefined : undefined,
    search: f.search || undefined,
    pageSize: 50,
  };
}

const TABS = [
  { key: "overview", label: "Live dashboard" },
  { key: "round-trip", label: "Latency details" },
  { key: "daily-trend", label: "Daily trend" },
  { key: "messages", label: "Raw messages" },
];

const AGGREGATION_LABELS: Record<AggregationMode, string> = {
  raw: "Raw (true min/max)",
  p90: "P90 (trims top 10%)",
  p95: "P95 (trims top 5%)",
  p99: "P99 (trims top 1%)",
};

const MESSAGE_COLUMNS: ColumnDef<PerformanceMessageRow>[] = [
  { key: "orderId", label: "Order ID", monospace: true, render: (r) => r.orderId, sortAccessor: (r) => r.orderId },
  { key: "b2bClOrdId", label: "B2B ClOrdID", monospace: true, render: (r) => r.b2bClOrdId },
  { key: "mktClOrdId", label: "Market ClOrdID", monospace: true, render: (r) => r.mktClOrdId },
  { key: "msgType", label: "Msg type", monospace: true, render: (r) => r.msgType, sortAccessor: (r) => r.msgType },
  { key: "hubServiceCode", label: "Hub service code", render: (r) => r.hubServiceCode, sortAccessor: (r) => r.hubServiceCode },
  { key: "marketServiceCode", label: "Market service code", render: (r) => r.marketServiceCode, sortAccessor: (r) => r.marketServiceCode },
  { key: "timestampUtc", label: "Timestamp", monospace: true, render: (r) => formatCairoDateTime(r.timestampUtc), sortAccessor: (r) => r.timestampUtc },
  { key: "totalRoundTripMs", label: "Total RTT", align: "right", render: (r) => formatMs(r.totalRoundTripMs), sortAccessor: (r) => r.totalRoundTripMs },
  { key: "marketRoundTripMs", label: "Market RTT", align: "right", render: (r) => formatMs(r.marketRoundTripMs), sortAccessor: (r) => r.marketRoundTripMs },
  { key: "systemRoundTripMs", label: "System RTT", align: "right", render: (r) => formatMs(r.systemRoundTripMs), sortAccessor: (r) => r.systemRoundTripMs },
];

const BREAKDOWN_COLORS = ["#079669", "#16b77d", "#39c998", "#0f766e", "#5d927b", "#83a99a"];

function PerformanceMetric({
  label,
  value,
  detail,
  emphasis = false,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  emphasis?: boolean;
  icon: "orders" | "speed" | "latency" | "market" | "system";
}) {
  return (
    <article className={`performance-metric${emphasis ? " performance-metric--emphasis" : ""}`}>
      <div className={`performance-metric__icon performance-metric__icon--${icon}`} aria-hidden="true">
        {icon === "orders" && <svg viewBox="0 0 24 24"><path d="M7 3h10l3 3v15H4V3zM8 9h8M8 13h8M8 17h5" /></svg>}
        {icon === "speed" && <svg viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0M12 12l4-4M7 18h10" /></svg>}
        {icon === "latency" && <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></svg>}
        {icon === "market" && <svg viewBox="0 0 24 24"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></svg>}
        {icon === "system" && <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M8 12h2l1-3 2 6 1-3h2" /></svg>}
      </div>
      <div className="performance-metric__copy">
        <p>{label}</p>
        <strong className="mono">{value}</strong>
        <span>{detail}</span>
      </div>
    </article>
  );
}

function LatencyBreakdown({
  title,
  eyebrow,
  rows,
}: {
  title: string;
  eyebrow: string;
  rows: { code: string; average: number; orders: number }[];
}) {
  const sorted = [...rows].sort((a, b) => b.average - a.average);
  const max = Math.max(1, ...sorted.map((row) => row.average));

  return (
    <section className="latency-breakdown">
      <header className="latency-breakdown__header">
        <div>
          <span>{eyebrow}</span>
          <h3>{title}</h3>
        </div>
        <div className="latency-breakdown__legend"><i aria-hidden="true" /> Average total RTT</div>
      </header>
      <div className="latency-breakdown__rows">
        {sorted.map((row, index) => (
          <div className="latency-breakdown__row" key={row.code}>
            <div className="latency-breakdown__name">
              <span style={{ background: BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] }} aria-hidden="true" />
              <div><strong>{row.code}</strong><small>{formatNumber(row.orders)} orders</small></div>
            </div>
            <div className="latency-breakdown__meter" aria-hidden="true">
              <span style={{ width: `${Math.max(5, (row.average / max) * 100)}%`, background: BREAKDOWN_COLORS[index % BREAKDOWN_COLORS.length] }} />
            </div>
            <strong className="latency-breakdown__value mono">{formatMsCompact(row.average)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Replaces the old standalone BarChart on this screen (reported as hard to read — tiny fonts,
 * cramped 3-column grid) with a plain, sortable, high-contrast table: a proportional meter bar
 * plus the exact value, right-aligned. Same visual comparison at a glance, but built on the
 * table styling already used everywhere else in the app. */
function RankedTable<T>({
  rows,
  getRowId,
  getLabel,
  getValue,
  getColor,
  formatValue,
  caption,
  valueLabel,
}: {
  rows: T[];
  getRowId: (row: T) => string;
  getLabel: (row: T) => string;
  getValue: (row: T) => number;
  getColor?: (row: T) => string | undefined;
  formatValue: (v: number) => string;
  caption: string;
  valueLabel?: string;
}) {
  const max = Math.max(1, ...rows.map(getValue));
  const columns: ColumnDef<T>[] = [
    { key: "label", label: "Name", monospace: true, render: (r) => getLabel(r) },
    {
      key: "meter",
      label: "Share",
      render: (r) => {
        const value = getValue(r);
        const color = getColor?.(r) ?? "#079669";
        return (
          <div className="ranked-meter">
            <div className="ranked-meter__track">
              <div className="ranked-meter__fill" style={{ width: `${Math.max(2, (value / max) * 100)}%`, background: color }} />
            </div>
          </div>
        );
      },
    },
    {
      key: "value",
      label: valueLabel ?? "Orders",
      align: "right",
      render: (r) => {
        const color = getColor?.(r);
        return <span style={color ? { color, fontWeight: 600 } : undefined}>{formatValue(getValue(r))}</span>;
      },
      sortAccessor: getValue,
    },
  ];
  return <DataTable caption={caption} rows={rows} getRowId={getRowId} columns={columns} />;
}

export function PerformancePage() {
  const [filters, setFilters] = usePersistentState<Filters>('efg-et:performance:filters',defaultFilters);
  const [selectedOrder, setSelectedOrder] = useState<string | null>(null);
  const [refreshFailure, setRefreshFailure] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState(() => getScreenAutoRefreshConfig("performance"));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(()=>filters.search);
  useInstantFilters(searchDraft,value=>{if(value!==filters.search)patchFilters({search:value});});
  const [activeTab, setActiveTab] = usePersistentState('efg-et:performance:tab',"overview");
  const { alerts, reportEvaluated } = useAlertsStore();
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isForceRefreshing, setIsForceRefreshing] = useState(false);
  // Zoom window over the intraday OPS chart, as [startIndex, endIndex] into bundle.opsSeries.
  // null = fully zoomed out (whole selected time range visible).
  const [zoomRange, setZoomRange] = useState<[number, number] | null>(null);
  const queryClient = useQueryClient();

  function patchFilters(patch: Partial<Filters>) {
    setFilters((f) => ({ ...f, ...patch }));
    setZoomRange(null); // any filter change invalidates the current zoom window
  }

  const isToday = filters.source === "today";

  const referenceQuery = useQuery({
    queryKey: queryKeys.performanceReference(),
    queryFn: ({ signal }) => fetchPerformanceReference(signal),
    staleTime: STALE_TIME.reference,
  });
  const reference = referenceQuery.data?.data[0];

  // Once the reference list of historical business dates loads, default the raw-messages
  // single-day picker to the most recent one so switching to Historical doesn't immediately
  // 400 with "businessDate is required".
  useEffect(() => {
    if (reference && reference.historicalBusinessDates.length > 0 && !filters.businessDate) {
      const mostRecent = reference.historicalBusinessDates[reference.historicalBusinessDates.length - 1];
      setFilters((f) => (f.businessDate ? f : { ...f, businessDate: mostRecent }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  // MultiSelectChecklist's `selected` is the literal explicit checked list (no "[] means all"
  // shorthand) — so default both axes to "everything checked" the moment the option lists load,
  // exactly once, the same way the businessDate default above works. After that, an empty
  // selection is a genuine, deliberate "show nothing" the user chose via "Select all".
  useEffect(() => {
    if (reference && filters.hubServiceCodes.length === 0 && filters.marketServiceCodes.length === 0 && filters.msgTypes.length === 0) {
      setFilters((f) =>
        f.hubServiceCodes.length === 0 && f.marketServiceCodes.length === 0 && f.msgTypes.length === 0
          ? { ...f, hubServiceCodes: [...reference.hubServiceCodes], marketServiceCodes: [...reference.marketServiceCodes], msgTypes: [...reference.msgTypes] }
          : f,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference]);

  const hubOptions = reference?.hubServiceCodes ?? [];
  const marketOptions = reference?.marketServiceCodes ?? [];
  const msgTypeOptions = reference?.msgTypes ?? [];
  const historicalDates = reference?.historicalBusinessDates ?? [];

  function resetFilters() {
    const base = defaultFilters();
    setFilters({
      ...base,
      hubServiceCodes: [...hubOptions],
      marketServiceCodes: [...marketOptions],
      msgTypes: [...msgTypeOptions],
      businessDate: historicalDates[historicalDates.length - 1] ?? "",
    });
    setZoomRange(null);
  }

  // Once options have loaded, a truly empty selection on either axis is a deliberate "show
  // nothing" — skip the request entirely and render the empty state instead of asking the server
  // for an unfiltered (or 400-ing) result.
  const hasUsableSelection =
    !reference || (filters.hubServiceCodes.length > 0 && filters.marketServiceCodes.length > 0 && filters.msgTypes.length > 0);

  const bundleParams = useMemo(() => toBundleParams(filters), [filters]);

  // Today and Historical are both aggregated server-side. This keeps the main figures exact
  // even when a production business day contains more raw messages than is sensible to ship to
  // the browser; the raw-message tab remains independently paginated.
  const query = useScreenQuery({
    queryKey: queryKeys.performance(bundleParams),
    queryFn: (signal) => fetchPerformance(bundleParams, signal),
    staleTime: STALE_TIME.reporting,
    enabled: hasUsableSelection,
  });

  const bundle: PerformanceBundle | undefined = !hasUsableSelection ? undefined : query.data?.data[0];
  const activeIsPending = query.isPending;
  const activeIsError = query.isError;
  const activeError = query.error;
  const activeLastUpdatedUtc = query.data?.lastUpdatedUtc;
  const activeIsRefreshing = query.isRefreshing || isForceRefreshing;

  const lastAutoRefreshAtRef = useRef<number>(Date.now());

  async function handleForceRefresh() {
    setIsForceRefreshing(true);
    lastAutoRefreshAtRef.current = Date.now();
    try {
      const fresh = await fetchPerformance(toBundleParams(filters, true));
      queryClient.setQueryData(queryKeys.performance(bundleParams), fresh);
      setRefreshFailure(false);
    } catch {
      setRefreshFailure(true);
      // Swallow here — the screen's own error banner covers surfacing a failure; a failed
      // force-refresh just leaves the last-good data on screen.
    } finally {
      setIsForceRefreshing(false);
    }
  }

  // ---- Auto-refresh scheduler: re-fetches the server-side "today" bundle on the schedule
  // configured for "performance" in Access Control → "Refresh schedules" (recurring active
  // window + interval, plus any one-time "refresh at HH:mm" times) — filter changes in between
  // never call the server at all. Config is re-read fresh from storage on every check (not from
  // React state), so an edit made on the admin screen takes effect within 30s with no remount.
  // Checked client-side every 30s; an actual network call only fires when genuinely due, so an
  // idle/out-of-window screen makes zero DB calls. ----
  useEffect(() => {
    if (!isToday) return;
    const checkId = window.setInterval(() => {
      const config = getScreenAutoRefreshConfig("performance");
      setRefreshStatus(config);

      const due = dueOneTimeTimes("performance", config);
      let shouldRefresh = false;
      if (due.length > 0) {
        due.forEach((t) => markOneTimeFired("performance", t));
        shouldRefresh = true;
      }
      if (config.enabled && isWithinActiveWindow(config)) {
        const dueMs = Math.max(1, config.intervalMinutes) * 60_000;
        if (Date.now() - lastAutoRefreshAtRef.current >= dueMs) {
          lastAutoRefreshAtRef.current = Date.now();
          shouldRefresh = true;
        }
      }
      if (!shouldRefresh) return;

      void fetchPerformance(toBundleParams(filters, true))
        .then((fresh) => { queryClient.setQueryData(queryKeys.performance(bundleParams), fresh); setRefreshFailure(false); })
        .catch(() => {
          setRefreshFailure(true);
          // A missed auto-refresh isn't surfaced as a screen error — the next tick (or a manual
          // Refresh) will simply try again.
        });
    }, 30_000);
    return () => window.clearInterval(checkId);
  }, [isToday, queryClient, bundleParams, filters]);

  const messagesParams = useMemo(() => toMessagesParams(filters), [filters]);
  const messagesQuery = useInfiniteQuery({
    queryKey: queryKeys.performanceMessages(messagesParams),
    queryFn: ({ pageParam, signal }) =>
      fetchPerformanceMessages({ ...messagesParams, ...(pageParam as Partial<PerformanceMessagesQueryParams>) }, signal),
    initialPageParam: {} as Partial<PerformanceMessagesQueryParams>,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor
        ? ({ cursorOrderId: lastPage.nextCursor } as Partial<PerformanceMessagesQueryParams>)
        : undefined,
    staleTime: STALE_TIME.reporting,
    enabled: activeTab === "messages" && (filters.source === "today" || Boolean(filters.businessDate)),
  });
  const messageRows = useMemo(() => messagesQuery.data?.pages.flatMap((p) => p.data) ?? [], [messagesQuery.data]);

  // ---- Zoom: window bundle.opsSeries down to [start, end] ----
  const fullOpsSeries = bundle?.opsSeries ?? [];
  const visibleOpsSeries = zoomRange ? fullOpsSeries.slice(zoomRange[0], zoomRange[1] + 1) : fullOpsSeries;
  const isZoomed = zoomRange !== null;

  function zoomIn() {
    const total = fullOpsSeries.length;
    if (total < 20) return;
    const [s, e] = zoomRange ?? [0, total - 1];
    const span = e - s;
    const newSpan = Math.max(10, Math.floor(span * 0.5));
    const center = Math.floor((s + e) / 2);
    const newS = Math.max(0, center - Math.floor(newSpan / 2));
    const newE = Math.min(total - 1, newS + newSpan);
    setZoomRange([newS, newE]);
  }
  function zoomOut() {
    const total = fullOpsSeries.length;
    if (!zoomRange) return;
    const [s, e] = zoomRange;
    const span = e - s;
    const newSpan = Math.min(total - 1, Math.floor(span * 2));
    const center = Math.floor((s + e) / 2);
    let newS = Math.max(0, center - Math.floor(newSpan / 2));
    const newE = Math.min(total - 1, newS + newSpan);
    newS = Math.max(0, newE - newSpan);
    if (newE - newS >= total - 1) {
      setZoomRange(null);
    } else {
      setZoomRange([newS, newE]);
    }
  }
  function resetZoom() {
    setZoomRange(null);
  }
  function handleZoomSelect(startIdx: number, endIdx: number) {
    const base = zoomRange ? zoomRange[0] : 0;
    setZoomRange([base + startIdx, base + endIdx]);
  }

  // ---- Alert evaluation against the current bundle ----
  function currentValueFor(alert: PerformanceAlert): number | null {
    if (!bundle) return null;
    if (alert.metricKey.startsWith("summary.")) {
      const field = alert.metricKey.slice("summary.".length) as keyof typeof bundle.summary;
      return bundle.summary[field] ?? null;
    }
    const row = bundle.marketSummary.find((m) => m.marketServiceCode === alert.marketServiceCode);
    if (!row) return null;
    const field = alert.metricKey.slice("market.".length) as keyof MarketRoundTripSummary;
    const value = row[field];
    return typeof value === "number" ? value : null;
  }
  function breachedFor(alert: PerformanceAlert): boolean {
    return isBreached(alert, currentValueFor(alert));
  }
  function colorForMarket(marketServiceCode: string, metricKey: "market.avgTotalRoundTripMs" | "market.maxTotalRoundTripMs"): string | undefined {
    const hit = alerts.find(
      (a) => a.enabled && a.metricKey === metricKey && a.marketServiceCode === marketServiceCode && breachedFor(a)
    );
    return hit?.color;
  }
  const opsThresholds = alerts
    .filter((a) => a.enabled && (a.metricKey === "summary.avgOps" || a.metricKey === "summary.maxOps"))
    .map((a) => ({ name: a.label, value: a.threshold, color: a.color }));

  // Report this screen's current alert evaluations up into the global alerts store, so the
  // header bell (reachable from any screen) can show breach status and flash/beep/edge-flash per
  // the user's chosen notification style. Only Performance has the data to evaluate these
  // alerts, hence the "push a snapshot up" pattern instead of the bell fetching it itself.
  useEffect(() => {
    reportEvaluated(
      alerts.map((alert) => {
        const currentValue = currentValueFor(alert);
        return { alert, currentValue, breached: isBreached(alert, currentValue) };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts, bundle, reportEvaluated]);

  const marketSummaryColumns: ColumnDef<MarketRoundTripSummary>[] = [
    { key: "marketServiceCode", label: "Market", monospace: true, render: (r) => r.marketServiceCode },
    { key: "totalOrders", label: "Orders", align: "right", render: (r) => formatNumber(r.totalOrders), sortAccessor: (r) => r.totalOrders },
    {
      key: "avgTotal",
      label: "Avg total RTT",
      align: "right",
      render: (r) => {
        const color = colorForMarket(r.marketServiceCode, "market.avgTotalRoundTripMs");
        return <span style={color ? { color, fontWeight: 600 } : undefined}>{formatMs(r.avgTotalRoundTripMs)}</span>;
      },
      sortAccessor: (r) => r.avgTotalRoundTripMs,
    },
    { key: "minTotal", label: "Min total RTT", align: "right", render: (r) => formatMs(r.minTotalRoundTripMs), sortAccessor: (r) => r.minTotalRoundTripMs },
    {
      key: "maxTotal",
      label: "Max total RTT",
      align: "right",
      render: (r) => {
        const color = colorForMarket(r.marketServiceCode, "market.maxTotalRoundTripMs");
        return <span style={color ? { color, fontWeight: 600 } : undefined}>{formatMs(r.maxTotalRoundTripMs)}</span>;
      },
      sortAccessor: (r) => r.maxTotalRoundTripMs,
    },
    { key: "avgMarket", label: "Avg market RTT", align: "right", render: (r) => formatMs(r.avgMarketRoundTripMs), sortAccessor: (r) => r.avgMarketRoundTripMs },
    { key: "avgSystem", label: "Avg system RTT", align: "right", render: (r) => formatMs(r.avgSystemRoundTripMs), sortAccessor: (r) => r.avgSystemRoundTripMs },
  ];

  const hubSummaryColumns: ColumnDef<HubRoundTripSummary>[] = [
    { key: "hubServiceCode", label: "Hub", monospace: true, render: (r) => r.hubServiceCode },
    { key: "totalOrders", label: "Orders", align: "right", render: (r) => formatNumber(r.totalOrders), sortAccessor: (r) => r.totalOrders },
    { key: "avgTotal", label: "Avg total RTT", align: "right", render: (r) => formatMs(r.avgTotalRoundTripMs), sortAccessor: (r) => r.avgTotalRoundTripMs },
    { key: "minTotal", label: "Min total RTT", align: "right", render: (r) => formatMs(r.minTotalRoundTripMs), sortAccessor: (r) => r.minTotalRoundTripMs },
    { key: "maxTotal", label: "Max total RTT", align: "right", render: (r) => formatMs(r.maxTotalRoundTripMs), sortAccessor: (r) => r.maxTotalRoundTripMs },
    { key: "avgMarket", label: "Avg market RTT", align: "right", render: (r) => formatMs(r.avgMarketRoundTripMs), sortAccessor: (r) => r.avgMarketRoundTripMs },
    { key: "avgSystem", label: "Avg system RTT", align: "right", render: (r) => formatMs(r.avgSystemRoundTripMs), sortAccessor: (r) => r.avgSystemRoundTripMs },
  ];

  const dailyTrendColumns: ColumnDef<DailyTrendPoint>[] = [
    { key: "businessDate", label: "Business date", monospace: true, render: (r) => r.businessDate, sortAccessor: (r) => r.businessDate },
    { key: "totalOrders", label: "Orders", align: "right", render: (r) => formatNumber(r.totalOrders), sortAccessor: (r) => r.totalOrders },
    { key: "avgTotalRoundTripMs", label: "Avg total RTT", align: "right", render: (r) => formatMs(r.avgTotalRoundTripMs), sortAccessor: (r) => r.avgTotalRoundTripMs },
    { key: "maxTotalRoundTripMs", label: "Max total RTT", align: "right", render: (r) => formatMs(r.maxTotalRoundTripMs), sortAccessor: (r) => r.maxTotalRoundTripMs },
  ];

  async function handleExport() {
    setExportError(null);
    setIsExporting(true);
    try {
      const { csv: csvText } = await exportPerformanceMessagesCsv(messagesParams);
      downloadCsv(`dma-performance-messages-${filters.source}-${Date.now()}.csv`, csvText);
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : "Export failed. Please try again.");
    } finally {
      setIsExporting(false);
    }
  }

  function performanceRowKey(row:PerformanceMessageRow) { return `${row.orderId}:${row.b2bClOrdId}:${row.msgType}:${row.timestampUtc}`; }
  const inspected = bundle?.investigation?.slowestOrders.find(row=>performanceRowKey(row)===selectedOrder);
  const slowColumns:ColumnDef<PerformanceMessageRow>[] = [
    {key:'order',label:'Order / ClOrdID',render:row=><span>{row.orderId}<small className="performance-clordid">{row.b2bClOrdId}</small></span>},
    {key:'market',label:'Market',render:row=>row.marketServiceCode},
    {key:'total',label:'Total RTT',align:'right',render:row=>formatMs(row.totalRoundTripMs)},
    {key:'marketRtt',label:'Market RTT',align:'right',render:row=>formatMs(row.marketRoundTripMs)},
    {key:'systemRtt',label:'System RTT',align:'right',render:row=>formatMs(row.systemRoundTripMs)},
    {key:'inspect',label:'Inspect',render:row=><button type="button" className="btn btn--ghost" aria-pressed={selectedOrder===performanceRowKey(row)} onClick={()=>setSelectedOrder(performanceRowKey(row))}>Inspect ↗</button>}
  ];
  function exportOverview() {
    if(!bundle)return;
    const values = [['Market','Orders','Avg total RTT (ms)','Avg market RTT (ms)','Avg system RTT (ms)','Min total RTT (ms)','Max total RTT (ms)'],...bundle.marketSummary.map(row=>[row.marketServiceCode,row.totalOrders,row.avgTotalRoundTripMs,row.avgMarketRoundTripMs,row.avgSystemRoundTripMs,row.minTotalRoundTripMs,row.maxTotalRoundTripMs])];
    const escape = (value:unknown) => { const text=String(value??''); const safe=/^[=+@-]/.test(text)?`'${text}`:text; return `"${safe.replace(/"/g,'""')}"`; };
    downloadCsv(`dma-performance-summary-${filters.source}.csv`,values.map(row=>row.map(escape).join(',')).join('\r\n'));
  }

  return (
    <div className="performance-page">
      <header className="performance-workspace-header"><div><h1>DMA Performance</h1><p>Throughput, round-trip latency and flow investigation</p></div><div className="performance-workspace-actions"><DataFreshness screenTitle={isToday?"DMA Performance":undefined} updatedAtUtc={activeLastUpdatedUtc} fetching={activeIsRefreshing} error={activeIsError||refreshFailure}/><span>{isToday && refreshStatus.enabled ? `Auto refresh · ${refreshStatus.intervalMinutes}m` : 'Manual refresh'}</span><button type="button" className="btn btn--secondary" onClick={()=>void handleForceRefresh()} disabled={activeIsRefreshing || !hasUsableSelection}>{activeIsRefreshing?'Refreshing…':'↻ Refresh'}</button><button type="button" className="btn btn--secondary" onClick={exportOverview} disabled={!bundle}>Export summary</button></div></header>
      <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
      {refreshFailure && <ErrorBanner message="Refresh failed. Displayed results may be stale; scheduled refresh will retry during active hours." onRetry={()=>void handleForceRefresh()} />}

      <section className="performance-filter-panel" aria-label="Performance filters">
        <header className="performance-filter-panel__header">
          <div className="performance-filter-panel__title">
            <span className="performance-filter-panel__icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            </span>
            <div>
              <strong>Data lens</strong>
              <span>{filters.marketServiceCodes.length} markets · {filters.hubServiceCodes.length} hubs · {filters.msgTypes.length} operations · {filters.aggregation.toUpperCase()}</span>
            </div>
          </div>
          <div className="performance-filter-panel__actions">
            <button type="button" className="btn btn--ghost" onClick={resetFilters}>Reset</button>
            <button type="button" className="btn" onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-controls="performance-filter-body">
              {filtersOpen ? "Hide filters" : "Edit filters"}
              <span className={`performance-filter-panel__chevron${filtersOpen ? " performance-filter-panel__chevron--open" : ""}`} aria-hidden="true">⌄</span>
            </button>
          </div>
        </header>

        {filtersOpen && (
          <div id="performance-filter-body" className="performance-filter-panel__body">
            <div className="performance-filter-panel__controls">
              <fieldset className="performance-filter-group">
                <legend>Data source</legend>
                <div className="performance-segmented">
                  <button type="button" className={filters.source === "today" ? "is-active" : ""} onClick={() => patchFilters({ source: "today" })}>
                    <span className="performance-segmented__live" aria-hidden="true" /> Today live
                  </button>
                  <button type="button" className={filters.source === "historical" ? "is-active" : ""} onClick={() => patchFilters({ source: "historical" })}>Historical</button>
                </div>
              </fieldset>

              <fieldset className="performance-filter-group performance-filter-group--aggregation">
                <legend>Outlier view</legend>
                <div className="performance-segmented">
                  {(["raw", "p90", "p95", "p99"] as AggregationMode[]).map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      className={filters.aggregation === mode ? "is-active" : ""}
                      onClick={() => patchFilters({ aggregation: mode })}
                      title={AGGREGATION_LABELS[mode]}
                    >
                      {mode.toUpperCase()}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="performance-filter-group">
                <legend>UTC time window</legend>
                <div className="performance-time-range">
                  <label><span>From</span><input id="perf-from-time" type="time" step={1} value={filters.fromTime} onChange={(e) => patchFilters({ fromTime: e.target.value })} /></label>
                  <span aria-hidden="true">→</span>
                  <label><span>To</span><input id="perf-to-time" type="time" step={1} value={filters.toTime} onChange={(e) => patchFilters({ toTime: e.target.value })} /></label>
                </div>
              </fieldset>

              {filters.source === "historical" && (
                <fieldset className="performance-filter-group performance-filter-group--dates">
                  <legend>Historical range</legend>
                  <div className="performance-time-range">
                    <label><span>From</span><input id="perf-from" type="date" max={todayIso()} value={filters.fromDate} onChange={(e) => patchFilters({ fromDate: e.target.value })} /></label>
                    <span aria-hidden="true">→</span>
                    <label><span>To</span><input id="perf-to" type="date" max={todayIso()} value={filters.toDate} onChange={(e) => patchFilters({ toDate: e.target.value })} /></label>
                  </div>
                </fieldset>
              )}
            </div>

            <div className="performance-filter-panel__axes">
              <MultiSelectChecklist variant="chips" label="Markets" options={marketOptions} selected={filters.marketServiceCodes} onChange={(v) => patchFilters({ marketServiceCodes: v })} />
              <MultiSelectChecklist variant="chips" label="Hubs" options={hubOptions} selected={filters.hubServiceCodes} onChange={(v) => patchFilters({ hubServiceCodes: v })} />
              <MultiSelectChecklist variant="chips" label="Operations" options={msgTypeOptions} selected={filters.msgTypes} onChange={(v) => patchFilters({ msgTypes: v })} />
            </div>
          </div>
        )}
      </section>

      <div className="performance-active-scope" aria-label="Active performance scope">
        <span className="performance-active-scope__label">Showing</span>
        <span>{filters.source === "today" ? "Live today" : "Archive"}</span>
        <span>{filters.aggregation.toUpperCase()}</span>
        <span>{filters.msgTypes.join(", ") || "No operations"}</span>
        <span>{filters.fromTime || "00:00:00"} — {filters.toTime || "23:59:59"} UTC</span>
        {bundle && bundle.businessDates.length > 0 && <span className="mono">{bundle.businessDates.length === 1 ? bundle.businessDates[0] : `${bundle.businessDates[0]} → ${bundle.businessDates[bundle.businessDates.length - 1]}`}</span>}
      </div>

      {bundle?.investigation && <p className="performance-sample-note">{formatNumber(bundle.investigation.evaluatedSamples)} evaluated samples · {formatNumber(bundle.investigation.validSamples)} valid RTT samples · {formatNumber(bundle.investigation.invalidSamples)} excluded from slowest ranking · Chart times: Cairo · Filter times: UTC</p>}
      <ActiveFilterSummary filters={describeActiveFilters({markets:filters.marketServiceCodes.length===marketOptions.length?'':filters.marketServiceCodes.join(', ')||'None selected',hubs:filters.hubServiceCodes.length===hubOptions.length?'':filters.hubServiceCodes.join(', ')||'None selected',messages:filters.msgTypes.length===msgTypeOptions.length?'':filters.msgTypes.join(', ')||'None selected'},{markets:'Markets',hubs:'Hubs',messages:'Operations'})} onReset={resetFilters}/>
      <div className="performance-content">

          {activeIsError && (
            <ErrorBanner
              message={activeError instanceof ApiError ? activeError.message : "Failed to load performance data."}
              onRetry={() => void handleForceRefresh()}
            />
          )}

          {hasUsableSelection && activeIsPending && <LoadingSkeleton variant="block" />}

          {bundle && bundle.summary.totalOrders > 0 && bundle.opsSeries.length <= 1 && (
            <div className="performance-data-note" role="status">
              <strong>Live DMAstream data received</strong>
              <span>Only one performance sample is available in this selection, so the charts show a point until more messages arrive.</span>
            </div>
          )}

          {bundle && (
            <section className="performance-metrics" aria-label="Key performance indicators">
              <PerformanceMetric
                label="Orders processed"
                value={formatNumber(bundle.summary.totalOrders)}
                detail="In the selected window"
                emphasis
                icon="orders"
              />
              <PerformanceMetric
                label="Peak throughput"
                value={`${formatNumber(bundle.summary.maxOps)} /s`}
                detail={`Average ${formatNumber(bundle.summary.avgOps)} orders/sec`}
                icon="speed"
              />
              <PerformanceMetric
                label="Average total latency"
                value={bundle.overallSummary ? formatMsCompact(bundle.overallSummary.avgTotalRoundTripMs) : "—"}
                detail={bundle.overallSummary ? `Range ${formatMsCompact(bundle.overallSummary.minTotalRoundTripMs)} – ${formatMsCompact(bundle.overallSummary.maxTotalRoundTripMs)}` : "No latency samples"}
                icon="latency"
              />
              <PerformanceMetric
                label="Average market latency"
                value={bundle.overallSummary ? formatMsCompact(bundle.overallSummary.avgMarketRoundTripMs) : "—"}
                detail="Across selected markets"
                icon="market"
              />
              <PerformanceMetric
                label="Average system latency"
                value={bundle.overallSummary ? formatMsCompact(bundle.overallSummary.avgSystemRoundTripMs) : "—"}
                detail="Internal processing time"
                icon="system"
              />
            </section>
          )}



          {bundle && (
            <>
              <TabPanel tabKey="overview" active={activeTab}>
                <div className="performance-section-heading performance-section-heading--charts">
                  <div>
                    <span>Live signals</span>
                    <h2>Throughput and latency over time</h2>
                  </div>
                </div>

                <div className="performance-chart-grid">
                  <section className="performance-chart-card">
                    <header className="performance-chart-card__header">
                      <div>
                        <span className="performance-chart-card__eyebrow">Execution velocity</span>
                        <h3>Orders per second</h3>
                      </div>
                      <div className="chart-toolbar__zoom-controls">
                        <button type="button" className="btn btn--sm" onClick={zoomIn} disabled={fullOpsSeries.length < 20}>Zoom in</button>
                        <button type="button" className="btn btn--sm" onClick={zoomOut} disabled={!isZoomed}>Zoom out</button>
                        <button type="button" className="btn btn--sm" onClick={resetZoom} disabled={!isZoomed}>Reset</button>
                      </div>
                    </header>
                    {fullOpsSeries.length === 0 ? (
                      <EmptyState message="No orders-per-second series for this selection." />
                    ) : (
                      <LineChart
                        series={[{ name: "Orders / sec", color: "#079669", points: visibleOpsSeries.map((p) => p.ops) }]}
                        labels={visibleOpsSeries.map((p) => formatCairoTime(p.secondUtc))}
                        thresholds={opsThresholds}
                        onZoomSelect={handleZoomSelect}
                        onResetZoom={resetZoom}
                        isZoomed={isZoomed}
                      />
                    )}
                  </section>

                  <section className="performance-chart-card performance-chart-card--latency">
                    <header className="performance-chart-card__header">
                      <div>
                        <span className="performance-chart-card__eyebrow">Round-trip monitor</span>
                        <h3>Average latency</h3>
                      </div>
                      {bundle.overallSummary && <span className="performance-chart-card__metric mono">{formatMsCompact(bundle.overallSummary.avgTotalRoundTripMs)} avg</span>}
                    </header>
                    {filters.source === "historical" ? (
                      <EmptyState title="Intraday view" message="Choose Today live for minute-level latency, or open Daily trend for archive data." />
                    ) : bundle.rttSeries.length === 0 ? (
                      <EmptyState message="No latency series for this selection." />
                    ) : (
                      <LineChart
                        series={[{ name: "Total RTT", color: "#009e9c", points: bundle.rttSeries.map(point => point.avgTotalRoundTripMs) }, ...(bundle.rttSeries.every(point=>point.avgMarketRoundTripMs!==undefined && point.avgSystemRoundTripMs!==undefined) ? [{name:"Market RTT",color:"#3979d8",points:bundle.rttSeries.map(point=>point.avgMarketRoundTripMs!)},{name:"System RTT",color:"#8956cb",points:bundle.rttSeries.map(point=>point.avgSystemRoundTripMs!)}] : [])]}
                        labels={bundle.rttSeries.map((point) => formatCairoTime(point.minuteUtc))}
                        formatYTick={(value) => formatMsCompact(value)}
                        formatTooltipValue={(value) => formatMs(value)}
                      />
                    )}
                  </section>
                </div>

                <section className="performance-market-matrix"><h2>Market performance</h2><DataTable columns={marketSummaryColumns} rows={bundle.marketSummary} getRowId={row=>row.marketServiceCode} caption="Market latency and order volume" /></section>
                <div className="performance-investigation-grid"><section><h2>Hub performance</h2><DataTable columns={hubSummaryColumns} rows={bundle.hubSummary} getRowId={row=>row.hubServiceCode} caption="Hub latency and order volume" /></section><section><h2>Slowest matched orders</h2><p className="performance-sample-note">Top 10 by total RTT across the filtered set, before outlier trimming.</p>{bundle.investigation?.slowestOrders.length ? <DataTable columns={slowColumns} rows={bundle.investigation.slowestOrders} getRowId={performanceRowKey} caption="Slowest valid matched orders" /> : <EmptyState message="No valid matched latency samples are available." />}</section></div>
                {inspected && <section className="performance-selected-order" aria-label="Selected latency sample"><header><strong>Order #{inspected.orderId} · {inspected.b2bClOrdId}</strong><button type="button" className="btn btn--ghost" onClick={()=>{setSearchDraft(inspected.b2bClOrdId);patchFilters({search:inspected.b2bClOrdId,businessDate:inspected.timestampUtc.slice(0,10)});setActiveTab('messages');}}>Raw messages ↗</button></header><div><span>{inspected.marketServiceCode} · {inspected.hubServiceCode}</span><span>Observed {formatCairoDateTime(inspected.timestampUtc)}</span><strong>Total {formatMs(inspected.totalRoundTripMs)}</strong><strong>Market {formatMs(inspected.marketRoundTripMs)}</strong><strong>System {formatMs(inspected.systemRoundTripMs)}</strong></div><p>Matched RTT measurements. Individual client/market send and receive timestamps are not supplied by this query.</p></section>}
                <section className="performance-extra-breakdown" aria-label="Average latency breakdown">
                <div className="performance-section-heading">
                  <div>
                    <span>Average latency breakdown</span>
                    <h2>Every market and hub, immediately visible</h2>
                    <p>Values respond instantly to the markets, hubs, time window, and outlier mode selected above.</p>
                  </div>
                  <span className="performance-section-heading__badge"><i aria-hidden="true" /> Live calculation</span>
                </div>

                <div className="latency-breakdown-grid">
                  <LatencyBreakdown
                    eyebrow="Market services"
                    title="Average by market"
                    rows={bundle.marketSummary.map((row) => ({ code: row.marketServiceCode, average: row.avgTotalRoundTripMs, orders: row.totalOrders }))}
                  />
                  <LatencyBreakdown
                    eyebrow="Inbound services"
                    title="Average by hub"
                    rows={bundle.hubSummary.map((row) => ({ code: row.hubServiceCode, average: row.avgTotalRoundTripMs, orders: row.totalOrders }))}
                  />
                </div>

                </section>
                <div className="performance-volume-grid">
                  <section>
                    <div className="performance-mini-heading"><span>Volume</span><h3>Orders by market</h3></div>
                    {bundle.marketSummary.length === 0 ? (
                      <EmptyState message="No per-market data for this selection." />
                    ) : (
                      <RankedTable
                        rows={[...bundle.marketSummary].sort((a, b) => b.totalOrders - a.totalOrders)}
                        getRowId={(r) => r.marketServiceCode}
                        getLabel={(r) => r.marketServiceCode}
                        getValue={(r) => r.totalOrders}
                        getColor={(r) => colorForMarket(r.marketServiceCode, "market.maxTotalRoundTripMs")}
                        formatValue={formatNumber}
                        caption="Orders by market"
                      />
                    )}
                  </section>
                  <section>
                    <div className="performance-mini-heading"><span>Volume</span><h3>Orders by hub</h3></div>
                    {bundle.perHubSeries.length === 0 ? (
                      <EmptyState message="No per-hub data for this selection." />
                    ) : (
                      <RankedTable
                        rows={[...bundle.perHubSeries]
                          .map((hub) => ({ hubServiceCode: hub.hubServiceCode, totalOrders: hub.series.reduce((sum, point) => sum + point.ops, 0) }))
                          .sort((a, b) => b.totalOrders - a.totalOrders)}
                        getRowId={(row) => row.hubServiceCode}
                        getLabel={(row) => row.hubServiceCode}
                        getValue={(row) => row.totalOrders}
                        formatValue={formatNumber}
                        caption="Orders by hub"
                      />
                    )}
                  </section>
                </div>
              </TabPanel>

              <TabPanel tabKey="round-trip" active={activeTab}>
                <h2 className="section-title">Avg total RTT over time</h2>
                {filters.source === "historical" ? (
                  <EmptyState
                    title="Today only"
                    message="The intraday time chart is only available for Today — switch to the Daily trend tab for a multi-day view."
                  />
                ) : bundle.rttSeries.length === 0 ? (
                  <EmptyState message="No round-trip data for this selection." />
                ) : (
                  <div className="card" style={{ marginBottom: 20 }}>
                    <LineChart
                        series={[{ name: "Avg total RTT", color: "#079669", points: bundle.rttSeries.map((p) => p.avgTotalRoundTripMs) }]}
                      labels={bundle.rttSeries.map((p) => formatCairoTime(p.minuteUtc))}
                      formatYTick={(v) => formatMs(v)}
                      formatTooltipValue={(v) => formatMs(v)}
                    />
                  </div>
                )}
                <div className="grid-2">
                  <div>
                    <h2 className="section-title">By market</h2>
                    {bundle.marketSummary.length === 0 ? (
                      <EmptyState message="No round-trip data for this selection." />
                    ) : (
                      <DataTable caption="Round-trip summary by market" getRowId={(r) => r.marketServiceCode} rows={bundle.marketSummary} columns={marketSummaryColumns} />
                    )}
                  </div>
                  <div>
                    <h2 className="section-title">By hub</h2>
                    {bundle.hubSummary.length === 0 ? (
                      <EmptyState message="No round-trip data for this selection." />
                    ) : (
                      <DataTable caption="Round-trip summary by hub" getRowId={(r) => r.hubServiceCode} rows={bundle.hubSummary} columns={hubSummaryColumns} />
                    )}
                  </div>
                </div>
              </TabPanel>

              <TabPanel tabKey="daily-trend" active={activeTab}>
                {filters.source !== "historical" ? (
                  <EmptyState title="Historical only" message="Switch Source to Historical to see the multi-day trend rollup." />
                ) : bundle.dailyTrend.length === 0 ? (
                  <EmptyState message="No daily trend history for the selected range." />
                ) : (
                  <>
                    <div className="card">
                      <LineChart
                        series={[
                          { name: "Avg total RTT (ms)", color: "#079669", points: bundle.dailyTrend.map((p) => p.avgTotalRoundTripMs) },
                          { name: "Max total RTT (ms)", color: "#e2574c", points: bundle.dailyTrend.map((p) => p.maxTotalRoundTripMs) },
                        ]}
                        labels={bundle.dailyTrend.map((p) => p.businessDate)}
                      />
                    </div>
                    <DataTable caption="Daily round-trip trend" getRowId={(r) => r.businessDate} rows={bundle.dailyTrend} columns={dailyTrendColumns} />
                  </>
                )}
              </TabPanel>

              <TabPanel tabKey="messages" active={activeTab}>
                <form
                  className="toolbar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    patchFilters({ search: searchDraft });
                  }}
                >
                  {filters.source === "historical" && (
                    <div className="field toolbar__field">
                      <label className="field__label" htmlFor="perf-business-date">Message day</label>
                      <PortalSelect id="perf-business-date" value={filters.businessDate} onChange={(e) => patchFilters({ businessDate: e.target.value })}>
                        {historicalDates.map((date) => <option key={date} value={date}>{date}</option>)}
                      </PortalSelect>
                    </div>
                  )}
                  <div className="field toolbar__field" style={{ minWidth: 220 }}>
                    <label className="field__label" htmlFor="perf-msg-search">Search (ClOrdID / order ID)</label>
                    <input
                      id="perf-msg-search"
                      value={searchDraft}
                      onChange={(e) => setSearchDraft(e.target.value)}
                      onBlur={() => patchFilters({ search: searchDraft })}
                    />
                  </div>
                  <span className="instant-search-hint">Updates as you type</span>
                  <button type="button" className="btn" onClick={() => void handleExport()} disabled={isExporting}>
                    {isExporting ? "Exporting…" : "Export CSV"}
                  </button>
                </form>

                {exportError && <ErrorBanner message={exportError} />}

                {filters.source === "historical" && !filters.businessDate && (
                  <EmptyState title="Pick a day" message="Choose a raw-messages day in the filter panel to load historical messages." />
                )}

                {messagesQuery.isError && (
                  <ErrorBanner
                    message={messagesQuery.error instanceof ApiError ? messagesQuery.error.message : "Failed to load raw messages."}
                    onRetry={() => void messagesQuery.refetch()}
                  />
                )}

                {messagesQuery.isPending && messagesQuery.fetchStatus !== "idle" && <LoadingSkeleton rows={10} />}

                {!messagesQuery.isPending && !messagesQuery.isError && messageRows.length === 0 && messagesQuery.fetchStatus !== "idle" && (
                  <EmptyState message="No messages match the current filters." />
                )}

                {messageRows.length > 0 && (
                  <>
                    <DataTable columns={MESSAGE_COLUMNS} rows={messageRows} remoteRows={{key:[messagesParams,messagesQuery.dataUpdatedAt],load:async signal=>{
                      const results=messageRows.slice();
                      let last=messagesQuery.data?.pages.at(-1);
                      const seen=new Set();
                      while(last?.hasMore&&last.nextCursor){
                        if(seen.has(last.nextCursor))throw new Error("Repeated cursor");
                        seen.add(last.nextCursor);
                        last=await fetchPerformanceMessages({...messagesParams,cursorOrderId:last.nextCursor},signal);
                        results.push(...last.data);
                      }
                      return results;
                    }}} getRowId={(r) => String(r.orderId)} caption="Raw DMA performance messages" />
                    {messagesQuery.hasNextPage && (
                      <div className="pagination-footer">
                        <button
                          type="button"
                          className="btn"
                          disabled={messagesQuery.isFetchingNextPage}
                          onClick={() => void messagesQuery.fetchNextPage()}
                        >
                          {messagesQuery.isFetchingNextPage ? "Loading…" : "Load more"}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </TabPanel>
            </>
          )}

          {!hasUsableSelection && (
            <EmptyState title="Nothing selected" message="Select at least one market and one hub in the filter panel to load data." />
          )}

          {hasUsableSelection && !activeIsPending && !activeIsError && !bundle && (
            <EmptyState message="No performance data available for the selected filters." />
          )}
      </div>
    </div>
  );
}
