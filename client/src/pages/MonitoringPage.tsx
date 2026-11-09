import {PortalSelect} from '../components/PortalSelect';
import {ApiMonitorCards} from '../components/ApiMonitorCards';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import {ApiRejectedOrdersCard} from '../components/ApiRejectedOrdersCard';
import { SearchField } from "../components/SearchField";
import { CompactCardResults } from "../components/CompactCardResults";
import { DataFreshness } from "../components/DataFreshness";
import { inUtcWindow } from "../lib/dataFreshness";
import { isRejectionCard, MonitoringCardTable } from "../components/MonitoringCardTable";
import { rejectionBroker, rejectionSecurity, rejectionValue } from "../lib/rejectionOrders";
import { emptyRejectionFilters, matchesRejection, newestRows, rowTime } from "../lib/monitoringView";
import { MonitoringColumnEditor, MonitoringRejectionFilters, useMonitoringColumns } from "../components/MonitoringViewControls";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { refreshAllMonitoringCards, refreshMonitoringCard } from "../api/screens/monitoring";
import { fetchUserSettings, updateUserSettings } from "../api/screens/userSettings";
import { queryKeys } from "../api/queryKeys";
import type { MonitoringAlertEvent, MonitoringCardSnapshot, MonitoringSeverity } from "../api/types";
import { Badge, type BadgeTone } from "../components/Badge";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ScreenHeader } from "../components/ScreenHeader";
import { useAuth } from "../context/AuthContext";
import { useMonitoringAlerts } from "../context/MonitoringAlertsContext";

type CardStateFilter = "all" | "alerting" | "healthy" | "muted" | "error";

function severityTone(severity: MonitoringSeverity): BadgeTone {
  if (severity === "critical") return "bad";
  if (severity === "warning") return "warn";
  return "info";
}


function monitorStatus(card: MonitoringCardSnapshot): string {
  if (!card.monitoringEnabled) return "Monitoring paused";
  const clock = new Date().toISOString().slice(11,16);
  const within = card.activeFromUtc <= card.activeToUtc
    ? clock >= card.activeFromUtc && clock <= card.activeToUtc
    : clock >= card.activeFromUtc || clock <= card.activeToUtc;
  if (!within) return "Outside active hours";
  if (card.updatedAtUtc && Date.now() - Date.parse(card.updatedAtUtc) > Math.max(card.refreshSeconds * 3000, 60000)) return "Check overdue — query may be delayed";
  return `Monitoring on · every ${card.refreshSeconds}s`;
}

function newestEvent(events: readonly MonitoringAlertEvent[]): MonitoringAlertEvent | undefined {
  return [...events].sort((left, right) => right.createdAtUtc.localeCompare(left.createdAtUtc))[0];
}

