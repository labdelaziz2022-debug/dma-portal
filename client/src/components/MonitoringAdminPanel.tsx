import {PortalSelect} from './PortalSelect';
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import {
  fetchImportedMonitoringCards,
  fetchMonitoringCatalog,
  fetchMonitoringWhitelistCandidates,
  importMonitoringCards,
  removeMonitoringCard,
  updateMonitoringCard,
} from "../api/screens/monitoring";
import { queryKeys } from "../api/queryKeys";
import type {
  MonitoringCardSnapshot,
  MonitoringCardUpdate,
  MonitoringNotificationRule,
  MonitoringWhitelistRule,
} from "../api/types";
import { Badge } from "./Badge";
import { EmptyState } from "./EmptyState";
import { ErrorBanner } from "./ErrorBanner";
import { LoadingSkeleton } from "./LoadingSkeleton";

function editableCard(card: MonitoringCardSnapshot): MonitoringCardUpdate {
  return {
    displayMode: card.displayMode ?? 'auto',
    visible: card.visible,
    monitoringEnabled: card.monitoringEnabled,
    threshold: card.threshold,
    refreshSeconds: card.refreshSeconds,
    maxRows: card.maxRows,
    activeFromUtc: card.activeFromUtc,
    activeToUtc: card.activeToUtc,
    severity: card.severity,
    alertMode: card.alertMode,
    backgroundSound: card.backgroundSound,
    acknowledgementMode: card.acknowledgementMode ?? "shared",
    whitelist: card.whitelist,
    notificationRules: card.notificationRules ?? [],
  };
}

function groupedWhitelistRules(rules: readonly MonitoringWhitelistRule[]) {
  const groups = new Map<string, MonitoringWhitelistRule[]>();
  rules.forEach((rule, index) => {
    const key = rule.groupId?.trim() || `legacy-${index}`;
    groups.set(key, [...(groups.get(key) ?? []), rule]);
  });
  return [...groups.entries()].map(([id, conditions]) => ({ id, conditions }));
}

