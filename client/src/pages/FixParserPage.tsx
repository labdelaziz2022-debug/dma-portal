import { useMemo, useRef, useState, type DragEvent } from "react";
import "./FixParserPage.css";
import { Badge } from "../components/Badge";
import { EmptyState } from "../components/EmptyState";
import { LineChart } from "../components/charts/LineChart";
import {
  computeLegacyMessageDelays,
  computeReplayDelays,
  computeTurnaroundDelays,
  correlateOrderJourneys,
  formatRawFix,
  getFixTagValue,
  parseFixTags,
  parseFixText,
  type FixDelayKind,
  type FixDirection,
  type FixOrderLatencyFlow,
  type FixMessage,
  type ParsedFixFile,
} from "../lib/fixParser";

const PAGE_SIZE = 100;

const LATENCY_FLOW_LABELS: Record<FixOrderLatencyFlow, string> = {
  new: "New order",
  cancel: "Cancel",
  replace: "Edit / replace",
};

function shortTime(value: string): string {
  return value ? value.replace(/^\d{8}-/, "") : "—";
}

function formatDelay(value: number): string {
  if (value < 1) return `${value.toFixed(3)} ms`;
  if (value < 1000) return `${value.toFixed(value < 10 ? 2 : 1)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.min(ordered.length - 1, Math.floor((ordered.length - 1) * fraction))];
}

function unique(messages: readonly FixMessage[], value: (message: FixMessage) => string): string[] {
  return [...new Set(messages.map(value).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function downloadCsv(rows: readonly FixMessage[]) {
  const headers = ["File", "Line", "Direction", "LogTime", "MsgType", "MsgTypeName", "SenderCompID", "TargetCompID", "MsgSeqNum", "ClOrdID", "OrigClOrdID", "Account", "Symbol", "OrderID", "OrdStatus", "Text", "Raw"];
  const values = rows.map((message) => [message.fileName, message.lineNumber, message.direction, message.logTime, message.messageType, message.messageTypeName, message.senderCompId, message.targetCompId, message.sequenceNumber, message.clOrdId, message.origClOrdId, message.account, message.symbol, message.orderId, message.orderStatus, message.text, formatRawFix(message.raw)]);
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const blob = new Blob([[headers, ...values].map((row) => row.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `fix-messages-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function FixParserPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<ParsedFixFile[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"messages" | "delay" | "journey">("messages");
  const [selectedJourneyId, setSelectedJourneyId] = useState<string | null>(null);
  const [journeySearch, setJourneySearch] = useState("");
  const [delayKind, setDelayKind] = useState<FixDelayKind>("legacy");
  const [latencyFlow, setLatencyFlow] = useState<FixOrderLatencyFlow | "all">("all");
  const [hideHeartbeats, setHideHeartbeats] = useState(true);
  const [search, setSearch] = useState("");
  const [fileFilter, setFileFilter] = useState("all");
  const [direction, setDirection] = useState<FixDirection | "ALL">("ALL");
  const [messageType, setMessageType] = useState("all");
  const [sender, setSender] = useState("all");
  const [target, setTarget] = useState("all");
  const [tag, setTag] = useState("");
  const [tagValue, setTagValue] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [pastedText, setPastedText] = useState("");
  const messages = useMemo(() => files.flatMap((file) => file.messages), [files]);
  const messageTypes = useMemo(() => unique(messages, (message) => message.messageType), [messages]);
  const senders = useMemo(() => unique(messages, (message) => message.senderCompId), [messages]);
  const targets = useMemo(() => unique(messages, (message) => message.targetCompId), [messages]);
  const heartbeatCount = useMemo(() => messages.filter((message) => message.messageType === "0" || message.messageType === "U0109").length, [messages]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const wantedTag = tag.trim();
    const wantedTagValue = tagValue.trim().toLocaleLowerCase();
    return messages.filter((message) => {
      if (hideHeartbeats && (message.messageType === "0" || message.messageType === "U0109")) return false;
      if (fileFilter !== "all" && message.fileName !== fileFilter) return false;
      if (direction !== "ALL" && message.direction !== direction) return false;
      if (messageType !== "all" && message.messageType !== messageType) return false;
      if (sender !== "all" && message.senderCompId !== sender) return false;
      if (target !== "all" && message.targetCompId !== target) return false;
      if (needle && ![message.raw, message.clOrdId, message.origClOrdId, message.senderCompId, message.targetCompId, message.symbol, message.account, message.orderId, message.text, message.messageTypeName].some((value) => value.toLocaleLowerCase().includes(needle))) return false;
      if (wantedTag) {
        const actual = getFixTagValue(message.raw, wantedTag);
        if (!actual || (wantedTagValue && !actual.toLocaleLowerCase().includes(wantedTagValue))) return false;
      }
      return true;
    });
  }, [direction, fileFilter, hideHeartbeats, messageType, messages, search, sender, tag, tagValue, target]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selected = messages.find((message) => message.id === selectedId) ?? pageRows[0] ?? null;
  const tagDetails = useMemo(() => selected ? parseFixTags(selected.raw) : [], [selected]);

  // Cross-log correlation runs on every loaded message (not the filtered subset) — an order's
  // client-side New Order and its market-side fills can easily live in different files with
  // different message-type filters relevant to each, so narrowing by the message-list filters
  // first would silently break the join.
  const journeys = useMemo(() => correlateOrderJourneys(files), [files]);
  const filteredJourneys = useMemo(() => {
    const needle = journeySearch.trim().toLocaleLowerCase();
    if (!needle) return journeys;
    return journeys.filter((journey) => [journey.clOrdId, journey.orderId, journey.account, journey.symbol].some((value) => (value ?? "").toLocaleLowerCase().includes(needle)));
  }, [journeys, journeySearch]);
  const selectedJourney = filteredJourneys.find((journey) => journey.id === selectedJourneyId) ?? filteredJourneys[0] ?? null;

  const legacyDelays = useMemo(() => computeLegacyMessageDelays(filtered), [filtered]);
  const orderLatencies = useMemo(() => computeTurnaroundDelays(filtered), [filtered]);
  const replayDelays = useMemo(() => computeReplayDelays(filtered), [filtered]);
  const latencySummaries = useMemo(() => (["new", "cancel", "replace"] as const).map((flow) => {
    const matching = orderLatencies.filter((delay) => delay.flow === flow);
    return {
      flow,
      count: matching.length,
      p95: percentile(matching.map((delay) => delay.delayMs), .95),
    };
  }), [orderLatencies]);
  const delays = useMemo(() => {
    if (delayKind === "legacy") return legacyDelays;
    if (delayKind === "turnaround") {
      return orderLatencies.filter((delay) => latencyFlow === "all" || delay.flow === latencyFlow);
    }
    return replayDelays;
  }, [delayKind, latencyFlow, legacyDelays, orderLatencies, replayDelays]);
  const delayValues = delays.map((delay) => delay.delayMs);
  const averageDelay = delayValues.length ? delayValues.reduce((sum, value) => sum + value, 0) / delayValues.length : 0;
  const p95Delay = percentile(delayValues, 0.95);
  const chartDelays = useMemo(() => {
    if (delays.length <= 300) return delays;
    const step = Math.ceil(delays.length / 300);
    return delays.filter((_, index) => index % step === 0);
  }, [delays]);
  const longestDelays = useMemo(() => [...delays].sort((left, right) => right.delayMs - left.delayMs).slice(0, 100), [delays]);

  function resetFilters() {
    setSearch("");
    setFileFilter("all");
    setDirection("ALL");
    setMessageType("all");
    setSender("all");
    setTarget("all");
    setTag("");
    setTagValue("");
    setHideHeartbeats(true);
    setPage(1);
  }

  async function loadFiles(selectedFiles: FileList | File[]) {
    const incoming = Array.from(selectedFiles);
    if (incoming.length === 0) return;
    const totalBytes = incoming.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > 150 * 1024 * 1024) {
      setError("The selected files exceed the 150 MB local parsing limit. Load a smaller batch.");
      return;
    }
    setError(null);
    setIsParsing(true);
    try {
      const parsed = await Promise.all(incoming.map(async (file, index) => parseFixText(file.name, await file.text(), Date.now() + index)));
      const valid = parsed.filter((file) => file.messages.length > 0);
      if (valid.length === 0) {
        setError("No FIX messages were found. Expected each line to contain a message beginning with 8=FIX.");
        return;
      }
      setFiles((current) => {
        const replacing = new Set(valid.map((file) => file.fileName));
        return [...current.filter((file) => !replacing.has(file.fileName)), ...valid];
      });
      setPage(1);
      setSelectedId(valid[0]?.messages[0]?.id ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The FIX files could not be parsed.");
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function parsePastedText() {
    if (!pastedText.trim()) return;
    const parsed = parseFixText(`Pasted FIX ${new Date().toLocaleTimeString()}`, pastedText, Date.now());
    if (!parsed.messages.length) { setError('No FIX messages found. Paste messages beginning with 8=FIX.'); return; }
    setFiles(current => [...current, parsed]); setPage(1); setSelectedId(parsed.messages[0].id);
    setError(null); resetFilters();
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void loadFiles(event.dataTransfer.files);
  }

  function openDelayMessage(messageId: string) {
    setSelectedId(messageId);
    setView("messages");
  }

  return (
    <div className="fix-parser-page">
      <section className="fix-parser-hero">
        <div className="fix-parser-hero__copy">
          <div className="screen-header__eyebrow"><span aria-hidden="true" />Local diagnostic workspace</div>
          <h1>FIX Parser</h1>
          <p>Inspect message flow, decode every tag, and isolate delays without sending sensitive FIX content to the API.</p>
          <div className="fix-parser-hero__badges"><span>FIX 4.2 ready</span><span>SOH + pipe delimiters</span><span>Runs in this browser</span></div>
        </div>
        <div className="fix-parser-hero__actions">
          <input ref={fileInputRef} className="sr-only" type="file" accept=".summary,.log,.txt" multiple onChange={(event) => event.target.files && void loadFiles(event.target.files)} />
          {files.length > 0 && <button type="button" className="btn btn--ghost" onClick={() => { setFiles([]); setSelectedId(null); resetFilters(); }}>Clear all</button>}
          <button type="button" className="btn btn--primary" disabled={isParsing} onClick={() => fileInputRef.current?.click()}>{isParsing ? "Parsing…" : files.length ? "Add files" : "Choose FIX files"}</button>
        </div>
      </section>

      <details className="fix-paste-panel" open={files.length === 0}>
        <summary>Paste FIX messages</summary>
        <label className="field"><span className="field__label">FIX text, log lines, or copied table rows</span><textarea rows={7} value={pastedText} onChange={event => setPastedText(event.target.value)} placeholder="8=FIXT.1.1… Supports SOH, pipe, ^A and copied Markdown tables." spellCheck={false} /></label>
        <div className="portal-action-row"><button type="button" className="btn btn--primary" disabled={!pastedText.trim()} onClick={parsePastedText}>Parse text</button><button type="button" className="btn btn--ghost" onClick={() => setPastedText('')}>Clear text</button></div>
      </details>
      {error && <div className="fix-parser-error" role="alert"><strong>Could not load files</strong><span>{error}</span><button type="button" onClick={() => setError(null)}>×</button></div>}

      {files.length === 0 ? (
        <section className="fix-parser-empty">
          <div className={`fix-dropzone${dragging ? " fix-dropzone--active" : ""}`} onDragEnter={(event) => { event.preventDefault(); setDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={() => setDragging(false)} onDrop={handleDrop}>
            <span className="fix-dropzone__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v5h14v-5" /></svg></span>
            <h2>Drop your FIX message files here</h2>
            <p>Supports the uploaded <span className="mono">.summary</span> format, standard FIX logs, real SOH delimiters, pipe delimiters, and literal <span className="mono">^A</span>.</p>
            <button type="button" className="btn btn--primary" onClick={() => fileInputRef.current?.click()}>Browse files</button>
            <small>Nothing is uploaded. Parsing stays on this machine in your browser.</small>
          </div>
          <div className="fix-parser-capabilities">
            <article><span>01</span><strong>Message explorer</strong><p>Filter by direction, type, session, client order ID, free text, or any FIX tag.</p></article>
            <article><span>02</span><strong>Decoded tag inspector</strong><p>Read tag names and common FIX 4.2 enum meanings beside the original values.</p></article>
            <article><span>03</span><strong>Order latency</strong><p>Measure New, Cancel, and Edit request acceptance separately, without counting rejects or fills.</p></article>
          </div>
        </section>
      ) : (
        <>
          <section className="fix-parser-summary" aria-label="Loaded FIX summary">
            <article><span>Messages</span><strong>{messages.length.toLocaleString()}</strong><small>across {files.length} file{files.length === 1 ? "" : "s"}</small></article>
            <article><span>Inbound</span><strong>{messages.filter((message) => message.direction === "IN").length.toLocaleString()}</strong><small>received messages</small></article>
            <article><span>Outbound</span><strong>{messages.filter((message) => message.direction === "OUT").length.toLocaleString()}</strong><small>sent messages</small></article>
            <article><span>Acceptance P95</span><strong>{orderLatencies.length ? formatDelay(percentile(orderLatencies.map((delay) => delay.delayMs), .95)) : "—"}</strong><small>{orderLatencies.length.toLocaleString()} accepted order flows</small></article>
          </section>

          <section className="fix-parser-toolbar">
            <div className="fix-parser-tabs" role="tablist" aria-label="FIX parser view">
              <button type="button" role="tab" aria-selected={view === "messages"} className={view === "messages" ? "is-active" : ""} onClick={() => setView("messages")}>Messages <span>{filtered.length.toLocaleString()}</span></button>
              <button type="button" role="tab" aria-selected={view === "delay"} className={view === "delay" ? "is-active" : ""} onClick={() => setView("delay")}>Latency <span>{legacyDelays.length + orderLatencies.length + replayDelays.length}</span></button>
              <button type="button" role="tab" aria-selected={view === "journey"} className={view === "journey" ? "is-active" : ""} onClick={() => setView("journey")} title="Correlates a client/inbound log with a separate market/exchange log by bridging OrigClOrdID to OrderID">Order journey <span>{journeys.length}</span></button>
            </div>
            <div className="fix-parser-toolbar__actions"><label className="fix-heartbeat-toggle" title="Matches FIXLogViewer: hides message types 0 and U0109"><input type="checkbox" checked={hideHeartbeats} onChange={(event) => { setHideHeartbeats(event.target.checked); setPage(1); }} /><i aria-hidden="true" /><span><b>Hide heartbeats</b><small>{heartbeatCount.toLocaleString()} loaded</small></span></label><span className="fix-local-state"><i />Local only</span><button type="button" className="btn btn--ghost" onClick={() => downloadCsv(filtered)}>Export filtered CSV</button></div>
          </section>

          {view === "messages" ? (
            <div className="fix-parser-layout">
              <section className="fix-message-browser">
                <div className="fix-filter-bar">
                  <label className="fix-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search ClOrdID, symbol, account, text, or raw FIX…" /></label>
                  <label><span>File</span><select value={fileFilter} onChange={(event) => { setFileFilter(event.target.value); setPage(1); }}><option value="all">All files</option>{files.map((file) => <option key={file.fileName} value={file.fileName}>{file.fileName}</option>)}</select></label>
                  <label><span>Direction</span><select value={direction} onChange={(event) => { setDirection(event.target.value as FixDirection | "ALL"); setPage(1); }}><option value="ALL">IN + OUT</option><option value="IN">IN</option><option value="OUT">OUT</option><option value="UNKNOWN">Unknown</option></select></label>
                  <label><span>Message type</span><select value={messageType} onChange={(event) => { setMessageType(event.target.value); setPage(1); }}><option value="all">All types</option>{messageTypes.map((type) => <option key={type} value={type}>{type} · {messages.find((message) => message.messageType === type)?.messageTypeName}</option>)}</select></label>
                  <label><span>Sender</span><select value={sender} onChange={(event) => { setSender(event.target.value); setPage(1); }}><option value="all">All senders</option>{senders.map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label><span>Target</span><select value={target} onChange={(event) => { setTarget(event.target.value); setPage(1); }}><option value="all">All targets</option>{targets.map((value) => <option key={value}>{value}</option>)}</select></label>
                  <label><span>FIX tag</span><input className="mono" inputMode="numeric" value={tag} onChange={(event) => { setTag(event.target.value.replace(/\D/g, "")); setPage(1); }} placeholder="e.g. 58" /></label>
                  <label><span>Tag value contains</span><input value={tagValue} disabled={!tag} onChange={(event) => { setTagValue(event.target.value); setPage(1); }} placeholder="Any value" /></label>
                  <button type="button" className="btn btn--ghost" onClick={resetFilters}>Reset</button>
                </div>

                <div className="fix-results-head"><div><strong>{filtered.length.toLocaleString()} messages</strong><span> · page {currentPage} of {pageCount}</span></div><span>Click a row to inspect every tag</span></div>
                <div className="fix-message-table-wrap">
                  <table className="fix-message-table">
                    <thead><tr><th>Time</th><th>Flow</th><th>Type</th><th>Session</th><th>ClOrdID</th><th>Symbol</th><th>Seq</th><th>Summary</th></tr></thead>
                    <tbody>{pageRows.map((message) => (
                      <tr key={message.id} className={selected?.id === message.id ? "is-selected" : ""} onClick={() => setSelectedId(message.id)}>
                        <td className="mono"><span>{shortTime(message.logTime)}</span><small>{message.fileName}</small></td>
                        <td><Badge tone={message.direction === "IN" ? "good" : message.direction === "OUT" ? "info" : undefined}>{message.direction}</Badge></td>
                        <td><span className="fix-type-code mono">{message.messageType}</span><small>{message.messageTypeName}</small></td>
                        <td className="mono"><span>{message.senderCompId || "—"} <b>→</b> {message.targetCompId || "—"}</span></td>
                        <td className="mono">{message.clOrdId || message.origClOrdId || "—"}</td>
                        <td className="mono">{message.symbol || "—"}</td>
                        <td className="mono">{message.sequenceNumber || "—"}</td>
                        <td><span>{message.text || (message.orderStatus ? `OrdStatus ${message.orderStatus}` : message.account || "—")}</span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {pageRows.length === 0 && <EmptyState message="No FIX messages match these filters." />}
                </div>
                {filtered.length > 0 && <div className="fix-pagination"><span>{((currentPage - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(currentPage * PAGE_SIZE, filtered.length).toLocaleString()} of {filtered.length.toLocaleString()}</span><div><button type="button" className="btn btn--ghost" disabled={currentPage <= 1} onClick={() => setPage(1)}>First</button><button type="button" className="btn btn--ghost" disabled={currentPage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" className="btn btn--ghost" disabled={currentPage >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button><button type="button" className="btn btn--ghost" disabled={currentPage >= pageCount} onClick={() => setPage(pageCount)}>Last</button></div></div>}
              </section>

              <aside className="fix-inspector">
                {selected ? <>
                  <header><div><span>MESSAGE INSPECTOR</span><h2>{selected.messageTypeName}</h2><p className="mono">{selected.fileName} · line {selected.lineNumber.toLocaleString()}</p></div><Badge tone={selected.direction === "IN" ? "good" : "info"}>{selected.direction}</Badge></header>
                  <dl className="fix-inspector__summary"><div><dt>Log time</dt><dd className="mono">{selected.logTime || "—"}</dd></div><div><dt>Session</dt><dd className="mono">{selected.senderCompId || "—"} → {selected.targetCompId || "—"}</dd></div><div><dt>ClOrdID</dt><dd className="mono">{selected.clOrdId || "—"}</dd></div><div><dt>Sending time</dt><dd className="mono">{selected.sendingTime || "—"}</dd></div></dl>
                  <div className="fix-raw-head"><strong>Raw message</strong><button type="button" onClick={() => void navigator.clipboard.writeText(formatRawFix(selected.raw))}>Copy</button></div>
                  <pre className="fix-raw">{formatRawFix(selected.raw)}</pre>
                  <div className="fix-tag-head"><strong>Decoded fields</strong><span>{tagDetails.length} tags</span></div>
                  <div className="fix-tag-list">{tagDetails.map((detail, index) => <div key={`${detail.tag}-${index}`}><span className="fix-tag-number mono">{detail.tag}</span><span><strong>{detail.name}</strong>{detail.valueDescription && <small>{detail.valueDescription}</small>}</span><code>{detail.value}</code></div>)}</div>
                </> : <EmptyState message="Select a message to inspect its FIX fields." />}
              </aside>
            </div>
          ) : view === "delay" ? (
            <section className="fix-delay-workspace">
              <header className="fix-delay-head"><div><span className="section-heading__kicker">Timing diagnostics · current message filters</span><h2>{delayKind === "legacy" ? "Original viewer message delay" : delayKind === "turnaround" ? "Order acceptance latency" : "FIX resend delay"}</h2><p>{delayKind === "legacy" ? "Exact v3.0.2 behavior: chains D orders with F/G through OrigClOrdID, then uses the first Execution Report (8) or Cancel Reject (9) as Replay Time." : delayKind === "turnaround" ? "Measures New D → 8/150=0, Cancel F → 8/150=4, and Edit G → 8/150=5 inside the same FIX session. Rejects, fills, partial fills, and status reports are excluded." : "Additional analysis for explicitly replayed messages using FIX PossDupFlag (43=Y) or PossResend (97=Y)."}</p></div><div className="fix-delay-switch"><button type="button" className={delayKind === "legacy" ? "is-active" : ""} onClick={() => setDelayKind("legacy")}>Original viewer</button><button type="button" className={delayKind === "turnaround" ? "is-active" : ""} onClick={() => setDelayKind("turnaround")}>Acceptance</button><button type="button" className={delayKind === "replay" ? "is-active" : ""} onClick={() => setDelayKind("replay")}>FIX resends</button></div></header>
              {delayKind === "turnaround" && <div className="fix-latency-flow" role="group" aria-label="Order latency type">
                <button type="button" className={latencyFlow === "all" ? "is-active" : ""} onClick={() => setLatencyFlow("all")}><span>All accepted</span><strong>{orderLatencies.length.toLocaleString()}</strong><small>{orderLatencies.length ? `P95 ${formatDelay(percentile(orderLatencies.map((delay) => delay.delayMs), .95))}` : "No matches"}</small></button>
                {latencySummaries.map((summary) => <button type="button" key={summary.flow} className={latencyFlow === summary.flow ? "is-active" : ""} onClick={() => setLatencyFlow(summary.flow)}><span>{LATENCY_FLOW_LABELS[summary.flow]}</span><strong>{summary.count.toLocaleString()}</strong><small>{summary.count ? `P95 ${formatDelay(summary.p95)}` : "No matches"}</small></button>)}
              </div>}
              <div className="fix-delay-stats"><article><span>Matched pairs</span><strong>{delays.length.toLocaleString()}</strong></article><article><span>Average</span><strong>{delays.length ? formatDelay(averageDelay) : "—"}</strong></article><article><span>P95</span><strong>{delays.length ? formatDelay(p95Delay) : "—"}</strong></article><article><span>Maximum</span><strong>{delays.length ? formatDelay(Math.max(...delayValues)) : "—"}</strong></article></div>
              {delays.length ? <>
                <div className="fix-delay-chart"><div className="fix-panel-heading"><div><strong>{delayKind === "legacy" ? "Original viewer delay timeline" : delayKind === "turnaround" ? `${latencyFlow === "all" ? "All order" : LATENCY_FLOW_LABELS[latencyFlow]} latency timeline` : "FIX resend timeline"}</strong><span>Sampled to 300 points for readability</span></div><Badge tone={p95Delay > 1000 ? "bad" : p95Delay > 250 ? "warn" : "good"}>P95 {formatDelay(p95Delay)}</Badge></div><LineChart series={[{ name: delayKind === "legacy" ? "Original viewer" : delayKind === "turnaround" ? (latencyFlow === "all" ? "All acceptances" : LATENCY_FLOW_LABELS[latencyFlow]) : "FIX resends", color: "#079669", points: chartDelays.map((delay) => delay.delayMs) }]} labels={chartDelays.map((delay) => shortTime(delay.endTime))} formatYTick={(value) => `${Math.round(value)}ms`} formatTooltipValue={formatDelay} areaFill /></div>
                <div className="fix-delay-table-wrap"><div className="fix-panel-heading"><div><strong>Longest delays</strong><span>Click a row to inspect the ending message</span></div><span>Top {longestDelays.length}</span></div><table className="fix-delay-table"><thead><tr><th>ClOrdID</th><th>Flow</th><th>{delayKind === "turnaround" ? "Request time" : "New time"}</th><th>{delayKind === "turnaround" ? "Acceptance time" : "Replay time"}</th><th>Delay</th><th>File / session</th></tr></thead><tbody>{longestDelays.map((delay) => <tr key={delay.id} onClick={() => openDelayMessage(delay.endMessageId)}><td className="mono">{delay.clOrdId}</td><td>{delayKind !== "replay" && delay.flow ? <><span className={`fix-latency-kind fix-latency-kind--${delay.flow}`}>{LATENCY_FLOW_LABELS[delay.flow]}</span><small className="fix-latency-code mono">{delay.messageType}{delay.acceptanceExecType ? ` · 150=${delay.acceptanceExecType}` : ""}</small></> : <span className="mono">{delay.messageType}</span>}</td><td className="mono">{delay.startTime}</td><td className="mono">{delay.endTime}</td><td><strong className={delay.delayMs >= p95Delay ? "fix-delay-high" : ""}>{formatDelay(delay.delayMs)}</strong></td><td>{delay.fileName}</td></tr>)}</tbody></table></div>
              </> : <EmptyState message={delayKind === "legacy" ? "No v3.0.2 message-delay pairs were found in the currently filtered messages." : delayKind === "turnaround" ? `No ${latencyFlow === "all" ? "accepted New, Cancel, or Edit" : LATENCY_FLOW_LABELS[latencyFlow]} request pairs were found in the same FIX session.` : "No explicitly replayed messages with the same direction, type, and ClOrdID were found."} />}
            </section>
          ) : (
            <div className="fix-parser-layout">
              <section className="fix-message-browser">
                <div className="fix-filter-bar">
                  <label className="fix-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 4 4" /></svg><input value={journeySearch} onChange={(event) => setJourneySearch(event.target.value)} placeholder="Search ClOrdID, OrderID, account, or symbol…" /></label>
                </div>
                <div className="fix-results-head"><div><strong>{filteredJourneys.length.toLocaleString()} orders</strong><span> · correlated across {files.length} file{files.length === 1 ? "" : "s"}</span></div><span>Bridges a client log's OrigClOrdID to a market log's OrderID</span></div>
                <div className="fix-message-table-wrap">
                  <table className="fix-message-table">
                    <thead><tr><th>ClOrdID</th><th>OrderID</th><th>Account</th><th>Symbol</th><th>Messages</th><th>Files</th><th>Status</th></tr></thead>
                    <tbody>{filteredJourneys.map((journey) => (
                      <tr key={journey.id} className={selectedJourney?.id === journey.id ? "is-selected" : ""} onClick={() => setSelectedJourneyId(journey.id)}>
                        <td className="mono">{journey.clOrdId || "—"}</td>
                        <td className="mono">{journey.orderId || <span title="No market-side message with this ClOrdID has been uploaded yet">not yet assigned</span>}</td>
                        <td className="mono">{journey.account || "—"}</td>
                        <td className="mono">{journey.symbol || "—"}</td>
                        <td>{journey.messages.length}</td>
                        <td><small>{journey.files.join(", ")}</small></td>
                        <td>{journey.hasReject ? <Badge tone="bad">Rejected</Badge> : <Badge tone="good">Clean</Badge>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                  {filteredJourneys.length === 0 && <EmptyState message="No orders could be correlated yet. Upload both the client/inbound log and the market log — they're linked automatically wherever a message carries both a ClOrdID and an OrderID." />}
                </div>
              </section>

              <aside className="fix-inspector">
                {selectedJourney ? <>
                  <header><div><span>ORDER JOURNEY</span><h2>{selectedJourney.clOrdId || selectedJourney.orderId || "Order"}</h2><p className="mono">{selectedJourney.account || "No account"} · {selectedJourney.symbol || "No symbol"}</p></div>{selectedJourney.hasReject && <Badge tone="bad">Rejected</Badge>}</header>
                  {selectedJourney.metrics.length > 0 ? (
                    <dl className="fix-inspector__summary">
                      {selectedJourney.metrics.map((metric) => <div key={metric.label}><dt>{metric.label}</dt><dd className="mono">{formatDelay(metric.delayMs)}</dd></div>)}
                    </dl>
                  ) : <EmptyState message="Not enough of this order's lifecycle is in the uploaded files yet to compute a latency." />}
                  <div className="fix-tag-head"><strong>Merged timeline</strong><span>{selectedJourney.messages.length} messages</span></div>
                  <div className="fix-tag-list">{selectedJourney.messages.map((message) => (
                    <div key={message.id} onClick={() => openDelayMessage(message.id)} style={{ cursor: "pointer" }}>
                      <span className="fix-tag-number mono">{message.messageType}</span>
                      <span><strong>{message.messageTypeName}</strong><small>{message.fileName} · {shortTime(message.logTime)}</small></span>
                      <code>{message.orderStatus ? `OrdStatus ${message.orderStatus}` : message.execType ? `ExecType ${message.execType}` : message.direction}</code>
                    </div>
                  ))}</div>
                </> : <EmptyState message="Select an order to see its merged timeline." />}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
