import { getFixTagValue, parseFixText, type FixMessage, type ParsedFixFile } from "./fixParser";

export type LogLeg = "inbound" | "market" | "unassigned";
export interface LogConfig { leg: LogLeg; utcOffsetMinutes: number }
export interface JourneyEvent { message: FixMessage; leg: LogLeg; timestamp: number | null }
export interface JourneyLegLatency { label: string; delayMs: number | null; from: string | null; to: string | null; reason: string }
export interface UnifiedJourney { id: string; ids: string[]; events: JourneyEvent[]; warnings: string[];
  flows: { request: FixMessage; metrics: JourneyLegLatency[] }[] }
const validId = (id: string) => id && !["NONE", "0", "NULL", "N/A"].includes(id.toUpperCase());
const replay = (m: FixMessage) => getFixTagValue(m.raw, "43") === "Y" || getFixTagValue(m.raw, "97") === "Y";
export function eventDescription(event: JourneyEvent): string {
  const m = event.message;
  const endpoint = event.leg === "inbound" ? m.direction === "IN" ? "Client → EFG" : m.direction === "OUT" ? "EFG → client" : "Client leg · direction unknown"
    : event.leg === "market" ? m.direction === "OUT" ? "EFG → market" : m.direction === "IN" ? "Market → EFG" : "Market leg · direction unknown" : "Unassigned log";
  const status = m.execType === "8" || m.orderStatus === "8" ? "Rejected" : m.execType === "F" || ["1", "2"].includes(m.execType) ? "Execution / fill"
    : m.execType === "0" ? "New accepted" : m.execType === "4" ? "Cancelled" : m.execType === "5" ? "Replaced" : m.messageTypeName;
  return `${endpoint} · ${status}${replay(m) ? " · replay" : ""}`;
}

/** Scope local IDs by log, trading date and FIX session; cross-leg joins require an ID bridge.
 * Ambiguous cross-leg candidates stay separate. Symbol/account alone never join orders. */
