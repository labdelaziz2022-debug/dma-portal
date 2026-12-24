// Shared API envelope + domain types. Mirrors the contract in SPEC.md exactly.
// One envelope shape is used by every screen GET endpoint.

export interface ApiResponse<T> {
  data: T[];
  lastUpdatedUtc: string; // ISO
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
  appliedScope: Record<string, unknown>;
  warnings: string[];
}

export type Role = "admin" | "et_member" | "brokerage_support";

export type ScreenKey =
  | "overview"
  | "orders"
  | "analysis"
  | "broker-client-analysis"
  | "atdl-analysis"
  | "performance"
  | "monitoring"
  | "service-monitoring"
  | "service-management"
  | "tasks"
  | "investigation"
  | "codes"
  | "fix-parser"
  | "router"
  | "b2broker"
  | "local-brokers"
  | "securities"
  | "business-logic"
  | "access-control";

export interface SessionUser {
  access?:{screens:string[];markets:number[];cancelMarkets:number[];allMarkets:boolean};
  isSuperAdmin?: boolean;
  id: string;
  email: string;
  role: Role;
  desks: string[];
  canRevealNin: boolean;
  displayName?: string;
}

export type TeamTaskStatus = "todo" | "in-progress" | "blocked" | "done";
export type TeamTaskPriority = "low" | "normal" | "high" | "urgent";

export interface TaskFollowUp {
  mode: 'hourly' | 'daily' | 'after-hours' | 'date';
  audience: 'team' | 'user';
  userId: string | null;
  hours: number;
  atUtc: string | null;
}
export interface TaskReminder {
  id: string; taskId: string; title: string; createdAtUtc: string;
  audience: 'team' | 'user'; userId: string | null; acknowledgedBy: string[];
}

export interface TeamTask {
  followUp?: TaskFollowUp | null;
  nextFollowUpAtUtc?: string | null;
  id: string;
  title: string;
  description: string;
  assignee: string;
  priority: TeamTaskPriority;
  status: TeamTaskStatus;
  dueAtUtc: string | null;
  createdById: string;
  createdByName: string;
  createdByEmail: string;
  createdAtUtc: string;
  updatedAtUtc: string;
  completedAtUtc: string | null;
}

export interface TeamTaskInput {
  followUp?: TaskFollowUp | null;
  title: string;
  description: string;
  assignee: string;
  priority: TeamTaskPriority;
  status: TeamTaskStatus;
  dueAtUtc: string | null;
}

export interface TaskTeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface TasksReference {
  teamMembers: TaskTeamMember[];
}

export interface DevLoginResponse {
  token: string;
  user: SessionUser;
}

// ---------------------------------------------------------------------------
// 1. Overview
// ---------------------------------------------------------------------------

export interface SystemHealthEntry {
  system: "EFG ET Portal" | "Inbound Router" | "B2Broker Config";
  status: "healthy" | "degraded" | "down";
  message: string;
}

export interface RoutingFlowStage {
  stage: string;
  count: number;
}

export interface OverviewData {
  ordersToday: number;
  successfullyRouted: number;
  rejectedOrders: number;
  activeB2BrokerProfiles: number;
  suspendedB2BrokerProfiles: number;
  systemHealth: SystemHealthEntry[];
  latestOrders: OrderRow[];
  routingFlow: RoutingFlowStage[];
}

// ---------------------------------------------------------------------------
// 2. DMA orders
// ---------------------------------------------------------------------------

export interface OrderRow {clientId?:number|null;internationalBrokerId?:number|null;internationalBrokerName?:string|null;adviserName?:string|null;
  orderId: string;
  marketId: number;
  securityId: number;
  orderType: string;
  hubName: string;
  b2bBroker: string;
  localBrokerCode: string | null;
  account: string;
  clientName: string;
  market: string;
  stock: string;
  quantity: number;
  price: number;
  executedQuantity: number;
  executionCount: number;
  orderStatus: string;
  fixStatus: string;
  orderExpiryTerm: string;
  expiryDate: string | null;
  executionTerm: string;
  ib: string;
  orderTime: string; // ISO
  bloombergCode: string | null;
  reutersId: string | null;
  sedol: string | null;
  isin: string | null;
  exchangeSymbol: string | null;
  rejectReason: string | null;
}

export interface OrderExecutionRow {
  executionId: string;
  operationNumber: string;
  operationTime: string;
  lastShares: number;
  price: number;
  cumulativeQuantity: number;
  fillNumber: number;
}

