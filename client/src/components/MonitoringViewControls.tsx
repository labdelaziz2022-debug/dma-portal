import {PortalSelect} from './PortalSelect';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import { ActiveFilterSummary } from "./OperationsWorkspace";
import { describeActiveFilters } from "../lib/filterSummary";
import { useEffect, useState } from 'react';
import { defaultCardColumns, emptyRejectionFilters, rejectionDimensions, type RejectionFilters } from '../lib/monitoringView';

type ColumnSetting = { key: string; label: string; visible: boolean; width: number };
export function useMonitoringColumns(columns: readonly string[], userId: string | number | undefined, cardId: string, initialVisible?: readonly string[]) {
  const storageKey = `dma-monitor-columns:${userId ?? 'anonymous'}:${cardId}`;
  const [saved, setSaved] = useState<Record<string, ColumnSetting[]>>({});
  useEffect(() => {
    try { const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (Array.isArray(data)) setSaved(current => ({ ...current, [storageKey]: data.filter((item): item is ColumnSetting => item && typeof item.key === 'string' && typeof item.label === 'string' && typeof item.visible === 'boolean' && Number.isFinite(item.width)) }));
    } catch { /* Use defaults when browser storage is unavailable. */ }
  }, [storageKey]);
  const defaults = (initialVisible ? [...initialVisible,...columns.filter(key=>!initialVisible.includes(key))] : cardId === 'orders' ? [...columns] : defaultCardColumns(columns)).map(key => ({ key, label: key, visible: initialVisible ? initialVisible.includes(key) : true, width: 180 }));
  const settings = saved[storageKey] ? [...saved[storageKey].filter(item => columns.includes(item.key)), ...defaults.filter(item => !saved[storageKey].some(existing => existing.key === item.key))] : defaults;
  const update = (next: ColumnSetting[]) => {
    const retained = [...next, ...(saved[storageKey] ?? []).filter(item => !columns.includes(item.key))];
    setSaved(current => ({ ...current, [storageKey]: retained }));
    try { localStorage.setItem(storageKey, JSON.stringify(retained)); } catch { /* Keep changes for this session. */ }
  };
  return { settings, visible: settings.filter(item => item.visible), update, reset: () => update(defaults) };
}
export function MonitoringColumnEditor({ view, compact=false }: { view: ReturnType<typeof useMonitoringColumns>; compact?:boolean }) {
  return <details className="monitor-column-editor"><summary className="btn btn--secondary">Edit columns</summary><p>{compact?'Choose and reorder compact columns. Widths fit the card automatically.':'Choose columns, edit display names and widths, and move them into your preferred order.'} Settings are saved in this browser.</p>{view.settings.map((item, index) => <div className="monitor-column-editor__row" key={item.key}>
    <label><input type="checkbox" checked={item.visible} disabled={item.visible && view.visible.length === 1} onChange={e => view.update(view.settings.map(col => col.key === item.key ? { ...col, visible: e.target.checked } : col))} />{item.key==='__age'?'Age':item.key}</label>
    <input aria-label={`Display name for ${item.key}`} value={item.label} onChange={e => view.update(view.settings.map(col => col.key === item.key ? { ...col, label: e.target.value } : col))} />
    {!compact&&<input aria-label={`Width for ${item.key}`} type="number" min={100} max={800} value={item.width} onChange={e => view.update(view.settings.map(col => col.key === item.key ? { ...col, width: Math.max(100, Math.min(800, Number(e.target.value) || 180)) } : col))} />}
    {[-1, 1].map(direction => <button type="button" className="btn btn--ghost" key={direction} aria-label={`Move ${item.key} ${direction < 0 ? 'up' : 'down'}`} disabled={index + direction < 0 || index + direction >= view.settings.length} onClick={() => { const next = [...view.settings]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; view.update(next); }}>{direction < 0 ? '↑' : '↓'}</button>)}
  </div>)}<button type="button" className="btn btn--ghost" onClick={view.reset}>Reset columns</button></details>;
}
export function MonitoringRejectionFilters({ rows, filters, onChange, embedded = false }: { rows: readonly Record<string, unknown>[]; filters: RejectionFilters; onChange: (filters: RejectionFilters) => void; embedded?: boolean }) {
  const brokerDirectory=useBrokerIdentities();
  const labels:Record<keyof typeof rejectionDimensions,string> = { broker: 'B2B broker', market: 'Market', security: 'Bloomberg / Security', side: 'Buy / Sell', reason: 'Rejection reason' };
  const field=(key:keyof typeof rejectionDimensions)=><label className="field" key={key}><span className="field__label">{labels[key]}</span><PortalSelect value={filters[key]} onChange={event=>onChange({...filters,[key]:event.target.value})}><option value="">All</option>{[...new Set([...rows.map(rejectionDimensions[key]),filters[key]].filter(Boolean))].sort().map(value=><option key={value} value={value}>{key==='broker'?brokerDirectory.label(value):value}</option>)}</PortalSelect></label>;
  const activeCount=Object.values(filters).filter(Boolean).length;
  const secondaryActive=[filters.market,filters.reason,filters.search].filter(Boolean).length;
  return <><details className="monitor-filter-disclosure" open={embedded}><summary hidden={embedded} className="btn btn--secondary">Rejection filters{activeCount?` · ${activeCount} active`:''}</summary><section className="monitor-inbox-toolbar" aria-label="Rejection filters">
    {(['broker','security','side'] as const).map(field)}
    <details className="monitor-rejection-more"><summary className="btn btn--secondary">More filters{secondaryActive?` · ${secondaryActive} active`:''}</summary><div className="monitor-rejection-more__fields">
      {(['market','reason'] as const).map(field)}
      <label className="field"><span className="field__label">Search rejection values</span><input value={filters.search} onChange={event=>onChange({...filters,search:event.target.value})} placeholder="Broker, reason, security…" /></label>
      <button type="button" className="btn btn--ghost" onClick={()=>onChange({...emptyRejectionFilters})}>Clear rejection filters</button>
    </div></details>
    <span className="monitor-rejection-order">Newest first</span>
  </section></details><ActiveFilterSummary filters={describeActiveFilters(filters,{broker:"Broker",market:"Market",security:"Bloomberg / Security",side:"Side",reason:"Reason",search:"Search"})} onReset={()=>onChange({...emptyRejectionFilters})}/></>;
}
