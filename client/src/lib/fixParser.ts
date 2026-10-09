import { LEGACY_FIX_TAG_NAMES } from "./fixLegacyTagNames";

export type FixDirection = "IN" | "OUT" | "UNKNOWN";

export interface FixMessage {
  id: string;
  fileName: string;
  lineNumber: number;
  direction: FixDirection;
  logTime: string;
  logTimeMs: number | null;
  logTimeHasOffset?: boolean;
  beginString: string;
  messageType: string;
  messageTypeName: string;
  senderCompId: string;
  targetCompId: string;
  sequenceNumber: string;
  sendingTime: string;
  transactTime: string;
  clOrdId: string;
  origClOrdId: string;
  handleInstruction: string;
  deliverToCompId: string;
  account: string;
  symbol: string;
  orderId: string;
  execType: string;
  orderStatus: string;
  text: string;
  raw: string;
}

export interface FixTagDetail {
  tag: string;
  name: string;
  value: string;
  valueDescription: string;
}

export type FixDelayKind = "legacy" | "turnaround" | "replay";

export type FixOrderLatencyFlow = "new" | "cancel" | "replace";

export interface FixDelay {
  id: string;
  kind: FixDelayKind;
  clOrdId: string;
  messageType: string;
  startTime: string;
  endTime: string;
  delayMs: number;
  startMessageId: string;
  endMessageId: string;
  fileName: string;
  flow?: FixOrderLatencyFlow;
  requestType?: string;
  acceptanceExecType?: string;
}

export interface ParsedFixFile {
  fileName: string;
  totalLines: number;
  skippedLines: number;
  messages: FixMessage[];
}

export const FIX_MESSAGE_TYPES: Record<string, string> = {
  "0": "Heartbeat",
  "1": "Test Request",
  "2": "Resend Request",
  "3": "Reject",
  "4": "Sequence Reset",
  "5": "Logout",
  "6": "Indication of Interest",
  "7": "Advertisement",
  "8": "Execution Report",
  "9": "Order Cancel Reject",
  A: "Logon",
  B: "News",
  C: "Email",
  D: "Order — Single",
  E: "Order — List",
  f: "Security Status",
  F: "Order Cancel Request",
  G: "Order Cancel/Replace Request",
  H: "Order Status Request",
  h: "Trading Session Status",
  J: "Allocation",
  j: "Business Message Reject",
  K: "List Cancel Request",
  L: "List Execute",
  M: "List Status Request",
  N: "List Status",
  P: "Allocation ACK",
  Q: "Don't Know Trade",
  R: "Quote Request",
  S: "Quote",
  r: "Order Mass Cancel Report",
  U0001: "Opening Trade",
  U0002: "Trade",
  U0003: "Price",
  U0004: "Best Limits",
  U0005: "Instrument State Change",
  U0007: "Start of NSC session",
  U0008: "End of NSC session",
  U0016: "Group State Change",
  U0023: "News Message",
  U0030: "Theoretical Opening",
  U0032: "Opening Summary",
  U0033: "TCS Trade",
  U0037: "Static Thresholds",
  U0039: "Trading Day Timetables",
  U0050: "Start of Instrument Reference",
  U0051: "End of Instrument Reference",
  U0053: "Creation of Instrument Characteristics",
  U00A6: "Display of Bid or Offer",
  U00M4: "Request for Quote",
  U0100: "Start of feed",
  U0109: "Heartbeat",
  U1: "MCSD Allocation",
  UB1: "MCSD SS Allocation",
  UB1R: "MCSD SS Allocation Response",
  UBD: "MCSD SS Delete Allocation",
  UBDR: "MCSD SS Delete Allocation Response",
  UD: "MCSD Delete Allocation",
  UDR: "MCSD Delete Allocation Response",
  UR: "MCSD Allocation Response",
  US1: "MCSD SD Allocation",
  USR: "MCSD SD Allocation Response",
  UU: "MCSD Allocation Update",
  UUR: "MCSD Allocation Update Response",
};