export type OrderTextFilterMode = "contains" | "in" | "exclude";
export type OrderNumberFilterMode = "equals" | "in" | "exclude" | "gte" | "lte";
export type OrderSelectFilterMode = "in" | "exclude";
export type OrderDateFilterMode = "on" | "before" | "after";

export interface OrdersQueryParams {
  facet?:string; grid?:string;
  source?: "today" | "historical";
  fromUtc?: string;
  toUtc?: string;
  hubId?: string;
  b2bBrokerId?: string;
  orderStatusId?: string;
  marketId?: string;
  marketMode?: OrderSelectFilterMode;
  orderSideId?: string;
  orderSideMode?: OrderSelectFilterMode;
  account?: string;
  accountMode?: OrderTextFilterMode;
  clientName?: string;
  clientNameMode?: OrderTextFilterMode;
  internationalBrokerSearch?: string;
  internationalBrokerSearchMode?: OrderTextFilterMode;
  securityId?: string;
  securitySearch?: string;
  securitySearchMode?: OrderTextFilterMode;
  status?: string;
  statusMode?: OrderSelectFilterMode;
  ib?: string;
  clientListScope?: string;
  cursorOrderDateTime?: string;
  cursorOrderId?: string;
  page?: number;
  pageSize?: number;
  orderId?: string;
  orderIdMode?: OrderTextFilterMode;
  orderDate?: string;
  orderDateMode?: OrderDateFilterMode;
  quantity?: string;
  quantityMode?: OrderNumberFilterMode;
  executedQuantity?: string;
  executedQuantityMode?: OrderNumberFilterMode;
  price?: string;
  priceMode?: OrderNumberFilterMode;
  b2bBrokerSearch?: string;
  b2bBrokerSearchMode?: OrderTextFilterMode;
  localBrokerSearch?: string;
  localBrokerSearchMode?: OrderTextFilterMode;
  fixStatusSearch?: string;
  fixStatusSearchMode?: OrderTextFilterMode;
  rejectionReasonSearch?: string;
  rejectionReasonSearchMode?: OrderTextFilterMode;
  executionState?: "unexecuted" | "partial" | "completed";
  refresh?: number;
  search?: string;
  sortBy?: string;
  sortDir?: "asc" | "desc";
}

export interface OrdersSummary {
  matchingOrders: number;
  orderedQuantity: number;
  executedQuantity: number;
  executionCount: number;
  completedOrders: number;
}

export interface OrdersResponse extends ApiResponse<OrderRow> {
  values?:string[];
  summary: OrdersSummary;
}

export interface ScopeB2Broker {
  b2bBrokerId: string;
  code: string; // raw code / Tag115
}

export interface ScopeHub {
  hubId: string;
  hubName: string;
  b2bBrokers: ScopeB2Broker[];
}

export interface ScopeClientListGroup {
  groupId: string;
  name: string;
  side: "buy" | "sell";
  rawCodes: string[];
}

export interface OrdersScope {
  hubs: ScopeHub[];
  clientListGroups: ScopeClientListGroup[];
  markets: { marketId: number; code: string; name: string }[];
  statuses: { orderStatusId: number; name: string }[];
  sides: { orderSideId: number; name: string }[];
}

export interface LocalBrokerMarketRow {
  localBrokerMarketId: string;
  marketId: number;
  market: string;
  marketName: string;
  localBrokerId: string;
  localBrokerCode: string;
  localBrokerSuspended: boolean;
  b2bBrokerId: string | null;
  b2bBroker: string | null;
  isDefault: boolean;
  securityCodeTypeId: string | null;
  symbolCodeTypeId: string | null;
  marketCodeTypeId: string | null;
  accountCodeTypeId: string | null;
  destinationHubId: string | null;
  fixProtocolVersionId: string | null;
}

export type AccountCodeSearchKind = "codes" | "client";
export type AccountCodeMatchMode = "exact" | "contains" | "starts-with" | "ends-with";
export type AccountCodeResultStatus = "all" | "found" | "missing" | "multiple";
export type AccountCodeClientState = "all" | "active" | "suspended";

export interface AccountCodesSearchRequest {
  searchKind: AccountCodeSearchKind;
  codes: string[];
  clientQuery: string;
  matchMode: AccountCodeMatchMode;
  status: AccountCodeResultStatus;
  accountCodeTypeId?: string;
  market: string;
  clientState: AccountCodeClientState;
  resultSearch: string;
  page: number;
  pageSize: number;
}

