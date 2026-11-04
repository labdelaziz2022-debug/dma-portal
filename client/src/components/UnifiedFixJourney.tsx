import {PortalSelect} from './PortalSelect';
import { useMemo, useState } from "react";
import { getFixTagValue, formatRawFix, type ParsedFixFile } from "../lib/fixParser";
import { buildUnifiedJourneys, eventDescription, type LogConfig } from "../lib/unifiedFixJourney";

export function UnifiedFixJourney({ files, openMessage }: { files: ParsedFixFile[]; openMessage: (id: string) => void }) {
  const [config, setConfig] = useState<Record<string, LogConfig>>({});
  const [aligned, setAligned] = useState(false);
  const [mapping, setMapping] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const configs = useMemo(() => Object.fromEntries(files.map(file => [file.fileName, config[file.fileName] ?? {
    leg: /inbound|client/i.test(file.fileName) ? "inbound" : /market|exchange/i.test(file.fileName) ? "market" : "unassigned", utcOffsetMinutes: 0,
  } as LogConfig])), [files, config]);
  const links = useMemo(() => mapping.split(/\r?\n/).map(line => line.trim().split("=").map(v => v.trim())).filter(parts => parts.length === 2 && parts.every(Boolean)) as [string, string][], [mapping]);
  const total = files.reduce((sum, file) => sum + file.messages.length, 0);
  const journeys = useMemo(() => total > 50000 ? [] : buildUnifiedJourneys(files, configs, aligned, links), [files, configs, aligned, links, total]);
  const results = journeys.filter(j => !search.trim() || j.ids.some(id => id.toLowerCase().includes(search.trim().toLowerCase())));
  const journey = results.find(j => j.id === selected) ?? results[0];
  function update(name: string, patch: Partial<LogConfig>) { setConfig(current => ({ ...current, [name]: { ...configs[name], ...patch } })); }
  function copyJourney() {
    if (!journey) return;
    const report = [`DMA FIX journey · ${journey.ids.join(" / ")}`, "Observed gateway log timestamps; not one-way network latency.", ...journey.warnings,
      ...journey.flows.flatMap(flow => [`Request ${flow.request.messageTypeName} · ${flow.request.clOrdId}`, ...flow.metrics.map(m => `${m.label}: ${m.delayMs === null ? m.reason : m.delayMs.toFixed(3) + " ms"} [${m.from ?? "missing"} → ${m.to ?? "missing"}]`)]),
      ...journey.events.map(e => `${e.message.logTime || "No log timestamp"} | ${eventDescription(e)} | ${e.message.fileName}:${e.message.lineNumber} | 11=${e.message.clOrdId} 41=${e.message.origClOrdId} 37=${e.message.orderId} | ${formatRawFix(e.message.raw)}`)].join("\n");
    const url = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = "dma-order-journey.txt"; a.click(); URL.revokeObjectURL(url);
  }
  return <section className="unified-journey">
    <h2>Inbound + market order journey</h2>
    {files.some(file => file.fileName.startsWith("SAMPLE-")) && <p className="journey-warning">Synthetic sample loaded. These messages are illustrative and are not live orders.</p>}
    <p>Assign each file's leg and log UTC offset. IN/OUT is relative to EFG. IDs are chained by 11 (ClOrdID), 41 (OrigClOrdID) and 37 (OrderID); ambiguous bridges remain separate.</p>
    <div className="journey-log-config">{files.map(file => <div key={file.fileName}><strong>{file.fileName}</strong>
      <label>Leg<PortalSelect value={configs[file.fileName].leg} onChange={e => update(file.fileName, { leg: e.target.value as LogConfig["leg"] })}><option value="unassigned">Choose log leg</option><option value="inbound">Inbound / client</option><option value="market">Market / exchange</option></PortalSelect></label>
      <label>Log UTC offset (minutes)<input type="number" min={-840} max={840} value={configs[file.fileName].utcOffsetMinutes} onChange={e => { const value = Number(e.target.value); if (Number.isFinite(value) && Math.abs(value) <= 840) update(file.fileName, { utcOffsetMinutes: value }); }} /></label>
    </div>)}</div>
    <label className="journey-clock"><input type="checkbox" checked={aligned} onChange={e => setAligned(e.target.checked)} /> I confirm the log clocks are synchronized after UTC offsets (required for cross-file latency)</label>
    <details><summary>Explicit ID mapping when EFG rewrites IDs</summary><p>One inbound ID = market ID per line. Only use verified mappings. Unknown mappings remain unmatched; do not join by security alone.</p><textarea rows={3} value={mapping} onChange={e => setMapping(e.target.value)} placeholder="CLIENT-100=EFG-200" /></details>
    <p>Gateway client turnaround measures receipt to response at EFG. Market turnaround includes the observed market leg. Neither separates network time from remote processing. Tag 52/60 are shown as evidence, not substituted for missing gateway log timestamps.</p>
    {total > 50000 && <p role="alert">Journey correlation is limited to 50,000 messages. Load a smaller time/session slice.</p>}
    <label className="field">Find order<input value={search} onChange={e => setSearch(e.target.value)} placeholder="ClOrdID, OrigClOrdID or OrderID" /></label>
    <div className="journey-layout"><section className="journey-orders"><h3>{results.length} order chains</h3>{results.slice(0, 500).map(j => <button type="button" className={journey?.id === j.id ? "is-active" : ""} key={j.id} onClick={() => setSelected(j.id)}><strong>{j.ids.join(" · ")}</strong><small>{j.events.length} messages · {new Set(j.events.map(e => e.leg)).size > 1 ? "Cross-log bridge" : "Single leg"}</small></button>)}{results.length > 500 && <p>Narrow your ID search to show additional chains.</p>}</section>
    <section>{journey ? <><div className="portal-action-row"><h3>{journey.ids.join(" → ")}</h3><button className="btn btn--secondary" onClick={copyJourney}>Download detailed journey</button></div>
      {journey.warnings.map(warning => <p className="journey-warning" key={warning}>{warning}</p>)}
      {journey.flows.map(flow => <article className="journey-flow" key={flow.request.id}><h4>{flow.request.messageTypeName} · {flow.request.clOrdId}</h4><dl>{flow.metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.delayMs === null ? "Unavailable — " + metric.reason : metric.delayMs.toFixed(3) + " ms"}</dd><small>{metric.from ?? "missing"} → {metric.to ?? "missing"}</small></div>)}</dl></article>)}
      {!journey.flows.length && <p>No inbound request with a known direction was observed. Review the leg assignment and original log.</p>}
      <div className="journey-timeline">{journey.events.map((event, index) => <button type="button" key={event.message.id} onClick={() => openMessage(event.message.id)}><span>{index + 1}</span><div><strong>{eventDescription(event)}</strong><small>{event.message.fileName} · line {event.message.lineNumber} · {event.message.logTime || "Timestamp unavailable"}</small><code>11={event.message.clOrdId || "—"} · 41={event.message.origClOrdId || "—"} · 37={event.message.orderId || "—"}</code><small>52={event.message.sendingTime || "—"} · 60={event.message.transactTime || "—"} · 39={event.message.orderStatus || "—"} · 150={event.message.execType || "—"} · LastQty={getFixTagValue(event.message.raw, "32") || "—"} · LastPx={getFixTagValue(event.message.raw, "31") || "—"} · CumQty={getFixTagValue(event.message.raw, "14") || "—"} · LeavesQty={getFixTagValue(event.message.raw, "151") || "—"}</small>{event.message.text && <p>{event.message.text}</p>}</div></button>)}</div>
    </> : <p>Load both logs and choose their legs. No order chains match this search.</p>}</section></div>
  </section>;
}