export const FIX_TAG_NAMES: Record<string, string> = {
  ...LEGACY_FIX_TAG_NAMES,
  "1": "Account",
  "6": "Average Price",
  "7": "Begin Sequence Number",
  "8": "Begin String",
  "9": "Body Length",
  "10": "Checksum",
  "11": "Client Order ID",
  "14": "Cumulative Quantity",
  "15": "Currency",
  "16": "End Sequence Number",
  "17": "Execution ID",
  "18": "Execution Instructions",
  "20": "Execution Transaction Type",
  "21": "Handling Instruction",
  "22": "Security ID Source",
  "31": "Last Price",
  "32": "Last Quantity",
  "34": "Message Sequence Number",
  "35": "Message Type",
  "37": "Order ID",
  "38": "Order Quantity",
  "39": "Order Status",
  "40": "Order Type",
  "41": "Original Client Order ID",
  "43": "Possible Duplicate",
  "44": "Price",
  "48": "Security ID",
  "49": "Sender Comp ID",
  "52": "Sending Time",
  "54": "Side",
  "55": "Symbol",
  "56": "Target Comp ID",
  "58": "Text",
  "59": "Time In Force",
  "60": "Transaction Time",
  "76": "Execution Broker",
  "97": "Possible Resend",
  "98": "Encryption Method",
  "99": "Stop Price",
  "100": "Execution Destination",
  "102": "Cancel Reject Reason",
  "103": "Order Reject Reason",
  "109": "Client ID",
  "110": "Minimum Quantity",
  "115": "On Behalf Of Comp ID",
  "116": "On Behalf Of Sub ID",
  "122": "Original Sending Time",
  "128": "Deliver To Comp ID",
  "141": "Reset Sequence Number Flag",
  "150": "Execution Type",
  "151": "Leaves Quantity",
  "167": "Security Type",
  "198": "Secondary Order ID",
  "207": "Security Exchange",
  "336": "Trading Session ID",
  "354": "Encoded Text Length",
  "355": "Encoded Text",
  "371": "Referenced Tag ID",
  "372": "Referenced Message Type",
  "373": "Session Reject Reason",
  "434": "Cancel Reject Response To",
};

const ENUM_VALUES: Record<string, Record<string, string>> = {
  "20": { "0": "New", "1": "Cancel", "2": "Correct", "3": "Status" },
  "21": { "1": "Automated execution, private", "2": "Automated execution, public", "3": "Manual order" },
  "22": { "1": "CUSIP", "2": "SEDOL", "4": "ISIN", "5": "RIC", "8": "Exchange symbol", A: "Bloomberg symbol" },
  "35": FIX_MESSAGE_TYPES,
  "39": { "0": "New", "1": "Partially filled", "2": "Filled", "3": "Done for day", "4": "Canceled", "5": "Replaced", "6": "Pending cancel", "7": "Limit or better", "8": "Rejected", "9": "Suspended", A: "Pending new", B: "Calculated", C: "Expired", D: "Accepted for bidding", E: "Pending replace" },
  "40": { "1": "Market", "2": "Limit", "3": "Stop", "4": "Stop limit", "5": "Market on close", "6": "With or without", "7": "Limit or better", "8": "Limit with or without", "9": "On basis", A: "On close", B: "Limit on close", C: "Forex — Market", D: "Previously quoted", E: "Previously indicated", F: "Forex — Limit", G: "Forex — Swap", H: "Forex — Previously Quoted", I: "Funari", P: "Pegged", S: "Quote" },
  "43": { Y: "Yes", N: "No" },
  "54": { "1": "Buy", "2": "Sell", "3": "Buy minus", "4": "Sell plus", "5": "Sell short", "6": "Sell short exempt", "7": "Undisclosed", "8": "Cross", "9": "Cross short" },
  "59": { "0": "Day", "1": "Good till cancel", "2": "At opening", "3": "Immediate or cancel", "4": "Fill or kill", "5": "Good till crossing", "6": "Good till date" },
  "97": { Y: "Yes", N: "No" },
  "98": { "0": "None / other" },
  "102": { "0": "Too late to cancel", "1": "Unknown order", "2": "Broker option", "3": "Already pending cancel/replace" },
  "103": { "0": "Broker option", "1": "Unknown symbol", "2": "Exchange closed", "3": "Order exceeds limit", "4": "Too late to enter", "5": "Unknown order", "6": "Duplicate order", "7": "Duplicate verbal order", "8": "Stale order" },
  "141": { Y: "Yes", N: "No" },
  "150": { "0": "New", "1": "Partial fill", "2": "Fill", "3": "Done for day", "4": "Canceled", "5": "Replace", "6": "Pending cancel", "7": "Stopped", "8": "Rejected", "9": "Suspended", A: "Pending new", B: "Calculated", C: "Expired", D: "Restated", E: "Pending replace", F: "Trade", G: "Trade correct", H: "Trade cancel", I: "Order status" },
  "373": { "0": "Invalid tag number", "1": "Required tag missing", "2": "Tag not defined for message", "3": "Undefined tag", "4": "Tag without value", "5": "Value incorrect", "6": "Incorrect data format", "9": "CompID problem", "10": "SendingTime accuracy problem", "11": "Invalid message type" },
  "434": { "1": "Order Cancel Request", "2": "Order Cancel/Replace Request" },
  "10191": { "1": "Opening trade", "2": "Trade", "3": "Price", "4": "Best Limits", "5": "Instrument State Change", "6": "Start of NSC Session", "7": "End of NSC Session", "8": "Group State Change", "9": "Message RLC", "10": "Theoretical Opening", "11": "Opening summary", "12": "TCS Trade", "13": "Static thresholds", "14": "Trading day timetables", "15": "Creation of Instrument Characteristics", "16": "Display of Bid or Offer" },
};