export interface AccountCodeResultRow {
  rowId: string;
  inputOrder: number;
  requestedValue: string;
  matchStatus: "Found" | "Missing" | "Duplicate slot";
  accountCodeId: string | null;
  accountCodeValue: string | null;
  accountCodeTypeId: number | null;
  accountCodeType: string | null;
  clientId: string | null;
  clientName: string | null;
  marketId: number | null;
  market: string;
  clientSuspended: boolean | null;
  clientActivated: boolean | null;
  matchCount: number;
  slotMatchCount: number;
  slotClientCount: number;
  clientCount: number;
  marketCount: number;
  typeCount: number;
  inputDuplicateCount: number;
  multipleClients: boolean;
  multipleMarkets: boolean;
  multipleTypes: boolean;
  duplicateSlot: boolean;
}

export interface AccountCodesSummary {
  inputCount: number;
  foundInputCount: number;
  missingInputCount: number;
  ambiguousInputCount: number;
  matchedRowCount: number;
  uniqueClientCount: number;
  totalResultRows: number;
  clientSourceAvailable: boolean;
}

export interface AccountCodesResponse extends ApiResponse<AccountCodeResultRow> {
  summary: AccountCodesSummary;
}

export interface AccountCodesReference {
  accountCodeTypes: { id: number; name: string }[];
  markets: { id: number; code: string; name: string }[];
  clientCategories: { id: number; name: string }[];
  b2bBrokers: { id: number; code: string; suspended: boolean }[];
  accountCodeCount: number;
  clientSourceAvailable: boolean;
}

export interface AccountCodesExportResponse {
  csv: string;
  rows: AccountCodeResultRow[];
  summary: AccountCodesSummary;
  missingCodes: string[];
  warnings: string[];
}

// ---- Background search jobs: submit a search that keeps running server-side even if every
// browser tab (or the whole browser) is closed, then reopen it later to see the result. ----
export type AccountCodeSearchJobStatus = "queued" | "running" | "done" | "error";

export interface AccountCodeSearchJob {
  id: string;
  userId: string;
  userDisplayName: string;
  status: AccountCodeSearchJobStatus;
  label: string;
  filters: AccountCodesSearchRequest;
  createdAtUtc: string;
  startedAtUtc: string | null;
  finishedAtUtc: string | null;
  error: string | null;
  summary: AccountCodesSummary | null;
  totalCount: number;
  truncated: boolean;
  rows: AccountCodeResultRow[];
}

export interface AccountCodeSearchJobPage extends ApiResponse<AccountCodeSearchJob> {
  rows: AccountCodeResultRow[];
  totalCount: number;
}

export type ExpectedCodeTemplateScope = "market" | "client-category" | "broker";