export function buildUnifiedJourneys(files: readonly ParsedFixFile[], config: Record<string, LogConfig>, clocksAligned: boolean,
  manualLinks: readonly [string, string][] = []): UnifiedJourney[] {
  const events: JourneyEvent[] = files.flatMap(file => file.messages.map(message => ({ message,
    leg: config[file.fileName]?.leg ?? "unassigned",
    timestamp: message.logTimeMs === null ? null : message.logTimeMs - (message.logTimeHasOffset ? 0 : config[file.fileName]?.utcOffsetMinutes ?? 0) * 60000 })));
  const parent = new Map<string, string>();
  function find(key: string): string {
    if (!parent.has(key)) parent.set(key, key);
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let current = key;
    while (parent.get(current) !== current) { const next = parent.get(current)!; parent.set(current, root); current = next; }
    return root;
  }
  function join(a: string, b: string) { const x = find(a), y = find(b); if (x !== y) parent.set(y, x); }
  const idValues = (m: FixMessage) => [m.clOrdId, m.origClOrdId, m.orderId].filter(validId);
  function keys(e: JourneyEvent): string[] {
    const m = e.message;
    // Missing dates must not merge IDs across unrelated files/days. They remain local to file.
    const day = e.timestamp === null ? m.sendingTime.slice(0, 8) || "undated" : new Date(e.timestamp).toISOString().slice(0, 10).replaceAll("-", "");
    const session = [m.senderCompId, m.targetCompId].sort().join("/");
    const scope = JSON.stringify([m.fileName, day, session]);
    return [["cl", m.clOrdId], ["cl", m.origClOrdId], ["order", m.orderId]].filter(([, value]) => validId(value)).map(([kind, value]) => `${scope}:${kind}:${value}`);
  }
  const eventKeys = new Map(events.map(event => [event.message.id, keys(event)]));
  for (const e of events) { const k = eventKeys.get(e.message.id)!; for (const key of k) join(k[0], key); }
  const local = new Map<string, JourneyEvent[]>();
  for (const e of events) { const k = eventKeys.get(e.message.id)!; if (!k.length) continue; const root = find(k[0]); const list = local.get(root) ?? []; list.push(e); local.set(root, list); }
  const groupWarnings = new Map<string, string[]>();
  const marketGroups = [...local].filter(([, list]) => list.some(e => e.leg === "market"));
  const inboundGroups = [...local].filter(([, list]) => list.some(e => e.leg === "inbound"));
  const matches = new Map<string, string[]>();
  const day = (e: JourneyEvent) => e.timestamp === null ? e.message.sendingTime.slice(0, 8) : new Date(e.timestamp).toISOString().slice(0, 10).replaceAll("-", "");
  const ids = (list: JourneyEvent[]) => new Set(list.flatMap(e => idValues(e.message)));
  const marketByKey = new Map<string, Set<string>>();
  const marketByRoot = new Map(marketGroups);
  for (const [root, list] of marketGroups) for (const e of list) for (const id of idValues(e.message)) {
    const key = JSON.stringify([day(e), id]);
    const roots = marketByKey.get(key) ?? new Set<string>(); roots.add(root); marketByKey.set(key, roots);
  }
  for (const [root, list] of inboundGroups) {
    const candidates = new Set<string>();
    const symbols = new Set(list.map(e => e.message.symbol).filter(Boolean));
    for (const e of list) {
      if (!day(e)) continue;
      for (const id of idValues(e.message)) {
        const linkedIds = [id, ...manualLinks.filter(([x]) => x === id).map(([, y]) => y)];
        for (const linkedId of linkedIds) for (const key of marketByKey.get(JSON.stringify([day(e), linkedId])) ?? []) {
          const other = marketByRoot.get(key)!;
          const otherSymbols = other.map(x => x.message.symbol).filter(Boolean);
          const explicit = manualLinks.some(([x, y]) => x === id && y === linkedId);
          if (explicit || !symbols.size || !otherSymbols.length || otherSymbols.some(symbol => symbols.has(symbol))) candidates.add(key);
        }
      }
    }
    matches.set(root, [...candidates]);
  }
  const candidateCounts = new Map<string, number>();
  for (const values of matches.values()) for (const key of values) candidateCounts.set(key, (candidateCounts.get(key) ?? 0) + 1);
  for (const [root, candidates] of matches) {
    const unique = candidates.length === 1 && candidateCounts.get(candidates[0]) === 1;
    if (unique) join(root, candidates[0]);
    else if (candidates.length) groupWarnings.set(root, ["Ambiguous cross-log ID bridge; candidates remain separate. Narrow files/sessions or supply a unique explicit mapping."]);
  }
  const groups = new Map<string, JourneyEvent[]>();
  for (const [key, list] of local) { const root = find(key); groups.set(root, [...(groups.get(root) ?? []), ...list]); }
  const warningsByRoot = new Map<string, string[]>();
  for (const [root, warnings] of groupWarnings) {
    const id = find(root); warningsByRoot.set(id, [...(warningsByRoot.get(id) ?? []), ...warnings]);
  }
  return [...groups].map(([id, list]) => {
    const ordered = list.sort((a, b) => (a.timestamp ?? Infinity) - (b.timestamp ?? Infinity) || a.message.lineNumber - b.message.lineNumber);
    const warnings = [...new Set(warningsByRoot.get(id) ?? [])];
    if (!ordered.some(e => e.leg === "inbound") || !ordered.some(e => e.leg === "market")) warnings.push("Only one leg matched. Upload the other log or add an explicit ID mapping; no match is inferred from symbol/account.");
    if (ordered.some(e => e.timestamp === null)) warnings.push("Some log timestamps are missing. Messages are retained; affected latency is unavailable.");
    if (ordered.some(e => e.message.direction === "UNKNOWN")) warnings.push("Some directions are unknown. Their message flow cannot be assigned automatically.");
    if (!clocksAligned) warnings.push("Cross-log latency requires confirmation that log clocks are aligned after UTC offsets.");
    const requests = ordered.filter(e => e.leg === "inbound" && e.message.direction === "IN" && ["D", "F", "G"].includes(e.message.messageType) && !replay(e.message));
    const usedRequests = new Set<string>();
    const flows = requests.map(request => {
      const req = request.message;
      const requestIndex = requests.indexOf(request);
      const nextTime = requests[requestIndex + 1]?.timestamp ?? Infinity;
      const observed = (e: JourneyEvent) => e.timestamp !== null && request.timestamp !== null && e.timestamp >= request.timestamp && e.timestamp < nextTime;
      const marketRequests = ordered.filter(e => e.leg === "market" && e.message.direction === "OUT" && e.message.messageType === req.messageType && !replay(e.message) && !usedRequests.has(e.message.id));
      const exact = marketRequests.filter(e => e.message.clOrdId === req.clOrdId || manualLinks.some(([x, y]) => x === req.clOrdId && y === e.message.clOrdId));
      const byTime = marketRequests.filter(observed);
      const sent = exact.length === 1 ? exact[0] : byTime.length === 1 && clocksAligned ? byTime[0] : null;
      if (sent) usedRequests.add(sent.message.id);
      if (sent && exact.length !== 1) {
        const warning = "A rewritten request ID was paired by unique message type/time inside the bridged order chain. Verify the source messages or supply the explicit request-ID mapping.";
        if (!warnings.includes(warning)) warnings.push(warning);
      }
      const response = (e: JourneyEvent, r: FixMessage) => {
        const m = e.message;
        if (replay(m) || !m.clOrdId || m.clOrdId !== r.clOrdId) return false;
        if (m.messageType === "9" || m.messageType === "j") return true;
        if (m.messageType !== "8") return false;
        return m.execType === "8" || m.orderStatus === "8" || m.execType === ({ D: "0", F: "4", G: "5" }[r.messageType]);
      };
      const after = (e: JourneyEvent, r: JourneyEvent) => r.timestamp !== null && e.timestamp !== null && e.timestamp >= r.timestamp;
      const marketReply = sent ? ordered.find(e => e.leg === "market" && e.message.direction === "IN" && response(e, sent.message) && after(e, sent)) ?? null : null;
      const clientReply = ordered.find(e => e.leg === "inbound" && e.message.direction === "OUT" && response(e, req) && after(e, request)) ?? null;
      const metric = (label: string, a: JourneyEvent | null, b: JourneyEvent | null): JourneyLegLatency => {
        let reason = "";
        if (!a || !b) reason = "Endpoint missing or request mapping ambiguous";
        else if (a.timestamp === null || b.timestamp === null) reason = "Missing log timestamp";
        else if (a.message.fileName !== b.message.fileName && !clocksAligned) reason = "Log clocks not confirmed aligned";
        else if (b.timestamp < a.timestamp) reason = "Reversed timestamps / check clock alignment";
        return { label, delayMs: reason ? null : b!.timestamp! - a!.timestamp!, from: a?.message.id ?? null, to: b?.message.id ?? null, reason };
      };
      return { request: req, metrics: [
        metric("EFG internal forwarding", request, sent), metric("EFG ↔ market response turnaround", sent, marketReply),
        metric("EFG internal response forwarding", marketReply, clientReply), metric("Client-facing gateway response turnaround", request, clientReply),
      ] };
    });
    return { id, ids: [...ids(ordered)], events: ordered, warnings, flows };
  }).sort((a, b) => (a.events[0]?.timestamp ?? Infinity) - (b.events[0]?.timestamp ?? Infinity));
}