function parseLogTime(value: string): number | null {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(value);
  if (!match) {
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(value)) return null;
    const normalized = value.replace(" ", "T");
    const result = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized) ? normalized : normalized + "Z");
    return Number.isFinite(result) ? result : null;
  }
  const fractionalMilliseconds = match[7] ? Number(`0.${match[7]}`) * 1000 : 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])) + fractionalMilliseconds;
}

function splitFixFields(raw: string): string[] {
  const normalized = raw.replace(/\^A/g, "\u0001");
  if (normalized.includes("\u0001")) return normalized.split("\u0001").filter(Boolean);
  return normalized.split("|").filter(Boolean);
}

function fieldsToMap(raw: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const field of splitFixFields(raw)) {
    const equalsAt = field.indexOf("=");
    if (equalsAt <= 0) continue;
    values.set(field.slice(0, equalsAt).trim(), field.slice(equalsAt + 1));
  }
  return values;
}

export function getFixTagValue(raw: string, tag: string): string {
  if (!tag.trim()) return "";
  const wanted = tag.trim();
  for (const field of splitFixFields(raw)) {
    const equalsAt = field.indexOf("=");
    if (equalsAt > 0 && field.slice(0, equalsAt).trim() === wanted) return field.slice(equalsAt + 1);
  }
  return "";
}

export function formatRawFix(raw: string): string {
  return splitFixFields(raw).join("  |  ");
}

export function parseFixTags(raw: string): FixTagDetail[] {
  return splitFixFields(raw).flatMap((field) => {
    const equalsAt = field.indexOf("=");
    if (equalsAt <= 0) return [];
    const tag = field.slice(0, equalsAt).trim();
    const value = field.slice(equalsAt + 1);
    return [{
      tag,
      name: FIX_TAG_NAMES[tag] ?? "Custom / unknown tag",
      value,
      valueDescription: ENUM_VALUES[tag]?.[value] ?? "",
    }];
  });
}