export interface ExpectedCodeTemplate {
  id: string;
  name: string;
  scope: ExpectedCodeTemplateScope;
  marketId: number;
  accountCodeTypeId: number;
  clientCategoryId: number | null;
  b2bBrokerId: number | null;
  enabled: boolean;
  createdBy: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface ExpectedCodeTemplateInput {
  name: string;
  scope: ExpectedCodeTemplateScope;
  marketId: number;
  accountCodeTypeId: number;
  clientCategoryId?: number | null;
  b2bBrokerId?: number | null;
  enabled: boolean;
}

export type AccountCodeCoverageIssueFilter = "all" | "missing-code" | "duplicate" | "broker-setup";

export interface AccountCodeCoverageRequest {
  issue: AccountCodeCoverageIssueFilter;
  marketId?: number;
  clientCategoryId?: number;
  b2bBrokerId?: number;
  clientSearch: string;
  page: number;
  pageSize: number;
}

export interface AccountCodeCoverageIssueRow {
  rowId: string;
  issueType: "Missing client code" | "Duplicate client slot" | "Missing broker setup";
  severity: "warning" | "critical";
  clientId: string | null;
  clientName: string | null;
  clientCategoryId: number | null;
  clientCategory: string | null;
  marketId: number;
  market: string;
  accountCodeTypeId: number;
  accountCodeType: string;
  templateId: string | null;
  templateName: string | null;
  b2bBrokerId: number | null;
  b2bBroker: string | null;
  duplicateCount: number;
  distinctValueCount: number;
  sampleValue: string | null;
}

export interface AccountCodeCoverageSummary {
  clientsEvaluated: number;
  clientMarketPairs: number;
  clientsMissing: number;
  missingClientRequirements: number;
  duplicateGroups: number;
  duplicateExtraRows: number;
  missingBrokerConfigurations: number;
  totalIssues: number;
}

export interface AccountCodeMarketCoverageRow {
  marketId: number;
  market: string;
  clientsWithCodes: number;
  clientsMissing: number;
  missingRequirements: number;
  duplicateGroups: number;
  missingBrokerConfigurations: number;
}

export interface AccountCodeCoverageResponse extends ApiResponse<AccountCodeCoverageIssueRow> {
  summary: AccountCodeCoverageSummary;
  marketSummary: AccountCodeMarketCoverageRow[];
}

export interface AccountCodeDuplicateAlert {
  duplicateGroups: number;
  extraRows: number;
  fingerprint: string;
  checkedAtUtc: string;
}

// ---------------------------------------------------------------------------
// 3. DMA analysis
// ---------------------------------------------------------------------------

export interface AnalysisQueryParams {
  /** "today" (default) reads the one current mock business day, the swap-in point for a live
   * query against `dma`; "historical" reads the fromDate/toDate range instead, the swap-in point
   * for the same query against the separate `arch_dma` archive database. */
  source?: "today" | "historical";
  fromDate?: string;
  toDate?: string;
  ibOrClientList?: string;
  fundManager?: string;
  rawCode?: string;
  marketId?: string;
  side?: "buy" | "sell";
  securitySearch?: string;
}

export interface AnalysisOverview {
  grandTotalUsd: number;
  largestBroker: string;
  activeBrokers: number;
  activeMarkets: number;
  topBrokerPerMarket: { market: string; broker: string; turnoverUsd: number }[];
  brokerTurnoverByMarket: { broker: string; market: string; turnoverUsd: number }[];
}

export interface TurnoverMatrixRow {
  clientListGroup: string;
  market: string;
  currency: string; // "USD" for the usd matrix, local ccy code for the local matrix
  buyTurnover: number;
  sellTurnover: number;
  totalTurnover: number;
}

export interface TopSecurityRow {
  securityId: string;
  securityName: string;
  bloombergCode: string | null;
  market: string;
  side: "buy" | "sell";
  executedUsd: number;
  executedQuantity: number;
}

export interface AnalysisBaseRow {accountsBrokerId?:number|null;accountsAdviserId?:number|null;accountCode?:string|null;clientName?:string|null;internationalBrokerName?:string|null;adviserName?:string|null;
  broker:string; rawB2BrokerCode:string; b2bBrokerId:number;
  bloomberg:string; securityId:number; direction:'Buy'|'Sell';
  marketName:string; marketId:number; currencyCode:string;
  totalAmountLocalCurrency:number; totalAmountUSD:number; quantity:number;
}

export interface RankedSecurityAmount {
  bloombergCode: string;
  securityName: string;
  amountUsd: number;
  rank: number;
}

export interface RankedSecurityQuantity {
  bloombergCode: string;
  securityName: string;
  quantity: number;
  rank: number;
}

/** One market's Buy/Sell top-N, ranked by USD amount — the reference report's "Top Traded
 * Securities" panel layout (distinct from the flat top-20-across-everything `topSecurities`
 * above). */
export interface TopSecuritiesByMarketGroup {
  market: string;
  buy: RankedSecurityAmount[];
  sell: RankedSecurityAmount[];
}

export interface TopSecuritiesByMarketQtyGroup {
  market: string;
  buy: RankedSecurityQuantity[];
  sell: RankedSecurityQuantity[];
}

export interface BrokerGroupingEntry {
  groupLabel: string;
  rawCodes: string[];
}

export interface AnalysisBundle {
  usdAvailable?: boolean;
  fxBasis?: 'approved-snapshot'|'sql-query'|'demo';
  /** Echoes which source this bundle was actually computed from — "today" (`dma`) or
   * "historical" (`arch_dma`). */
  source: "today" | "historical";
  overview: AnalysisOverview;
  turnoverMatrixUsd: TurnoverMatrixRow[];
  turnoverMatrixLocal: TurnoverMatrixRow[];
  topSecurities: TopSecurityRow[];
  topSecuritiesByMarket: TopSecuritiesByMarketGroup[];
  brokerGrouping: BrokerGroupingEntry[];
  base: AnalysisBaseRow[];
}

export interface TopSecuritiesNinQueryParams extends AnalysisQueryParams {
  /** Free-text substring match against the masked NIN (e.g. "381") — works regardless of the
   * caller's canRevealNin entitlement, since the masked form is deterministic. */
  nin?: string;
}

export interface TopSecuritiesNinBundle {
  byAmount: TopSecuritiesByMarketGroup[];
  byQuantity: TopSecuritiesByMarketQtyGroup[];
}

export interface NinReportRow {
  b2bBroker: string;
  rawCode: string;
  market: string;
  securityId: string;
  securityName: string;
  bloombergCode: string | null;
  investorNin: string; // masked unless revealed
  investorCpa?: string | null; // Saudi: CPA instead of / alongside NIN
  clientName: string;
  side: "buy" | "sell";
  executedQuantity: number;
  executedVolume: number;
}

// ---------------------------------------------------------------------------
// 4. DMA performance
// ---------------------------------------------------------------------------
// Mirrors the production query the user supplied directly (2026-09): one bounded business
// day (`@myTime = CAST(GETDATE() AS DATE)`) against DMAServicesMessages, returning five result
// sets, plus a HubServiceCode-grouped round-trip breakdown and one combined "global" summary row
// computed the same way (see backend/src/routes/performance.ts). "Today" reads the live day;
// "Historical" is this portal's stand-in for pointing the SAME query at a separate
// historical/archive database (see backend/src/db/README.md).

export type PerformanceSource = "today" | "historical";

export const HUB_SERVICE_CODES = ["BLPInBoundRouter", "FDSInBoundRouter", "RORINBound", "RORINBoundRouter", "LD4InBound"] as const;
export const MARKET_SERVICE_CODES = ["DirectADX", "DirectDFM", "DirectEGX", "DirectKSA", "DirectKuwait", "ROROutBound"] as const;
export const MSG_TYPES = ["D", "F", "G"] as const;

export type HubServiceCode = (typeof HUB_SERVICE_CODES)[number];
export type MarketServiceCode = (typeof MARKET_SERVICE_CODES)[number];
export type MsgType = (typeof MSG_TYPES)[number];

/** "Raw" is the true avg/min/max (outliers included). p90/p95/p99 sort ascending and trim the
 * top N% of the distribution before recomputing avg/min/max — removing outlier spikes from the
 * min/max shown, per the user's request, rather than exposing a separate percentile figure. */
export type AggregationMode = "raw" | "p90" | "p95" | "p99";
export const AGGREGATION_MODES: AggregationMode[] = ["raw", "p90", "p95", "p99"];

export interface PerformanceQueryParams {
  source: PerformanceSource;
  aggregation?: AggregationMode;
  /** Comma-separated — multiple hubs/markets/msg types may be selected at once, e.g. to view
   * several hubs feeding one market or one hub feeding several markets. */
  hubServiceCode?: string;
  marketServiceCode?: string;
  msgType?: string;
  fromDate?: string; // historical bundle range only
  toDate?: string; // historical bundle range only
  fromTime?: string; // UTC "HH:mm" or "HH:mm:ss" — intraday seconds-window filter
  toTime?: string;
  /** Set only by the explicit Refresh button — bypasses the server's reporting TTL cache so the
   * click genuinely recomputes rather than replaying a value served from within the cache
   * window. Never part of the persisted filter state. */
  noCache?: boolean;
}

export interface PerformanceSummary {
  totalOrders: number;
  maxOps: number;
  avgOps: number;
}

export interface OpsPoint {
  secondUtc: string;
  ops: number;
}

export interface MarketOpsSeries {
  marketServiceCode: string;
  series: OpsPoint[];
}

export interface HubOpsSeries {
  hubServiceCode: string;
  series: OpsPoint[];
}

export interface RoundTripStats {
  totalOrders: number;
  avgTotalRoundTripMs: number;
  minTotalRoundTripMs: number;
  maxTotalRoundTripMs: number;
  avgMarketRoundTripMs: number;
  minMarketRoundTripMs: number;
  maxMarketRoundTripMs: number;
  avgSystemRoundTripMs: number;
  minSystemRoundTripMs: number;
  maxSystemRoundTripMs: number;
}

export interface MarketRoundTripSummary extends RoundTripStats {
  marketServiceCode: string;
}

export interface HubRoundTripSummary extends RoundTripStats {
  hubServiceCode: string;
}

export interface DailyTrendPoint {
  businessDate: string;
  totalOrders: number;
  avgTotalRoundTripMs: number;
  maxTotalRoundTripMs: number;
}

/** One minute-bucketed point on the Round-trip tab's intraday time chart — bucketed by minute
 * (not second, like the OPS spine) since round-trip is an averaged value, not a count, and a
 * per-second average is too noisy to read as a trend line. Only populated for source="today";
 * a multi-day historical range uses the separate per-day "Daily trend" tab instead. */
export interface RttPoint {
  minuteUtc: string;
  avgTotalRoundTripMs: number;
  avgMarketRoundTripMs?: number;
  avgSystemRoundTripMs?: number;
}

export interface PerformanceBundle {
  investigation?: { evaluatedSamples:number; validSamples:number; invalidSamples:number; slowestOrders:PerformanceMessageRow[] };
  source: PerformanceSource;
  aggregation: AggregationMode;
  businessDates: string[];
  summary: PerformanceSummary;
  /** Combined round-trip stats across the whole filtered set — the "global monitor" strip
   * shown above the tabs, independent of which tab is active. Null when there's no data. */
  overallSummary: RoundTripStats | null;
  opsSeries: OpsPoint[];
  perMarketSeries: MarketOpsSeries[];
  perHubSeries: HubOpsSeries[];
  marketSummary: MarketRoundTripSummary[];
  hubSummary: HubRoundTripSummary[];
  dailyTrend: DailyTrendPoint[];
  /** Intraday avg-total-RTT-by-minute spine backing the Round-trip tab's time chart. Always
   * populated (both "today" and "historical" sources) since, unlike dailyTrend, it doesn't scale
   * with the number of days selected. */
  rttSeries: RttPoint[];
}

export interface PerformanceMessageRow {
  b2bClOrdId: string;
  mktClOrdId: string;
  orderId: number;
  msgType: string;
  hubServiceCode: string;
  marketServiceCode: string;
  timestampUtc: string;
  totalRoundTripMs: number;
  marketRoundTripMs: number;
  systemRoundTripMs: number;
}

export interface PerformanceMessagesQueryParams {
  source: PerformanceSource;
  hubServiceCode?: string;
  marketServiceCode?: string;
  msgType?: string;
  fromTime?: string;
  toTime?: string;
  businessDate?: string; // required when source=historical
  search?: string;
  cursorOrderId?: string;
  pageSize?: number;
}

export interface PerformanceRawQueryParams {
  source: PerformanceSource;
  businessDate?: string; // required when source=historical
  /** Bypasses the server's reporting TTL cache — used by the explicit Refresh button and by a
   * scheduled auto-refresh tick, never by ordinary filter interaction (which never calls the
   * server at all — see PerformancePage's client-side filtering). */
  noCache?: boolean;
}

export interface PerformanceReference {
  hubServiceCodes: readonly string[];
  marketServiceCodes: readonly string[];
  msgTypes: readonly string[];
  aggregationModes: readonly string[];
  historicalBusinessDates: string[];
}

// ---------------------------------------------------------------------------
// 5. Inbound router
// ---------------------------------------------------------------------------

export interface RouterMessageRow {
  messageId: string;
  source: string;
  messageType: string;
  b2bBroker: string;
  routeStatus: string;
  latencyMs: number | null;
  receivedAtUtc: string;
  marketId: string;
  market: string;
  securityId: string;
  account: string;
}

export type RouterName = "BlpIn" | "FdsIn" | "RorIn";

export interface RouterMappingRow {
  router: RouterName;
  b2bBrokerCode: string;
  b2bBrokerId: string | null;
  marketCode: string;
  marketId: string | null;
  marketCodeType: string;
  securityCode: string;
  handleInstruction: string;
  accountCode: string;
  targetSystem: string;
  marketCodeValidationWithB2BBroker: string;
}

export interface RouterReference {
  routers: RouterName[];
  sources: { id: string; name: string }[];
  brokers: { id: string; code: string }[];
  marketCodeTypes: string[];
  orderStatuses: string[];
}

// ---------------------------------------------------------------------------
// 6. B2Broker workspace
// ---------------------------------------------------------------------------

export interface B2BrokerSearchResult {
  internationalBrokerId?: number | null;
  adviserId?: number | null;
  internationalBrokerName?: string | null;
  adviserName?: string | null;
  b2bBrokerId: string;
  code: string;
  hubId: string;
  hub: string;
  hubCode: string;
  marketCodeType: string;
  fixProtocolVersion: string;
  replyWithCurrencyIsoCode: boolean;
  suspended: boolean;
}

export interface B2BrokerProfile {
  b2bBrokerId: string;
  code: string; // Tag 115
  suspended: boolean;
  hubId: string;
  hub: string;
  hubCode: string;
  marketCodeType: string;
  fixProtocolVersion: string;
  replyWithCurrencyIsoCode: boolean;
}

export interface ConfigKeyRow {
  b2bBrokerId: string;
  key: string;
  value: string;
  description: string;
}

export interface MarketBehaviorRow {
  b2bBrokerId: string;
  market: string;
  behavior: string;
  value: string;
}

export interface MatchingCriteriaRow {
  b2bBrokerId: string;
  field: string;
  criteria: string;
}

export interface RoutingMappingRow {
  b2bBrokerId: string;
  router: RouterName;
  marketCode: string;
  targetSystem: string;
  status: string;
}

export interface MarketLimitRow {
  b2bBrokerId: string;
  market: string;
  maxQuantityPerTrade: number;
  maxAmountPerTrade: number;
  useMinorCurrency: boolean;
}

export interface B2BrokerMarketConfigRow {
  b2bBrokerId: string;
  market: string;
  setting: string;
  value: string;
}

export interface B2BrokerFixTemplateRow {
  b2bBrokerFixTemplateId: string;
  b2bBrokerId: string;
  fixMessageTemplateId: string;
  fixMessageTemplateTypeId: string;
  templateTypeName: string | null;
  fixMessageType: string | null;
  resolvedTemplateId: string | null;
  templateName: string | null;
  templateDescription: string | null;
  logicalValueId: string | null;
  logicalTemplateId: string | null;
  tag: string | null;
  logicalMeaningId: string | null;
  format: string | null;
  resolvedMeaningId: string | null;
  meaning: string | null;
}

export interface B2BrokerDetail {
  profile: B2BrokerProfile;
  configKeys: ConfigKeyRow[];
  marketBehaviors: MarketBehaviorRow[];
  matchingCriteria: MatchingCriteriaRow[];
  routingMappings: RoutingMappingRow[];
  marketLimits: MarketLimitRow[];
  marketConfig: B2BrokerMarketConfigRow[];
  fixTemplates: B2BrokerFixTemplateRow[];
}

export interface B2BrokerReference {
  hubs: { id: string; name: string; code: string }[];
  marketCodeTypes: { id: string; name: string }[];
  total: number;
  active: number;
  suspended: number;
}

// ---------------------------------------------------------------------------
// 7. DMA securities
// ---------------------------------------------------------------------------

export interface SecurityRow {
  securityId: string;
  marketId: string;
  market: string;
  price: number;
  minPrice: number;
  maxPrice: number;
  currency: string;
  suspended: boolean;
  allowSellOnly: boolean;
  allowSellShort: boolean;
  sedol: string | null;
  isin: string | null;
  ric: string | null;
  exchangeSymbol: string | null;
  bloombergCode: string | null;
  bourseMarketCode: string | null;
  ordersIdentifier: string | null;
  other: string | null;
}

export interface SecuritiesQueryParams {
  query?: string;
  marketId?: string;
  currency?: string;
  status?: "active" | "suspended";
  sellMode?: "standard" | "sell-only" | "short-enabled";
  page?: number;
  pageSize?: number;
  sortKey?:string;
  sortDirection?:'asc'|'desc';
}

export interface SecuritiesReference {
  markets: { id: string; code: string }[];
  currencies: string[];
  total: number;
  active: number;
  suspended: number;
}

// ---------------------------------------------------------------------------
// 8. Business logic
// ---------------------------------------------------------------------------

export interface BusinessLogicSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface BusinessLogicContent {
  sections: BusinessLogicSection[];
}

// ---------------------------------------------------------------------------
// 9. Access control
// ---------------------------------------------------------------------------

export type RoleMatrix = Record<Role, Partial<Record<ScreenKey, boolean>>>;

export interface ClientListGroup {
  automatic?: boolean;
  id: string;
  name: string;
  side: "buy" | "sell";
  groupingKey: "IB" | "IB+FM";
  rawCodes: string[];
}

// ---------------------------------------------------------------------------
// 10. Imported monitoring cards
// ---------------------------------------------------------------------------

export type MonitoringSeverity = "info" | "warning" | "critical";
export type MonitoringAlertMode = "bell" | "screen" | "sound";
export type MonitoringMuteScope = "once" | "today" | "unmute";
export type MonitoringNotificationMatch = "equals" | "contains";

export interface MonitoringWhitelistRule {
  match?: 'equals' | 'contains';
  column: string;
  value: string;
  groupId?: string;
}

export interface MonitoringNotificationRule {
  groupId?: string;
  priority?: 'standard' | 'star';
  column: string;
  value: string;
  match: MonitoringNotificationMatch;
}

export interface MonitoringResultFilter {
  column: string;
  value: string;
}

export interface UserAutoRefreshConfig {
  marketLatencyMinutes?: number;
  marketOrdersMinutes?: number;
  marketAmountMinutes?: number;
  enabled: boolean;
  fromTime: string;
  toTime: string;
  intervalMinutes: number;
  oneTimeTimes: string[];
}

export interface SavedPortalView {
  id: string;
  name: string;
  path: string;
  screen: ScreenKey;
  createdAtUtc: string;
}

export interface InvestigationItem {
  id: string;
  kind: "order" | "monitor" | "broker" | "security" | "local-broker";
  title: string;
  subtitle: string;
  path: string;
  createdAtUtc: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface UserSettings {
  autoRefresh: Partial<Record<ScreenKey, UserAutoRefreshConfig>>;
  monitoringView: {
    search: string;
    severity: MonitoringSeverity | "all";
    state: "all" | "alerting" | "healthy" | "muted" | "error";
    resultFilters: MonitoringResultFilter[];
  };
  savedViews: SavedPortalView[];
  investigationItems: InvestigationItem[];
  updatedAtUtc: string | null;
}

export interface MonitoringCardSnapshot {
  lastSuccessfulAtUtc?: string | null;
  lastAttemptAtUtc?: string | null;
  displayMode?: 'auto' | 'rejection' | 'table';
  rowFirstSeenAtUtc?: string[];
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  visible: boolean;
  monitoringEnabled: boolean;
  refreshSeconds: number;
  maxRows: number;
  activeFromUtc: string;
  activeToUtc: string;
  severity: MonitoringSeverity;
  alertMode: MonitoringAlertMode;
  backgroundSound: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  whitelist: MonitoringWhitelistRule[];
  notificationRules: MonitoringNotificationRule[];
  importedAtUtc: string;
  sourceFrequencySeconds: number | null;
  scheduleQuery: string;
  detailedQuery: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  effectiveRowCount: number;
  whitelistedRowCount: number;
  newRowCount: number;
  truncated: boolean;
  updatedAtUtc: string | null;
  error: string | null;
  initialized: boolean;
  muteNext: boolean;
  mutedUntilUtc: string | null;
  pendingAlertCount: number;
}

export interface MonitoringAlertEvent {
  thresholdSuppressed?: boolean;
  priority?: 'standard' | 'star';
  id: string;
  cardId: string;
  cardTitle: string;
  severity: MonitoringSeverity;
  alertMode: MonitoringAlertMode;
  backgroundSound: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  newRowCount: number;
  createdAtUtc: string;
  acknowledgedAtUtc: string | null;
  muted: boolean;
  b2bBroker?: string | null;
  rejectionReason?: string | null;
  rowPreview?: Record<string, unknown> | null;
  newRows?: Record<string, unknown>[];
  acknowledgements?: { userId: string; displayName: string; atUtc: string }[];
}

export interface MonitoringCatalogCard {
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  isFrequentlyScheduled: boolean;
  scheduleFrequencySeconds: number | null;
  frequentFromUtc: string | null;
  frequentToUtc: string | null;
  scheduleDateTimeUtc: string | null;
  imported: boolean;
}

export interface MonitoringWhitelistCandidates {
  columns: { name: string; values: string[] }[];
  truncated: boolean;
}

export interface MonitoringDynamicResult {
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
}

export interface MonitoringCardUpdate {
  displayMode?: 'auto' | 'rejection' | 'table';
  visible?: boolean;
  monitoringEnabled?: boolean;
  threshold?: number;
  refreshSeconds?: number;
  maxRows?: number;
  activeFromUtc?: string;
  activeToUtc?: string;
  severity?: MonitoringSeverity;
  alertMode?: MonitoringAlertMode;
  backgroundSound?: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  whitelist?: MonitoringWhitelistRule[];
  notificationRules?: MonitoringNotificationRule[];
}