export function sampleJourneyFiles(): ParsedFixFile[] {
  const line = (direction: string, time: string, body: string) => `${direction} 20261009-09:00:00.${time} 8=FIX.4.4|${body}|10=000|`;
  return [parseFixText("SAMPLE-inbound.log", [
    line("IN", "000", "35=D|49=CLIENT|56=EFG|11=CLIENT-100|55=DEMO|38=100|54=1"),
    line("OUT", "015", "35=8|49=EFG|56=CLIENT|11=CLIENT-100|37=EFG-200|150=0|39=0|55=DEMO"),
    line("OUT", "105", "35=8|49=EFG|56=CLIENT|11=CLIENT-100|37=EFG-200|150=F|39=2|32=100|31=10|55=DEMO"),
  ].join("\n"), 901), parseFixText("SAMPLE-market.log", [
    line("OUT", "003", "35=D|49=EFG|56=MARKET|11=EFG-200|55=DEMO|38=100|54=1"),
    line("IN", "012", "35=8|49=MARKET|56=EFG|11=EFG-200|37=MKT-300|150=0|39=0|55=DEMO"),
    line("IN", "100", "35=8|49=MARKET|56=EFG|11=EFG-200|37=MKT-300|150=F|39=2|32=100|31=10|55=DEMO"),
  ].join("\n"), 902)];
}