export function MonitoringPage() {
  const brokerDirectory=useBrokerIdentities();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { cards, events, pendingEvents, isLoading, pollingError, desktopPermission, requestDesktopPermission, acknowledge, mute } = useMonitoringAlerts();
  const [rejectionFilters, setRejectionFilters] = useState({ ...emptyRejectionFilters });
  const allRows = useMemo(()=>cards.flatMap(card => card.rows),[cards]);
  const allColumns = useMemo(()=>[...new Set(cards.flatMap(card => card.columns))],[cards]);
  const columnView = useMonitoringColumns(allColumns, user?.id, 'all');
  const [arranging,setArranging] = useState(false);
  const [orders,setOrders] = useState<Record<string,string[]>>({});
  const orderKey = `dma-monitor-card-order:${user?.id ?? 'anonymous'}`;
  const cardOrder = useMemo(()=>orders[orderKey] ?? [],[orders,orderKey]);
  useEffect(()=>{try{const saved:unknown=JSON.parse(localStorage.getItem(orderKey)??'[]');if(Array.isArray(saved)&&saved.every(id=>typeof id==='string'))setOrders(current=>({...current,[orderKey]:saved}));}catch{/* Optional browser preference. */}},[orderKey]);
  const persistOrder = (next:string[]) => {setOrders(current=>({...current,[orderKey]:next}));try{localStorage.setItem(orderKey,JSON.stringify(next));}catch{/* Keep this session's order. */}};
  const moveCard = (id:string,before:string) => {
    const next = [...cardOrder.filter(key=>cards.some(card=>card.id===key)),...cards.map(card=>card.id).filter(key=>!cardOrder.includes(key))].filter(key=>key!==id);
    next.splice(Math.max(0,next.indexOf(before)),0,id);persistOrder(next);
  };
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState<MonitoringSeverity | "all">("all");
  const [stateFilter, setStateFilter] = useState<CardStateFilter>("all");
  const [compact, setCompact] = useState(() => {
    try { return localStorage.getItem("dma-portal.monitoring.layout") === "compact"; }
    catch { return false; }
  });
  const changeLayout = (next: boolean) => {
    setCompact(next);
    try { localStorage.setItem("dma-portal.monitoring.layout", next ? "compact" : "expanded"); }
    catch { /* Layout preferences are optional. */ }
  };
  const settingsReadyRef = useRef(false);
  const savedResultFiltersRef = useRef<Awaited<ReturnType<typeof fetchUserSettings>>["data"][number]["monitoringView"]["resultFilters"]>([]);
  const isAdmin = user?.role === "admin";

  const settingsQuery = useQuery({
    queryKey: queryKeys.userSettings(user?.id),
    queryFn: ({ signal }) => fetchUserSettings(signal),
    enabled: Boolean(user),
    staleTime: 5_000,
  });
  const settingsMutation = useMutation({ mutationFn: updateUserSettings });
  const saveUserSettings = settingsMutation.mutate;

  useEffect(() => {
    const saved = settingsQuery.data?.data[0]?.monitoringView;
    if (!saved) return;
    setSearch(saved.search);
    setSeverity(saved.severity);
    setStateFilter(saved.state);
    savedResultFiltersRef.current = saved.resultFilters;
    settingsReadyRef.current = true;
  }, [settingsQuery.data]);

  useEffect(() => {
    if (!settingsReadyRef.current) return;
    const timeout = window.setTimeout(() => {
      saveUserSettings({
        monitoringView: { search, severity, state: stateFilter, resultFilters: savedResultFiltersRef.current },
      });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [saveUserSettings, search, severity, stateFilter]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringCards() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringEvents() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringAdminCards() }),
    ]);
  };
  const refreshMutation = useMutation({ mutationFn: refreshAllMonitoringCards, onSuccess: invalidate });

  const cardRefresh = useMutation({ mutationFn: refreshMonitoringCard, onSuccess: invalidate });

  const eventsByCard = useMemo(() => {
    const grouped = new Map<string, MonitoringAlertEvent[]>();
    for (const event of pendingEvents) grouped.set(event.cardId, [...(grouped.get(event.cardId) ?? []), event]);
    return grouped;
  }, [pendingEvents]);

  const filteredCards = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase();
    return cards
      .filter((card) => {
        const muted = Boolean(card.muteNext || (card.mutedUntilUtc && Date.parse(card.mutedUntilUtc) > Date.now()));
        const matchesState = stateFilter === "all"
          || (stateFilter === "alerting" && card.effectiveRowCount > 0 && !card.error)
          || (stateFilter === "healthy" && card.effectiveRowCount === 0 && !card.error && !muted)
          || (stateFilter === "muted" && muted)
          || (stateFilter === "error" && Boolean(card.error));
        return (!normalized || card.title.toLocaleLowerCase().includes(normalized) || card.id.includes(normalized))
          && (severity === "all" || card.severity === severity)
          && matchesState
          && (!Object.values(rejectionFilters).some(Boolean) || card.rows.some(row => matchesRejection(row, rejectionFilters,brokerDirectory.matches)));
      })
      .sort((left, right) => {
        const leftOrder=cardOrder.indexOf(left.id),rightOrder=cardOrder.indexOf(right.id);
        if(leftOrder>=0||rightOrder>=0)return (leftOrder<0?Infinity:leftOrder)-(rightOrder<0?Infinity:rightOrder);
        const latest = (card: MonitoringCardSnapshot) => Math.max(
          ...events.filter(event => event.cardId === card.id).map(event => Date.parse(event.createdAtUtc)),
          ...card.rows.map(row => rowTime(row) ?? -Infinity),
          Date.parse(card.importedAtUtc) || 0,
        );
        return latest(right) - latest(left) || Number(right.pendingAlertCount > 0) - Number(left.pendingAlertCount > 0) || left.title.localeCompare(right.title);
      });
  }, [cards, events, search, severity, stateFilter, rejectionFilters, cardOrder,brokerDirectory]);

  const latestUpdate = cards.map((card) => card.updatedAtUtc).filter((value): value is string => Boolean(value)).sort().at(-1);
  const detailPath = (cardId: string, eventId?: string) => {
    const params = new URLSearchParams();
    if (eventId) params.set('event', eventId);
    for (const [key, value] of Object.entries(rejectionFilters)) if (value) params.set(`filter_${key}`, value);
    return `/monitoring/${encodeURIComponent(cardId)}${params.size ? `?${params}` : ''}`;
  };
  const alertingCards = cards.filter((card) => card.effectiveRowCount > 0 && !card.error).length;
  const criticalCards = cards.filter((card) => card.severity === "critical" && card.effectiveRowCount > 0 && !card.error).length;

  return (
    <div className={pendingEvents.length > 0 ? `monitor-page monitor-page--alerting${compact?" monitor-page--compact":""}` : `monitor-page${compact?" monitor-page--compact":""}`}>
      <ScreenHeader title="Monitoring cards" lastUpdatedUtc={latestUpdate} isRefreshing={refreshMutation.isPending} onRefresh={() => refreshMutation.mutate()}>
        <div className="monitor-header-actions">
          <Badge tone={pendingEvents.length > 0 ? "bad" : "good"}>{pendingEvents.length > 0 ? `${pendingEvents.length} alerts need action` : "No new alerts"}</Badge>
          <button type="button" className="btn btn--ghost" onClick={() => void requestDesktopPermission()}>
            {desktopPermission === "granted" ? "Windows notifications on" : "Enable Windows notifications"}
          </button>
        </div>
      </ScreenHeader>

      <section className="monitor-inbox-summary" aria-label="Alert summary">
        <div><strong>{pendingEvents.length}</strong><span>New alerts</span></div>
        <div><strong>{alertingCards}</strong><span>Cards with results</span></div>
        <div><strong>{criticalCards}</strong><span>Critical cards</span></div>
        <div><strong>{cards.length}</strong><span>Cards watched</span></div>
      </section>

      <section className="monitor-api-section" aria-label="API monitoring"><h2>API monitoring</h2><p>Additional API-backed cards use the same live monitoring experience.</p><div className="monitor-api-grid"><ApiMonitorCards/></div></section>

      {!compact&&<MonitoringColumnEditor view={columnView} />}
      <p className="monitor-live-status" role="status">{pollingError ? "Updates disconnected — retrying automatically" : "Live alert checks every 4 seconds"} · {cards.filter(card => card.monitoringEnabled).length}/{cards.length} monitors enabled · Card schedules use UTC</p>
      {pollingError && <ErrorBanner message="Automatic alert updates are disconnected. Reconnecting automatically; displayed results may be stale." />}
      {(refreshMutation.isError || cardRefresh.isError || settingsQuery.isError || settingsMutation.isError) && <ErrorBanner message="The alert inbox could not be fully synchronized. The latest loaded alerts are still shown." />}
      {isLoading && cards.length === 0 && <LoadingSkeleton rows={4} />}
      {!isLoading && cards.length === 0 && <EmptyState message="No database monitoring cards are visible. An administrator can import cards from Access Control." />}
      {cards.length > 0 && filteredCards.length === 0 && <EmptyState message="No cards match these alert filters." />}

      <div className="monitor-layout-toolbar"><span>{filteredCards.length} of {cards.length} cards</span><SearchField label="Search monitoring cards" placeholder="Search cards…" value={search} onChange={setSearch}/>      <details className="monitor-filter-disclosure"><summary className="btn btn--secondary">More filters</summary><section className="monitor-inbox-toolbar" aria-label="Alert filters">
        <div className="monitor-inbox-toolbar__title"><span>Cards</span><strong>{filteredCards.length} shown</strong></div>
        <label className="field"><span className="field__label">Priority</span><PortalSelect value={severity} onChange={(event) => setSeverity(event.target.value as MonitoringSeverity | "all")}><option value="all">All priorities</option><option value="critical">Critical</option><option value="warning">Warning</option><option value="info">Info</option></PortalSelect></label>
        <label className="field"><span className="field__label">Show</span><PortalSelect value={stateFilter} onChange={(event) => setStateFilter(event.target.value as CardStateFilter)}><option value="all">All cards</option><option value="alerting">Alerts only</option><option value="healthy">Clear only</option><option value="muted">Muted</option><option value="error">Query errors</option></PortalSelect></label>
        <button type="button" className="btn btn--ghost" disabled={!search && severity === "all" && stateFilter === "all"} onClick={() => { setSearch(""); setSeverity("all"); setStateFilter("all"); }}>Reset card filters</button>

        {isAdmin && <button type="button" className="btn btn--secondary" onClick={() => navigate("/access-control?section=monitoring")}>Manage notification rules</button>}
      </section>

      </details>
<button className="btn btn--secondary" aria-pressed={arranging} onClick={()=>setArranging(value=>!value)}>{arranging?"Done arranging":"Arrange cards"}</button>{arranging&&<><small>Drag cards or use arrows to reorder</small><button className="btn btn--ghost" onClick={()=>persistOrder([])}>Reset order</button></>}<div className="monitor-layout-switch" role="group" aria-label="Card layout"><button type="button" aria-pressed={compact} onClick={() => changeLayout(true)}>Compact</button><button type="button" aria-pressed={!compact} onClick={() => changeLayout(false)}>Expanded</button></div></div>
      <section className="monitor-primary-filters" aria-label="Rejection search filters"><div><span>REJECTION SEARCH</span><strong>Broker, security and side</strong></div><MonitoringRejectionFilters rows={allRows} filters={rejectionFilters} onChange={setRejectionFilters} embedded /></section>
      <section className={`monitor-alert-grid${compact ? " monitor-alert-grid--compact" : ""}`} aria-label="Monitoring cards">
        <ApiRejectedOrdersCard/>
        {filteredCards.map((card) => {
          const cardEvents = eventsByCard.get(card.id) ?? [];
          const event = newestEvent(cardEvents);
          const hasNewAlert = cardEvents.length > 0;
          const starred = cardEvents.some(event => event.priority === 'star');
          const active = card.effectiveRowCount > 0 && !card.error;
          const thresholdReached = active && card.effectiveRowCount >= card.threshold;
          const columns = columnView.visible.filter(column => card.columns.includes(column.key));
          const previewRows = newestRows(card.rows).filter(row => matchesRejection(row, rejectionFilters,brokerDirectory.matches));
          const newestRow=previewRows[0];
          const mutedToday = Boolean(card.mutedUntilUtc && Date.parse(card.mutedUntilUtc) > Date.now());
          return (
            <article key={card.id} onDragOver={event=>{if(arranging)event.preventDefault();}} onDrop={event=>{event.preventDefault();const id=event.dataTransfer.getData("text/plain");if(arranging&&cards.some(item=>item.id===id)&&id!==card.id)moveCard(id,card.id);}} className={`monitor-alert-card monitor-alert-card--${card.severity}${hasNewAlert ? " monitor-alert-card--active monitor-alert-card--new" : " monitor-alert-card--acknowledged"}${starred ? " monitor-alert-card--star" : ""}`}>
              {arranging&&<div className="monitor-card-arrange"><span draggable onDragStart={event=>event.dataTransfer.setData('text/plain',card.id)} title="Drag to reorder">⠿ Drag card</span>{[-1,1].map(direction=><button key={direction} className="btn btn--ghost" aria-label={`Move ${card.title} ${direction<0?'earlier':'later'}`} disabled={filteredCards.indexOf(card)+direction<0||filteredCards.indexOf(card)+direction>=filteredCards.length} onClick={()=>{const adjacent=filteredCards[filteredCards.indexOf(card)+direction];if(direction<0)moveCard(card.id,adjacent.id);else moveCard(adjacent.id,card.id);}}>{direction<0?'←':'→'}</button>)}</div>}
              <div
                className="monitor-alert-card__open"
                role="link"
                tabIndex={0}
                aria-label={`Open ${card.title} details`}
                onClick={() => navigate(detailPath(card.id, event?.id))}
                onKeyDown={(keyEvent) => { if (keyEvent.target === keyEvent.currentTarget && (keyEvent.key === "Enter" || keyEvent.key === " ")) { keyEvent.preventDefault(); navigate(detailPath(card.id, event?.id)); } }}
              >
                <span className="monitor-alert-card__stripe" />
                <span className="monitor-alert-card__top"><small>CARD {card.id}</small><Badge tone={starred ? "bad" : severityTone(card.severity)}>{starred ? "★ Star order" : card.severity}</Badge></span>
                <strong className="monitor-alert-card__title">{card.title}</strong>
                {newestRow&&isRejectionCard(card)&&<span className="monitor-alert-card__identity"><span><small>Broker</small><b>{brokerDirectory.label(rejectionBroker(newestRow))||'—'}</b></span><span><small>Bloomberg</small><b>{rejectionSecurity(newestRow)||'—'}</b></span><span><small>Side</small><b>{rejectionValue(newestRow,['side','buyorsell','direction','tag54'])||'—'}</b></span><span><small>Latest rejection</small><b>{rejectionValue(newestRow,['rejectionreason','rejectreason','reason','tag58'])||'—'}</b></span></span>}
                <small className="monitor-card-schedule">{monitorStatus(card)} · {card.activeFromUtc}–{card.activeToUtc} UTC</small>
                <span className={`monitor-alert-card__state${hasNewAlert || card.error ? " monitor-alert-card__state--alert" : ""}`}>
                  <b className="monitor-alert-card__count">{card.error ? "!" : card.effectiveRowCount.toLocaleString()}</b>
                  <span><strong>{card.error ? "Query error" : hasNewAlert ? "New values — acknowledge" : active ? thresholdReached ? "Acknowledged / baseline" : "Below threshold" : "Clear"}</strong><small>{hasNewAlert ? `${cardEvents.length} new alert${cardEvents.length === 1 ? "" : "s"}` : `threshold ${card.threshold}`}</small></span>
                </span>
                {card.error ? <p>{card.error}</p> : previewRows.length === 0 ? <p>No rows returned.</p> : compact ? <CompactCardResults card={card} rows={previewRows} userId={user?.id}/> : <MonitoringCardTable card={card} rows={previewRows} columns={columns} />}
                <span className="monitor-alert-card__meta"><span>{card.rowCount.toLocaleString()} rows</span><span>{mutedToday ? "Muted today" : <DataFreshness updatedAtUtc={card.lastSuccessfulAtUtc===undefined?card.updatedAtUtc:card.lastSuccessfulAtUtc} error={!!card.error||pollingError} enabled={card.monitoringEnabled} intervalMs={card.refreshSeconds*1000} withinWindow={inUtcWindow(card.activeFromUtc,card.activeToUtc)}/>}</span><b>Open details →</b></span>
              </div>
              <footer className="monitor-alert-card__actions">
                  <button type="button" className="btn btn--ghost" disabled={refreshMutation.isPending || cardRefresh.isPending} onClick={() => cardRefresh.mutate(card.id)}>Refresh</button>
                  {hasNewAlert && <button type="button" className="btn btn--primary" onClick={() => void acknowledge(card.id)}>Acknowledge</button>}
                  <button type="button" className="btn btn--ghost" onClick={() => void mute(card.id, "once")}>Mute once</button>
                  <button type="button" className="btn btn--ghost" onClick={() => void mute(card.id, mutedToday ? "unmute" : "today")}>{mutedToday ? "Unmute" : "Mute today"}</button>
                </footer>
            </article>
          );
        })}
      </section>
    </div>
  );
}