function RuleCombinationEditor({ cardId, rules, onChange, notification = false }: {
 cardId: string; rules: MonitoringNotificationRule[]; onChange: (rules: MonitoringNotificationRule[]) => void; notification?: boolean;
}) {
 const candidates = useQuery({ queryKey: queryKeys.monitoringWhitelist(cardId), queryFn: ({signal}) => fetchMonitoringWhitelistCandidates(cardId,signal), staleTime:10000 });
 const columns=candidates.data?.data[0]?.columns ?? [];
 const [column,setColumn]=useState(''); const [value,setValue]=useState('');
 const [match,setMatch]=useState<'equals'|'contains'>('equals');
 const [priority,setPriority]=useState<'standard'|'star'>('standard');
 const [draft,setDraft]=useState<MonitoringNotificationRule[]>([]);
 const listId=`rule-${notification?'notify':'mute'}-${cardId}`;
 const groups=groupedWhitelistRules(rules);
 function addCondition() { if(!column.trim()||!value.trim()) return;setDraft(current=>[...current,{column:column.trim(),value:value.trim(),match}]);setValue(''); }
 function saveGroup() { if(!draft.length) return; const groupId=`rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;onChange([...rules,...draft.map(rule=>({...rule,groupId,priority}))]);setDraft([]); }
 return <section className="monitor-rule-builder">
  <h3>{notification?'Notification combinations':'Mute combinations'}</h3>
  <p>Conditions within a combination use AND. Different combinations use OR. Type a field and value manually, or choose a returned value.</p>
  {notification && <label className="field"><span className="field__label">Notification style</span><PortalSelect value={priority} onChange={e=>setPriority(e.target.value as 'standard'|'star')}><option value="standard">Standard notification</option><option value="star">★ Star order — dark red, distinct sound, overrides mute</option></PortalSelect></label>}
  <div className="monitor-rule-controls">
   <label className="field"><span className="field__label">Column / field</span><input list={`${listId}-columns`} value={column} onChange={e=>setColumn(e.target.value)} placeholder="B2Broker, Security, RejectReason…" /><datalist id={`${listId}-columns`}>{columns.map(item=><option value={item.name} key={item.name} />)}</datalist></label>
   <label className="field"><span className="field__label">Match</span><PortalSelect value={match} onChange={e=>setMatch(e.target.value as 'equals'|'contains')}><option value="equals">Equals</option><option value="contains">Contains</option></PortalSelect></label>
   <label className="field"><span className="field__label">Value / keyword</span><input list={`${listId}-values`} value={value} onChange={e=>setValue(e.target.value)} placeholder="Type any value, including values not yet returned" /><datalist id={`${listId}-values`}>{columns.find(item=>item.name===column)?.values.map(item=><option value={item} key={item} />)}</datalist></label>
   <button type="button" className="btn btn--secondary" disabled={!column.trim()||!value.trim()} onClick={addCondition}>Add condition</button>
  </div>
  {candidates.isError && <p>Returned values could not be loaded. You can still type conditions manually.</p>}
  {!!draft.length && <div className="monitor-rule-draft"><strong>New combination</strong>{draft.map((rule,index)=><span key={index}>{index>0?' AND ':''}{rule.column} {rule.match} “{rule.value}” <button type="button" aria-label="Remove draft condition" onClick={()=>setDraft(current=>current.filter((_,i)=>i!==index))}>×</button></span>)}<button type="button" className="btn btn--primary" onClick={saveGroup}>Add combination</button></div>}
  <div className="monitor-rule-groups">{groups.map(group=><div key={group.id}><strong>{(group.conditions as MonitoringNotificationRule[]).some(rule=>rule.priority==='star')?'★ Star order':'Combination'}</strong><p>{group.conditions.map(rule=>`${rule.column} ${(rule as MonitoringNotificationRule).match??'equals'} “${rule.value}”`).join(' AND ')}</p><button type="button" className="btn btn--ghost" onClick={()=>onChange(rules.filter(rule=>!group.conditions.includes(rule)))}>Remove combination</button></div>)}</div>
  <small>Use “Save card” to apply configuration changes.</small>
 </section>;
}
function WhitelistEditor({cardId,rules,onChange}:{cardId:string;rules:MonitoringWhitelistRule[];onChange:(rules:MonitoringWhitelistRule[])=>void}) {
 return <RuleCombinationEditor cardId={cardId} rules={rules.map(rule=>({...rule,match:rule.match??'equals'}))} onChange={onChange} />;
}
function NotificationRuleEditor({cardId,rules,onChange}:{cardId:string;rules:MonitoringNotificationRule[];onChange:(rules:MonitoringNotificationRule[])=>void}) {
 return <RuleCombinationEditor cardId={cardId} rules={rules} onChange={onChange} notification />;
}

export function MonitoringAdminPanel() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const focusedCardId = searchParams.get("monitorCardId");
  const [cardSearch,setCardSearch]=useState('');
  const previousCards=useRef<Record<string,MonitoringCardUpdate>>({});
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, MonitoringCardUpdate>>({});
  const [whitelistCardId, setWhitelistCardId] = useState<string | null>(null);
  const [notificationCardId, setNotificationCardId] = useState<string | null>(null);

  const importedQuery = useQuery({
    queryKey: queryKeys.monitoringAdminCards(),
    queryFn: ({ signal }) => fetchImportedMonitoringCards(signal),
    staleTime: 1_000,
  });
  const catalogQuery = useQuery({
    queryKey: queryKeys.monitoringCatalog(),
    queryFn: ({ signal }) => fetchMonitoringCatalog(signal),
    enabled: catalogLoaded,
    staleTime: 0,
  });

  useEffect(() => {
    const cards = importedQuery.data?.data;
    if (!cards) return;
    const baseline=previousCards.current;
    const incoming=Object.fromEntries(cards.map(card=>[card.id,editableCard(card)]));
    setDrafts(current=>Object.fromEntries(cards.map(card=>[card.id,current[card.id] && JSON.stringify(current[card.id])!==JSON.stringify(baseline[card.id]) ? current[card.id] : incoming[card.id]])));
    previousCards.current=incoming;
  }, [importedQuery.data]);

  useEffect(() => {
    if (!focusedCardId || !importedQuery.data) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`monitor-card-config-${focusedCardId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusedCardId, importedQuery.data]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringAdminCards() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringCards() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringEvents() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringCatalog() }),
    ]);
  };

  const importMutation = useMutation({
    mutationFn: (cardIds: string[]) => importMonitoringCards(cardIds),
    onSuccess: async () => {
      setSelectedIds(new Set());
      await invalidateAll();
    },
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, update }: { id: string; update: MonitoringCardUpdate }) => updateMonitoringCard(id, update),
    onSuccess: async (_,variables) => { setDrafts(current=>({...current,[variables.id]:variables.update}));previousCards.current[variables.id]=variables.update;await invalidateAll(); },
  });
  const removeMutation = useMutation({
    mutationFn: removeMonitoringCard,
    onSuccess: invalidateAll,
  });

  const importedCards = importedQuery.data?.data ?? [];
  const catalog = useMemo(() => catalogQuery.data?.data ?? [], [catalogQuery.data?.data]);
  const newCatalogCount = useMemo(() => catalog.filter((card) => !card.imported).length, [catalog]);

  function setDraft(cardId: string, update: Partial<MonitoringCardUpdate>) {
    setDrafts((current) => ({ ...current, [cardId]: { ...current[cardId], ...update } }));
  }

  return (
    <section className="monitor-admin">
      <div className="monitor-admin__heading">
        <div><span className="monitor-admin__eyebrow">Cards & alerts</span><h2 className="section-title">Monitoring cards</h2><p>Find a card, open its settings and save your changes. Import new cards when needed.</p></div>
        <div className="monitor-admin__heading-badges"><Badge tone="good">DMA read only</Badge><Badge>{importedCards.length} imported</Badge></div>
      </div>

      <div className="monitor-importer">
        <div className="monitor-importer__top">
          <div><strong>Import from DMA</strong><p>Loading the catalog only previews definitions. Importing creates the baseline; existing rows do not alert.</p></div>
          <button type="button" className="btn btn--secondary" disabled={catalogQuery.isFetching} onClick={() => { setCatalogLoaded(true); if (catalogLoaded) void catalogQuery.refetch(); }}>
            {catalogQuery.isFetching ? "Loading…" : catalogLoaded ? "Reload DMA catalog" : "Load DMA catalog"}
          </button>
        </div>
        {catalogQuery.isError && <ErrorBanner message={catalogQuery.error instanceof ApiError ? catalogQuery.error.message : "Could not load Monitoring.Cards."} />}
        {catalogLoaded && catalogQuery.isPending && <LoadingSkeleton rows={4} />}
        {catalogLoaded && catalog.length > 0 && (
          <>
            <div className="monitor-catalog-summary"><span>{catalog.length} definitions · {newCatalogCount} not imported</span><button type="button" className="btn btn--ghost" onClick={() => setSelectedIds(new Set(catalog.filter((card) => !card.imported).map((card) => card.id)))}>Select new cards</button></div>
            <div className="monitor-catalog-grid">
              {catalog.map((card) => (
                <label key={card.id} className={`monitor-catalog-card${selectedIds.has(card.id) ? " monitor-catalog-card--selected" : ""}`}>
                  <input type="checkbox" checked={selectedIds.has(card.id)} onChange={(event) => setSelectedIds((current) => { const next = new Set(current); if (event.target.checked) next.add(card.id); else next.delete(card.id); return next; })} />
                  <span><strong>{card.title}</strong><small>ID {card.id} · threshold {card.threshold} · {card.scheduleFrequencySeconds ?? "manual"}s</small></span>
                  {card.imported && <Badge tone="good">Imported</Badge>}
                </label>
              ))}
            </div>
            <div className="monitor-importer__footer"><span>Selecting an imported card syncs its latest query definition without changing your alert settings.</span><button type="button" className="btn btn--primary" disabled={selectedIds.size === 0 || importMutation.isPending} onClick={() => importMutation.mutate([...selectedIds])}>{importMutation.isPending ? "Importing & baselining…" : `Import ${selectedIds.size || ""} selected`}</button></div>
          </>
        )}
        {importMutation.isError && <ErrorBanner message={importMutation.error instanceof ApiError ? importMutation.error.message : "Import failed."} />}
      </div>

      <div className="monitor-admin__section-title"><div><h3>Dashboard & alert policy</h3><p>Choose what appears, when each query runs, its alert level, and how operators are notified.</p></div></div>
      {focusedCardId && <div className="monitor-admin-focus-note"><strong>Managing card {focusedCardId}</strong><span>Threshold, alarm level, sound, schedule, visibility, and mute combinations are together below.</span></div>}
      {importedQuery.isPending && <LoadingSkeleton rows={5} />}
      {importedQuery.isError && <ErrorBanner message={importedQuery.error instanceof ApiError ? importedQuery.error.message : "Could not load imported cards."} />}
      {!importedQuery.isPending && importedCards.length === 0 && <EmptyState message="No monitoring cards imported yet." />}

      <label className="field monitor-admin-search"><span className="field__label">Find a monitoring card</span><input value={cardSearch} onChange={e=>setCardSearch(e.target.value)} placeholder="Card name or ID" /></label>
      {importedCards.length>0 && !importedCards.some(card=>`${card.id} ${card.title}`.toLowerCase().includes(cardSearch.toLowerCase())) && <EmptyState message="No monitoring cards match your search." />}
      <div className="monitor-admin-list">
        {importedCards.filter(card=>`${card.id} ${card.title}`.toLowerCase().includes(cardSearch.toLowerCase())).map((card) => {
          const draft = drafts[card.id] ?? editableCard(card);
          const dirty = JSON.stringify(draft) !== JSON.stringify(editableCard(card));
          return (
            <article id={`monitor-card-config-${card.id}`} key={card.id} className={`monitor-admin-card monitor-admin-card--${draft.severity ?? card.severity}${focusedCardId === card.id ? " monitor-admin-card--focused" : ""}`}>
              <header><div><span>CARD {card.id}</span><h3>{card.title}</h3><p>Current alert threshold {card.threshold} · imported {new Date(card.importedAtUtc).toLocaleString()}</p></div><div><Badge tone={card.error ? "bad" : card.initialized ? "good" : "info"}>{card.error ? "Query error" : card.initialized ? "Baseline ready" : "Baselining"}</Badge></div></header>
              <details className="monitor-card-settings" open={focusedCardId===card.id || undefined}><summary>Configure card <span>{dirty?'Unsaved changes':'Display, schedule, notifications & mute rules'}</span></summary>
              <div className="monitor-admin-card__grid">
                <label className="field"><span className="field__label">Card table layout</span><PortalSelect value={draft.displayMode ?? 'auto'} onChange={event=>setDraft(card.id,{displayMode:event.target.value as 'auto'|'rejection'|'table'})}><option value="auto">Auto — rejection summary where applicable</option><option value="rejection">Two columns — age and rejection</option><option value="table">Original columns — information table</option></PortalSelect></label>
                <label className="monitor-toggle"><input type="checkbox" checked={Boolean(draft.visible)} onChange={(event) => setDraft(card.id, { visible: event.target.checked })} /><span><strong>Show on dashboard</strong><small>Operators can view this card and its query result.</small></span></label>
                <label className="monitor-toggle"><input type="checkbox" checked={Boolean(draft.monitoringEnabled)} onChange={(event) => setDraft(card.id, { monitoringEnabled: event.target.checked })} /><span><strong>Monitoring enabled</strong><small>Run in the background, even when hidden.</small></span></label>
                <label className="field"><span className="field__label">Alert threshold (rows)</span><input type="number" min="0" max="1000000" value={draft.threshold ?? 0} onChange={(event) => setDraft(card.id, { threshold: Number(event.target.value) })} /><small className="field__hint">Sound, desktop notifications and red flashing require at least this many actionable rows. Star alerts also respect this threshold.</small></label>
                <label className="field"><span className="field__label">Refresh every (seconds)</span><input type="number" min="5" max="3600" value={draft.refreshSeconds ?? 30} onChange={(event) => setDraft(card.id, { refreshSeconds: Number(event.target.value) })} /></label>
                <label className="field"><span className="field__label">Max rows returned</span><input type="number" min="50" max="50000" step="50" value={draft.maxRows ?? 5000} onChange={(event) => setDraft(card.id, { maxRows: Number(event.target.value) })} /><small className="field__hint">Set to 50,000 for effectively no limit. Previously every card was silently capped at 200 rows.</small></label>
                <div className="monitor-time-window"><label className="field"><span className="field__label">Active from UTC</span><input type="time" value={draft.activeFromUtc ?? "06:00"} onChange={(event) => setDraft(card.id, { activeFromUtc: event.target.value })} /></label><label className="field"><span className="field__label">To UTC</span><input type="time" value={draft.activeToUtc ?? "20:00"} onChange={(event) => setDraft(card.id, { activeToUtc: event.target.value })} /></label></div>
                <label className="field"><span className="field__label">Alert level</span><PortalSelect value={draft.severity ?? "warning"} onChange={(event) => setDraft(card.id, { severity: event.target.value as MonitoringCardUpdate["severity"] })}><option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option></PortalSelect></label>
                <label className="field"><span className="field__label">Acknowledgement mode</span><PortalSelect value={draft.acknowledgementMode ?? "shared"} onChange={(event) => setDraft(card.id, { acknowledgementMode: event.target.value as "shared" | "individual" })}><option value="shared">Shared — one user clears for everyone</option><option value="individual">Per-user — everyone acknowledges separately</option></PortalSelect><small>Applies to new notifications. Existing notifications keep their original mode.</small></label>
                <label className="field"><span className="field__label">Notification behavior</span><PortalSelect value={draft.alertMode ?? "bell"} onChange={(event) => setDraft(card.id, { alertMode: event.target.value as MonitoringCardUpdate["alertMode"] })}><option value="bell">Bell flashes</option><option value="screen">Screen flashes</option><option value="sound">Sound until acknowledged</option></PortalSelect></label>
                <label className={`monitor-toggle${draft.alertMode !== "sound" ? " monitor-toggle--disabled" : ""}`}><input type="checkbox" disabled={draft.alertMode !== "sound"} checked={Boolean(draft.backgroundSound)} onChange={(event) => setDraft(card.id, { backgroundSound: event.target.checked })} /><span><strong>Background Windows sound</strong><small>Keep ringing from the local API even if this page is closed.</small></span></label>
              </div>
              <div className="monitor-admin-card__actions">
                <button type="button" className="btn btn--ghost" onClick={() => { setWhitelistCardId(whitelistCardId === card.id ? null : card.id); setNotificationCardId(null); }}>Mute combinations ({groupedWhitelistRules(draft.whitelist ?? []).length})</button>
                <button type="button" className="btn btn--ghost" onClick={() => { setNotificationCardId(notificationCardId === card.id ? null : card.id); setWhitelistCardId(null); }}>Notification filters ({draft.notificationRules?.length ?? 0})</button>
                <span className="monitor-admin-card__source">Source schedule: {card.sourceFrequencySeconds ?? "manual"}s</span>
                <button type="button" className="btn btn--primary" disabled={!dirty || updateMutation.isPending} onClick={() => updateMutation.mutate({ id: card.id, update: draft })}>{updateMutation.isPending ? "Saving…" : "Save card"}</button>
                <button type="button" className="btn btn--ghost" disabled={removeMutation.isPending} onClick={() => { removeMutation.mutate(card.id); }}>Remove</button>
              </div>
              {whitelistCardId === card.id && <WhitelistEditor cardId={card.id} rules={draft.whitelist ?? []} onChange={(whitelist) => setDraft(card.id, { whitelist })} />}
              {notificationCardId === card.id && <NotificationRuleEditor cardId={card.id} rules={draft.notificationRules ?? []} onChange={(notificationRules) => setDraft(card.id, { notificationRules })} />}
              </details>
            </article>
          );
        })}
      </div>
      {(updateMutation.isError || removeMutation.isError) && <ErrorBanner message="The monitoring configuration could not be saved. Please retry." />}

      <div className="monitor-background-note"><strong>How “new row only” works</strong><p>The first successful run after import establishes a baseline and stays silent. Later runs check all returned rows for changes; new rows flash until acknowledged, including muted rows, when the actionable row count meets the threshold. Thresholds control flashing, sound and desktop delivery. Star combinations override mute with dark-red styling and a distinct sound.</p></div>
    </section>
  );
}
