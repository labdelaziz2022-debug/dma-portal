import {PortalSelect} from './PortalSelect';
import { MarketSchedulePanel } from "./MarketSchedulePanel";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../api/client";
import type { ApiResponse } from "../api/types";
import { useAuth } from "../context/AuthContext";

const MARKETS = [{ id: 1, name: "EGX" }, { id: 3, name: "ADX" }, { id: 4, name: "DFM" },
  { id: 9, name: "Nasdaq" }, { id: 14, name: "Saudi" }, { id: 7, name: "KSE / Kuwait" },
  { id: 11, name: "Qatar" }, { id: 10, name: "Oman" }];
interface State { marketId: number; phase: string; session: string; reference: string; routing: string;
  notes: string; updatedAtUtc: string | null; updatedBy: string | null; revision: string }
const phases = ["unknown", "pre-open", "auction", "open", "closing", "closed", "halted"];
const checks = [{ key: "session", label: "FIX sessions" }, { key: "reference", label: "Reference data" }, { key: "routing", label: "Routing check" }] as const;

export function MarketReadinessPanel() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const key = ["market-readiness", user?.id];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => apiRequest<ApiResponse<State>>("/api/screens/market-readiness", { signal }), refetchInterval: 60000 });
  const [editing, setEditing] = useState<State | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer); }, []);
  const canEdit = user?.role === "admin" || user?.role === "et_member";
  async function save() {
    if (!editing) return;
    setSaving(true); setError("");
    try {
      const { phase, session, reference, routing, notes, revision } = editing;
      await apiRequest(`/api/screens/market-readiness/${editing.marketId}`, { method: "PUT", body: { phase, session, reference, routing, notes, revision } });
      setEditing(null); await cache.invalidateQueries({ queryKey: key });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save readiness."); }
    finally { setSaving(false); }
  }
  return <><MarketSchedulePanel/><section className="ops-panel market-readiness">
    <header><div><span>Market readiness · operator confirmed</span><h2>Operator observations & readiness</h2></div><button className="btn btn--ghost" onClick={() => void query.refetch()}>Refresh observations</button></header>
    <p className="ops-muted">Manual observations, not a live exchange feed. Reconfirm each phase when it changes. Observations older than 30 minutes are stale.</p>
    {query.isError && <p role="alert">{query.error.message} Check the Portal database/readiness schema.</p>}
    <div className="market-phase-grid">{MARKETS.map(market => {
      const state = query.data?.data.find(row => row.marketId === market.id);
      const stale = Boolean(state?.updatedAtUtc && now - Date.parse(state.updatedAtUtc) > 30 * 60000);
      return <article key={market.id}>
        <div><strong>{market.name}</strong><small>Market ID {market.id}</small></div>
        <b className={`market-phase phase-${stale ? "unknown" : state?.phase ?? "unknown"}`}>{query.isPending ? "Loading" : query.isError ? "Unavailable" : state?.phase ?? "Unknown"}{stale ? " · stale" : ""}</b>
        <ul>{checks.map(check => <li key={check.key}>{check.label}<span>{state?.[check.key] ?? "pending"}</span></li>)}</ul>
        <small>{state?.updatedAtUtc ? `${new Date(state.updatedAtUtc).toLocaleString()} · ${state.updatedBy}` : "Not confirmed"}</small>
        {state?.notes && <p>{state.notes}</p>}
        {canEdit && <button className="btn btn--secondary" disabled={!state || query.isError} onClick={() => { setEditing(state ?? null); setError(""); }}>Update phase & checks</button>}
      </article>;
    })}</div>
    {editing && <form className="market-readiness-editor" onSubmit={e => { e.preventDefault(); void save(); }}>
      <h3>{MARKETS.find(m => m.id === editing.marketId)?.name} · confirm observation</h3>
      <label>Phase<PortalSelect value={editing.phase} onChange={e => setEditing({ ...editing, phase: e.target.value })}>{phases.map(phase => <option key={phase}>{phase}</option>)}</PortalSelect></label>
      {checks.map(check => <label key={check.key}>{check.label}<PortalSelect value={editing[check.key]} onChange={e => setEditing({ ...editing, [check.key]: e.target.value })}>{["pending", "pass", "fail"].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>)}
      <label>Evidence / notes<textarea maxLength={500} value={editing.notes} onChange={e => setEditing({ ...editing, notes: e.target.value })} placeholder="Observed session status, source and checks performed" /></label>
      {error && <p role="alert">{error}</p>}
      <button className="btn btn--primary" disabled={saving}>{saving ? "Saving…" : "Confirm phase & checks"}</button><button type="button" className="btn btn--ghost" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>
    </form>}
  </section></>;
}
