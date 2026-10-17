import { DataFreshness } from "../components/DataFreshness";
import { inUtcWindow } from "../lib/dataFreshness";
import "../components/OperationsWorkspace.css";
import { emptyRejectionFilters, matchesRejection, newestRows } from "../lib/monitoringView";
import { MonitoringColumnEditor, MonitoringRejectionFilters, useMonitoringColumns } from "../components/MonitoringViewControls";
import { Link } from "react-router-dom";
import { fetchOrdersScope } from "../api/screens/orders";
import { rejectionOrdersPath } from "../lib/rejectionOrders";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import { fetchMonitoringCard, fetchMonitoringCardDetails, refreshMonitoringCard } from "../api/screens/monitoring";
import { queryKeys } from "../api/queryKeys";
import type { MonitoringAlertEvent, MonitoringSeverity } from "../api/types";
import { monitoringClientCode, monitoringRejectionReason } from "../lib/monitoringEvent";
import { Badge, type BadgeTone } from "../components/Badge";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { useAuth } from "../context/AuthContext";
import { useMonitoringAlerts } from "../context/MonitoringAlertsContext";

function severityTone(severity: MonitoringSeverity): BadgeTone {
  if (severity === "critical") return "bad";
  if (severity === "warning") return "warn";
  return "info";
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function clientMessage(cardTitle: string, severity: MonitoringSeverity, event: MonitoringAlertEvent | undefined, fallbackRow: Record<string, unknown> | undefined): string {
  const row = event?.rowPreview ?? fallbackRow;
  const details = row
    ? Object.entries(row).map(([column, value]) => `${column}: ${formatCell(value)}`).join("\n")
    : "No row details were returned.";
  return [
    `DMA alert: ${cardTitle}`,
    `Priority: ${severity}`,
    `Detected: ${event ? new Date(event.createdAtUtc).toLocaleString() : "Current result"}`,
    `Client code: ${event ? monitoringClientCode(event) : "Not returned"}`,
    `Rejection reason: ${event ? monitoringRejectionReason(event) : "Not returned"}`,
    `New rows: ${event?.newRowCount ?? 0}`,
    "",
    details,
  ].join("\n");
}

function csvCell(value: unknown): string {
  const text = formatCell(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function MonitoringCardDetailPage() {
  const { cardId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { cards, events, pendingEvents, isLoading, pollingError, acknowledge, mute } = useMonitoringAlerts();
  const [rejectionFilters, setRejectionFilters] = useState(() => Object.fromEntries(Object.keys(emptyRejectionFilters).map(key => [key, searchParams.get(`filter_${key}`) ?? ''])) as typeof emptyRejectionFilters);
  const ordersScope = useQuery({ queryKey: queryKeys.ordersScope({ source: "today" }), queryFn: ({ signal }) => fetchOrdersScope({ source: "today" }, signal) });
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const dashboardCard = cards.find((candidate) => candidate.id === cardId);
  const eventId = searchParams.get("event");
  const event = events.find((candidate) => candidate.id === eventId)
    ?? events.filter((candidate) => candidate.cardId === cardId).sort((left, right) => right.createdAtUtc.localeCompare(left.createdAtUtc))[0];

  const cardQuery = useQuery({
    queryKey: ["monitoring-card", cardId],
    queryFn: ({ signal }) => fetchMonitoringCard(cardId, signal),
    enabled: Boolean(cardId),
    staleTime: 2_000,
    refetchInterval: 4_000,
    refetchIntervalInBackground: true,
  });
  const card = cardQuery.data?.data[0] ?? dashboardCard;

  const detailsQuery = useQuery({
    queryKey: queryKeys.monitoringCardDetails(cardId),
    queryFn: ({ signal }) => fetchMonitoringCardDetails(cardId, signal),
    enabled: Boolean(card),
    staleTime: 5_000,
    refetchInterval: 4_000,
    refetchIntervalInBackground: true,
  });
  const refreshMutation = useMutation({
    mutationFn: () => refreshMonitoringCard(cardId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.monitoringCards() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.monitoringEvents() }),
        queryClient.invalidateQueries({ queryKey: ["monitoring-card", cardId] }),
        detailsQuery.refetch(),
      ]);
    },
  });

  const result = detailsQuery.data?.data[0];
  const columnView = useMonitoringColumns(result?.columns ?? [], user?.id, 'all');
  const columns = columnView.visible;
  const rows = useMemo(() => newestRows(result?.rows ?? []), [result?.rows]);
  const visibleRows = rows.filter(row => matchesRejection(row, rejectionFilters));
  const ordersPath = (row: Record<string, unknown>) => rejectionOrdersPath(row, ordersScope.data?.data[0]?.sides ?? []);
  const message = card ? clientMessage(card.title, card.severity, event, rows[0]) : "";

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  function downloadCsv() {
    if (!card || rows.length === 0) return;
    const csv = [columns.map(column => csvCell(column.label || column.key)).join(","), ...visibleRows.map((row) => columns.map((column) => csvCell(row[column.key])).join(","))].join("\r\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${card.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || `card-${card.id}`}-details.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if ((isLoading || cardQuery.isPending) && !card) return <LoadingSkeleton rows={5} />;
  if (cardQuery.isError && !card) return <ErrorBanner message={cardQuery.error instanceof ApiError ? cardQuery.error.message : "The monitoring card could not be loaded."} />;
  if (!card) return <EmptyState message="This monitoring card is not visible or no longer exists." />;

  const cardPendingEvents = pendingEvents.filter((candidate) => candidate.cardId === cardId);
  const pending = cardPendingEvents.length > 0;
  const newRows = cardPendingEvents.flatMap((candidate) => candidate.newRows ?? (candidate.rowPreview ? [candidate.rowPreview] : []));
  const isNewRow = (row: Record<string, unknown>) => newRows.some((newRow) => {
    const commonColumns = Object.keys(newRow).filter((column) => column in row);
    return commonColumns.length > 0 && commonColumns.every((column) => JSON.stringify(row[column]) === JSON.stringify(newRow[column]));
  });
  const mutedToday = Boolean(card.mutedUntilUtc && Date.parse(card.mutedUntilUtc) > Date.now());

  return (
    <div className="monitor-detail-page operations-workspace">
      <ScreenHeader title={card.title} lastUpdatedUtc={card.updatedAtUtc} isRefreshing={refreshMutation.isPending} onRefresh={() => refreshMutation.mutate()}>
        <div className="monitor-detail-page__header-actions">
          <button type="button" className="btn btn--ghost" onClick={() => navigate("/monitoring")}>← Alert inbox</button>
          <Badge tone={severityTone(card.severity)}>{card.severity}</Badge>
        </div>
      </ScreenHeader>

      {pollingError && <ErrorBanner message="Automatic alert updates are disconnected. Retrying; displayed alerts may be stale."/>}
      <DataFreshness updatedAtUtc={card.lastSuccessfulAtUtc===undefined?card.updatedAtUtc:card.lastSuccessfulAtUtc} error={!!card.error||pollingError} enabled={card.monitoringEnabled} intervalMs={card.refreshSeconds*1000} withinWindow={inUtcWindow(card.activeFromUtc,card.activeToUtc)}/>
      <div className="monitor-event-selector"><span>{card.monitoringEnabled?'Monitoring enabled':'Monitoring paused'} · every {card.refreshSeconds}s · Active {card.activeFromUtc}–{card.activeToUtc} UTC · Threshold {card.threshold}</span><label>Alert event<select aria-label="Select alert event" value={event?.id??''} onChange={e=>{const next=new URLSearchParams(searchParams);next.set('event',e.target.value);setSearchParams(next);}}>{!event&&<option value="">No events</option>}{events.filter(candidate=>candidate.cardId===cardId).sort((a,b)=>b.createdAtUtc.localeCompare(a.createdAtUtc)).map(candidate=><option key={candidate.id} value={candidate.id}>{new Date(candidate.createdAtUtc).toLocaleString()} · {candidate.newRowCount} rows · {candidate.acknowledgedAtUtc?'Acknowledged':'Pending'}</option>)}</select></label></div>
      <section className={`monitor-detail-alert${pending ? " monitor-detail-alert--active" : ""}`}>
        <div className="monitor-detail-alert__status"><span>{pending ? "Alert needs action" : "Latest card status"}</span><strong>{pending ? `${cardPendingEvents.length} unacknowledged alert${cardPendingEvents.length === 1 ? "" : "s"}` : "No pending alerts"}</strong><small>{event ? new Date(event.createdAtUtc).toLocaleString() : "No alert event selected"}</small></div>
        <dl>
          <div><dt>Client code</dt><dd>{event ? monitoringClientCode(event) : "Not returned"}</dd></div>
          <div><dt>Rejection reason</dt><dd>{event ? monitoringRejectionReason(event) : "Not returned"}</dd></div>
          <div><dt>New rows</dt><dd>{event?.newRowCount ?? card.newRowCount}</dd></div>
          <div><dt>Actionable now</dt><dd>{card.effectiveRowCount}</dd></div>
        </dl>
      </section>

      {cardPendingEvents.length > 0 && <section className="monitor-detail-actions" aria-label="Pending notifications">{cardPendingEvents.map((item) => <div key={item.id}><strong>{monitoringRejectionReason(item)}</strong><span>{new Date(item.createdAtUtc).toLocaleString()} · {item.acknowledgementMode === "individual" ? "Your acknowledgement required" : "Shared acknowledgement"}</span><button type="button" className="btn btn--secondary" onClick={() => void acknowledge(card.id, item.id)}>Acknowledge notification</button>{item.acknowledgements?.map((ack) => <small key={ack.userId}>{ack.displayName} acknowledged at {new Date(ack.atUtc).toLocaleString()}</small>)}</div>)}</section>}

      <section className="monitor-detail-actions" aria-label="Alert actions">
        <div><strong>Alert actions &amp; client brief</strong><span>Copy a ready message or download the filtered rows and selected columns.</span></div>
        <button type="button" className="btn btn--primary" onClick={() => void copyMessage()}>{copyState === "copied" ? "Message copied" : copyState === "failed" ? "Copy failed" : "Copy client message"}</button>
        <button type="button" className="btn btn--secondary" disabled={rows.length === 0} onClick={downloadCsv}>Download details</button>
        <button type="button" className="btn btn--ghost" onClick={()=>void mute(card.id,"once")}>Mute once</button>
        {pending && <button type="button" className="btn btn--primary" onClick={() => void acknowledge(card.id)}>Acknowledge all for this card</button>}
        <button type="button" className="btn btn--ghost" onClick={() => void mute(card.id, mutedToday ? "unmute" : "today")}>{mutedToday ? "Unmute" : "Mute today"}</button>
        {user?.role === "admin" && <button type="button" className="btn btn--ghost" onClick={() => navigate(`/access-control?monitorCardId=${encodeURIComponent(card.id)}`)}>Manage rules</button>}
      </section>

      <MonitoringRejectionFilters rows={rows} filters={rejectionFilters} onChange={setRejectionFilters} />
      <MonitoringColumnEditor view={columnView} />
      <p>{visibleRows.length} of {rows.length} rejections</p>
      <p>Open matching orders to compare all current statuses for the same broker, security and side. Check exchange responses and timestamps to confirm recovery.</p>
      {detailsQuery.isPending && <LoadingSkeleton rows={7} />}
      {detailsQuery.isError && <ErrorBanner message={detailsQuery.error instanceof ApiError ? detailsQuery.error.message : "The detailed query could not be loaded."} onRetry={() => void detailsQuery.refetch()} />}
      {result && visibleRows.length === 0 && <EmptyState message="No rejections match these filters." />}
      {result && visibleRows.length > 0 && (
        <section className="monitor-detail-result">
          <div className="monitor-detail-result__heading"><div><span>Detailed query</span><h2>Complete alert data</h2></div><p>{visibleRows.length.toLocaleString()} rows · {columns.length.toLocaleString()} columns{result.truncated ? " · first 200 rows" : ""}</p></div>
          <div className="monitor-card__data-scroll">
            <table className="data-table monitor-card__data-table">
              <thead><tr><th>Related orders</th>{columns.map((column) => <th key={column.key} style={{ minWidth: column.width, width: column.width, maxWidth: column.width }}>{column.label || column.key}</th>)}</tr></thead>
              <tbody>{visibleRows.map((row, index) => <tr key={`${card.id}-${index}`} className={isNewRow(row) ? "monitor-rejection--unacknowledged" : undefined}><td>{ordersPath(row) ? <Link className="btn btn--secondary" to={ordersPath(row)!}>View matching orders</Link> : <span title="The query must return B2B broker, security and side. Buy/Sell, B/S and FIX side values 1/2 are supported.">Missing broker, security or side</span>}</td>{columns.map((column) => <td key={column.key} style={{ minWidth: column.width, width: column.width, maxWidth: column.width }} title={formatCell(row[column.key])}>{formatCell(row[column.key])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      )}

      <details className="monitor-detail-query">
        <summary>Full SQL queries</summary>
        <div><span>Schedule query</span><pre>{card.scheduleQuery || "No schedule query was provided."}</pre></div>
        <div><span>Detailed query</span><pre>{card.detailedQuery || "No detailed query was provided."}</pre></div>
      </details>
    </div>
  );
}