export function parseFixText(fileName: string, text: string, fileIndex = 0): ParsedFixFile {
  const messages: FixMessage[] = [];
  const cleaned = text.replace(/<br\s*\/?\s*>/gi, '\n').replace(/&(?:#0*1|#x0*1);/gi, '\u0001');
  const lines = cleaned.split(/\r?\n/).flatMap(line => line.split(/(?=8=FIX(?:T)?\.)/).filter(Boolean).map((part, index, all) => index > 0 && !all[0].includes('8=FIX') && index === 1 ? all[0] + part : part).filter((part, index, all) => index !== 0 || part.includes('8=FIX') || all.length === 1));
  let skippedLines = 0;

  lines.forEach((sourceLine, index) => {
    const line = sourceLine.trim();
    if (!line) return;
    const fixStart = line.indexOf("8=FIX");
    if (fixStart < 0) {
      skippedLines += 1;
      return;
    }

    const prefix = line.slice(0, fixStart).trim();
    const prefixMatch = /^(IN|OUT)\s+(\d{8}-\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/i.exec(prefix);
    const directionText = /\b(IN|OUT|RECEIVED|RECV|SENT|SEND)\b/i.exec(prefix)?.[1]?.toUpperCase();
    const direction = (prefixMatch?.[1]?.toUpperCase() ?? (directionText && ["IN", "RECEIVED", "RECV"].includes(directionText) ? "IN" : directionText ? "OUT" : "UNKNOWN")) as FixDirection;
    const logTime = prefixMatch?.[2] ?? /\d{8}-\d{2}:\d{2}:\d{2}(?:\.\d+)?|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/.exec(prefix)?.[0] ?? "";
    const content = line.slice(fixStart).trim();
    // FIX uses SOH as its field delimiter.
    // eslint-disable-next-line no-control-regex
    const end = /(?:\u0001|\||\^A)10=\d{3}(?:\u0001|\||\^A|$)/.exec(content);
    const raw = end ? content.slice(0, end.index + end[0].length).trim() : content.replace(/\s*\|\s*$/, '').trim();
    const tags = fieldsToMap(raw);
    const messageType = tags.get("35") ?? "?";

    messages.push({
      id: `${fileIndex}-${index + 1}`,
      fileName,
      lineNumber: index + 1,
      direction,
      logTime,
      logTimeMs: parseLogTime(logTime),
      logTimeHasOffset: /(?:Z|[+-]\d{2}:?\d{2})$/.test(logTime),
      beginString: tags.get("8") ?? "",
      messageType,
      messageTypeName: FIX_MESSAGE_TYPES[messageType] ?? "Unknown message",
      senderCompId: tags.get("49") ?? "",
      targetCompId: tags.get("56") ?? "",
      sequenceNumber: tags.get("34") ?? "",
      sendingTime: tags.get("52") ?? "",
      transactTime: tags.get("60") ?? "",
      clOrdId: tags.get("11") ?? "",
      origClOrdId: tags.get("41") ?? "",
      handleInstruction: tags.get("21") ?? "",
      deliverToCompId: tags.get("128") ?? "",
      account: tags.get("1") ?? "",
      symbol: tags.get("55") ?? tags.get("48") ?? "",
      orderId: tags.get("37") ?? "",
      execType: tags.get("150") ?? "",
      orderStatus: tags.get("39") ?? "",
      text: tags.get("58") ?? "",
      raw,
    });
  });

  return { fileName, totalLines: lines.length, skippedLines, messages };
}

function timeOf(message: FixMessage): number | null {
  return message.logTimeMs;
}

/**
 * Reproduces FIXLogViewer v3.0.2 Message Delay:
 * D creates an order row (respecting its HandlInst rules), F/G extend an existing
 * OrigClOrdID chain, and the first 8 or 9 for that ClOrdID closes the delay.
 */
export function computeLegacyMessageDelays(messages: readonly FixMessage[]): FixDelay[] {
  const pending = new Map<string, FixMessage>();
  const completed = new Set<string>();
  const result: FixDelay[] = [];
  const ordered = messages
    .filter((message) => message.clOrdId && timeOf(message) !== null)
    .sort((left, right) => left.logTime.localeCompare(right.logTime));

  for (const message of ordered) {
    const direction = message.direction.toLocaleLowerCase();
    const isLegacyNewOrder = message.messageType === "D" && (
      (direction === "in" && message.handleInstruction === "1")
      || (direction === "out" && (!message.handleInstruction || message.handleInstruction === "1"))
    );

    if (isLegacyNewOrder) {
      if (!pending.has(message.clOrdId)) pending.set(message.clOrdId, message);
      continue;
    }

    if (message.messageType === "F" || message.messageType === "G") {
      if (message.origClOrdId && pending.has(message.origClOrdId) && !pending.has(message.clOrdId)) {
        pending.set(message.clOrdId, message);
      }
      continue;
    }

    if ((message.messageType !== "8" && message.messageType !== "9") || completed.has(message.clOrdId)) continue;
    const request = pending.get(message.clOrdId);
    if (!request) continue;
    const startMs = timeOf(request);
    const endMs = timeOf(message);
    if (startMs === null || endMs === null || endMs < startMs) continue;
    const flow: FixOrderLatencyFlow = request.messageType === "F" ? "cancel" : request.messageType === "G" ? "replace" : "new";
    result.push({
      id: `legacy-${request.id}-${message.id}`,
      kind: "legacy",
      clOrdId: request.clOrdId,
      messageType: `${request.messageType} → ${message.messageType}`,
      startTime: request.logTime,
      endTime: message.logTime,
      delayMs: endMs - startMs,
      startMessageId: request.id,
      endMessageId: message.id,
      fileName: message.fileName,
      flow,
      requestType: request.messageType,
      acceptanceExecType: message.execType,
    });
    completed.add(message.clOrdId);
  }
  return result;
}

export function computeTurnaroundDelays(messages: readonly FixMessage[]): FixDelay[] {
  const flowByRequest: Record<string, FixOrderLatencyFlow> = {
    D: "new",
    F: "cancel",
    G: "replace",
  };
  const acceptanceExecType: Record<FixOrderLatencyFlow, string> = {
    new: "0",
    cancel: "4",
    replace: "5",
  };
  const pending = new Map<string, FixMessage[]>();
  const result: FixDelay[] = [];
  const ordered = messages.filter((message) => timeOf(message) !== null).sort((left, right) => (timeOf(left) ?? 0) - (timeOf(right) ?? 0));

  for (const message of ordered) {
    const requestFlow = flowByRequest[message.messageType];
    if (requestFlow && message.clOrdId) {
      const key = `${message.fileName}|${message.clOrdId}`;
      const requests = pending.get(key) ?? [];
      requests.push(message);
      pending.set(key, requests);
      continue;
    }

    // Only a successful ExecutionReport is an acceptance. Rejects, partial fills,
    // fills, status responses, and pending states must not change order latency.
    if (message.messageType !== "8" || !message.execType) continue;
    const responseIds = [...new Set([message.clOrdId, message.origClOrdId].filter(Boolean))];
    let request: FixMessage | undefined;
    let matchedKey = "";
    let matchedIndex = -1;

    for (const responseId of responseIds) {
      const key = `${message.fileName}|${responseId}`;
      const requests = pending.get(key);
      if (!requests) continue;
      for (let index = requests.length - 1; index >= 0; index -= 1) {
        const candidate = requests[index];
        const flow = flowByRequest[candidate.messageType];
        if (candidate.direction === message.direction || acceptanceExecType[flow] !== message.execType) continue;
        request = candidate;
        matchedKey = key;
        matchedIndex = index;
        break;
      }
      if (request) break;
    }

    if (!request) continue;
    const startMs = timeOf(request);
    const endMs = timeOf(message);
    if (startMs === null || endMs === null || endMs < startMs) continue;
    const flow = flowByRequest[request.messageType];
    result.push({
      id: `turnaround-${request.id}-${message.id}`,
      kind: "turnaround",
      clOrdId: request.clOrdId,
      messageType: `${request.messageType} → ${message.messageType}`,
      startTime: request.logTime,
      endTime: message.logTime,
      delayMs: endMs - startMs,
      startMessageId: request.id,
      endMessageId: message.id,
      fileName: message.fileName,
      flow,
      requestType: request.messageType,
      acceptanceExecType: message.execType,
    });
    const requests = pending.get(matchedKey);
    if (requests) {
      requests.splice(matchedIndex, 1);
      if (requests.length === 0) pending.delete(matchedKey);
    }
  }
  return result;
}

// ---- Cross-log order journey: correlate an inbound client log with a separate market/exchange
// log, so uploading both together produces one merged timeline per order plus latency, instead of
// two disconnected message lists. This is what OrderJourneyPage / the FIX Parser's "Order journey"
// tab uses when more than one file is uploaded.
//
// The two logs use different keys for the same order: the client-facing log carries ClOrdID (11)
// and, on amendments, OrigClOrdID (41); the market/exchange log is keyed by OrderID (37) and often
// never echoes the client's ClOrdID at all. The bridge between them is whichever message DOES
// carry both — typically the first ExecutionReport that assigns an OrderID for a given ClOrdID
// chain. Once that bridge is found, every other message carrying that OrderID (even with no
// ClOrdID of its own) is attached to the same journey, regardless of which uploaded file it came
// from.

export interface OrderJourneyMetric {
  label: string;
  fromMessageId: string;
  toMessageId: string;
  fromTime: string;
  toTime: string;
  delayMs: number;
}

export interface OrderJourney {
  id: string;
  /** Root Client Order ID for this journey (tag 11 of the original New Order), if the client log
   * that created it was part of what was uploaded. */
  clOrdId: string | null;
  /** Market/exchange Order ID (tag 37), once assigned. */
  orderId: string | null;
  account: string;
  symbol: string;
  files: string[];
  /** Every message belonging to this order, merged across all uploaded files and sorted by time. */
  messages: FixMessage[];
  metrics: OrderJourneyMetric[];
  hasReject: boolean;
}

const TERMINAL_EXEC_TYPES = new Set(["2", "4", "8", "C", "H"]); // Fill, Canceled, Rejected, Expired, Trade cancel
const TERMINAL_ORD_STATUSES = new Set(["2", "4", "8", "C"]); // Filled, Canceled, Rejected, Expired

function isTerminal(message: FixMessage): boolean {
  return TERMINAL_EXEC_TYPES.has(message.execType) || TERMINAL_ORD_STATUSES.has(message.orderStatus) || message.messageType === "9" || message.messageType === "j";
}

function isRejection(message: FixMessage): boolean {
  return message.messageType === "3" || message.messageType === "9" || message.messageType === "j" || message.execType === "8" || message.orderStatus === "8";
}

/**
 * Union-find over ClOrdID chains: a New Order (D) opens a chain under its own ClOrdID; a Cancel
 * (F) or Cancel/Replace (G) referencing OrigClOrdID joins that same chain under its new ClOrdID.
 * This mirrors computeLegacyMessageDelays' chain logic but is direction/file-agnostic, since the
 * whole point here is joining messages that live in different uploaded files.
 */
function buildClOrdChains(messages: readonly FixMessage[]): { find: (id: string) => string; known: (id: string) => boolean } {
  const parent = new Map<string, string>();
  function find(id: string): string {
    let current = id;
    while (parent.get(current) && parent.get(current) !== current) current = parent.get(current)!;
    return current;
  }
  function union(a: string, b: string): void {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  }
  for (const message of messages) {
    if (message.clOrdId && !parent.has(message.clOrdId)) parent.set(message.clOrdId, message.clOrdId);
  }
  for (const message of messages) {
    if (message.clOrdId && message.origClOrdId) {
      if (!parent.has(message.origClOrdId)) parent.set(message.origClOrdId, message.origClOrdId);
      union(message.origClOrdId, message.clOrdId);
    }
  }
  return { find, known: (id: string) => parent.has(id) };
}

export function correlateOrderJourneys(files: readonly ParsedFixFile[]): OrderJourney[] {
  const ordered = files
    .flatMap((file) => file.messages)
    .filter((message) => timeOf(message) !== null)
    .sort((left, right) => (timeOf(left) ?? 0) - (timeOf(right) ?? 0));

  const chains = buildClOrdChains(ordered);

  // Bridge: the first message (in time order) that carries both a ClOrdID/OrigClOrdID belonging
  // to a known chain AND an OrderID assigns that OrderID to the chain permanently.
  const orderIdToClOrdRoot = new Map<string, string>();
  for (const message of ordered) {
    if (!message.orderId) continue;
    const clOrd = message.clOrdId || message.origClOrdId;
    if (clOrd && chains.known(clOrd) && !orderIdToClOrdRoot.has(message.orderId)) {
      orderIdToClOrdRoot.set(message.orderId, chains.find(clOrd));
    }
  }

  function journeyKey(message: FixMessage): string | null {
    const clOrd = message.clOrdId || message.origClOrdId;
    if (clOrd && chains.known(clOrd)) return `cl:${chains.find(clOrd)}`;
    if (message.orderId && orderIdToClOrdRoot.has(message.orderId)) return `cl:${orderIdToClOrdRoot.get(message.orderId)}`;
    if (message.orderId) return `order:${message.orderId}`;
    return null;
  }

  const groups = new Map<string, FixMessage[]>();
  for (const message of ordered) {
    const key = journeyKey(message);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(message);
    else groups.set(key, [message]);
  }

  const journeys: OrderJourney[] = [];
  for (const [key, groupMessages] of groups) {
    const clOrdId = key.startsWith("cl:") ? key.slice(3) : (groupMessages.find((m) => m.clOrdId)?.clOrdId ?? null);
    const orderId = groupMessages.find((m) => m.orderId)?.orderId ?? null;
    const account = groupMessages.find((m) => m.account)?.account ?? "";
    const symbol = groupMessages.find((m) => m.symbol)?.symbol ?? "";
    const files_ = [...new Set(groupMessages.map((m) => m.fileName))];

    const metrics: OrderJourneyMetric[] = [];
    const submit = groupMessages.find((m) => m.messageType === "D") ?? groupMessages[0];
    const assigned = groupMessages.find((m) => m.orderId && timeOf(m) !== null && (timeOf(m) ?? 0) >= (timeOf(submit) ?? 0));
    const terminal = [...groupMessages].reverse().find((m) => isTerminal(m));

    if (submit && assigned && assigned.id !== submit.id) {
      const startMs = timeOf(submit);
      const endMs = timeOf(assigned);
      if (startMs !== null && endMs !== null && endMs >= startMs) {
        metrics.push({
          label: "Client submit → order ID assigned",
          fromMessageId: submit.id,
          toMessageId: assigned.id,
          fromTime: submit.logTime,
          toTime: assigned.logTime,
          delayMs: endMs - startMs,
        });
      }
    }
    if (assigned && terminal && terminal.id !== assigned.id) {
      const startMs = timeOf(assigned);
      const endMs = timeOf(terminal);
      if (startMs !== null && endMs !== null && endMs >= startMs) {
        metrics.push({
          label: "Order ID assigned → final state",
          fromMessageId: assigned.id,
          toMessageId: terminal.id,
          fromTime: assigned.logTime,
          toTime: terminal.logTime,
          delayMs: endMs - startMs,
        });
      }
    }
    if (submit && terminal && terminal.id !== submit.id) {
      const startMs = timeOf(submit);
      const endMs = timeOf(terminal);
      if (startMs !== null && endMs !== null && endMs >= startMs) {
        metrics.push({
          label: "Full order lifetime",
          fromMessageId: submit.id,
          toMessageId: terminal.id,
          fromTime: submit.logTime,
          toTime: terminal.logTime,
          delayMs: endMs - startMs,
        });
      }
    }

    journeys.push({
      id: key,
      clOrdId,
      orderId,
      account,
      symbol,
      files: files_,
      messages: groupMessages,
      metrics,
      hasReject: groupMessages.some((m) => isRejection(m)),
    });
  }

  return journeys.sort((left, right) => (timeOf(left.messages[0]) ?? 0) - (timeOf(right.messages[0]) ?? 0));
}

export function computeReplayDelays(messages: readonly FixMessage[]): FixDelay[] {
  const firstByKey = new Map<string, FixMessage>();
  const result: FixDelay[] = [];
  const ordered = messages.filter((message) => timeOf(message) !== null).sort((left, right) => (timeOf(left) ?? 0) - (timeOf(right) ?? 0));

  for (const message of ordered) {
    if (!message.clOrdId) continue;
    const key = `${message.fileName}|${message.direction}|${message.messageType}|${message.clOrdId}`;
    const first = firstByKey.get(key);
    if (!first) {
      firstByKey.set(key, message);
      continue;
    }
    const explicitlyReplayed = getFixTagValue(message.raw, "43") === "Y" || getFixTagValue(message.raw, "97") === "Y";
    if (!explicitlyReplayed) continue;
    const startMs = timeOf(first);
    const endMs = timeOf(message);
    if (startMs === null || endMs === null || endMs < startMs) continue;
    result.push({
      id: `replay-${first.id}-${message.id}`,
      kind: "replay",
      clOrdId: message.clOrdId,
      messageType: message.messageType,
      startTime: first.logTime,
      endTime: message.logTime,
      delayMs: endMs - startMs,
      startMessageId: first.id,
      endMessageId: message.id,
      fileName: message.fileName,
    });
  }
  return result;
}
