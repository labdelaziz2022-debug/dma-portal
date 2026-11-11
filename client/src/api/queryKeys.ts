// Every screen owns its own query-key namespace. Filter state is always part
// of the key (never just read from component state at request time) so that
// a filter change produces a genuinely new key — React Query then cancels/
// ignores the now-stale in-flight request automatically and each screen's
// "last updated" timestamp only ever reflects that screen's own data.

import type {
  AnalysisQueryParams,
  OrdersQueryParams,
  PerformanceMessagesQueryParams,
  PerformanceQueryParams,
  PerformanceRawQueryParams,
  TopSecuritiesNinQueryParams,
  SecuritiesQueryParams,
} from "./types";
import type { B2BrokerSearchParams } from "./screens/b2broker";
import type { RouterMappingsParams, RouterMessagesParams } from "./screens/router";

export const queryKeys = {
  overview: () => ["screen", "overview"] as const,
  tasks: () => ["screen", "tasks"] as const,
  tasksReference: () => ["screen", "tasks", "reference"] as const,

  ordersScope: (params?: Pick<OrdersQueryParams, "source" | "fromUtc" | "toUtc">, userId?: string) =>
    ["screen", "orders", "scope", userId ?? "anonymous", params] as const,
  orders: (params: OrdersQueryParams, userId?: string) =>
    ["screen", "orders", "list", userId ?? "anonymous", params] as const,
  orderExecutions: (orderId: string, source: OrdersQueryParams["source"] = "today", userId?: string) =>
    ["screen", "orders", "executions", userId ?? "anonymous", source, orderId] as const,

  analysis: (params: AnalysisQueryParams) =>
    ["screen", "analysis", params] as const,
  ninReport: (params: AnalysisQueryParams & { revealNin: boolean }) =>
    ["screen", "analysis", "nin-report", params] as const,
  topSecuritiesNin: (params: TopSecuritiesNinQueryParams) =>
    ["screen", "analysis", "top-securities-nin", params] as const,

  performance: (params: PerformanceQueryParams) =>
    ["screen", "performance", params] as const,
  performanceMessages: (params: PerformanceMessagesQueryParams) =>
    ["screen", "performance", "messages", params] as const,
  performanceReference: () => ["screen", "performance", "reference"] as const,
  // Deliberately keyed WITHOUT hub/market/aggregation/time-of-day filters — those are computed
  // by consumers of the optional raw dataset, so changing
  // them must never produce a new key / new server request. Only `source`+`businessDate` scope it.
  performanceRaw: (params: PerformanceRawQueryParams) =>
    ["screen", "performance", "raw", { source: params.source, businessDate: params.businessDate }] as const,

  monitoringCards: () => ["screen", "monitoring", "cards"] as const,
  monitoringEvents: () => ["screen", "monitoring", "events"] as const,
  monitoringCardDetails: (id: string) => ["screen", "monitoring", "details", id] as const,
  monitoringAdminCards: () => ["screen", "access-control", "monitoring", "cards"] as const,
  monitoringCatalog: () => ["screen", "access-control", "monitoring", "catalog"] as const,
  monitoringWhitelist: (id: string) => ["screen", "access-control", "monitoring", "whitelist", id] as const,
  userSettings: (userId?: string) => ["user-settings", userId ?? "current"] as const,

  routerMessages: (params: RouterMessagesParams) => ["screen", "router", "messages", params] as const,
  routerMappings: (params: RouterMappingsParams) => ["screen", "router", "mappings", params] as const,
  routerReference: () => ["screen", "router", "reference"] as const,

  b2brokerSearch: (params: B2BrokerSearchParams) =>
    ["screen", "b2broker", "search", params] as const,
  b2brokerDetail: (id: string) => ["screen", "b2broker", "detail", id] as const,
  b2brokerReference: () => ["screen", "b2broker", "reference"] as const,

  localBrokers: () => ["screen", "local-brokers", "lookup"] as const,

  accountCodesReference: () => ["screen", "codes", "reference"] as const,
  accountCodes: (request: object) => ["screen", "codes", "search", request] as const,
  accountCodeCoverage: (request: object) => ["screen", "codes", "coverage", request] as const,
  accountCodeDuplicateAlert: () => ["screen", "codes", "duplicate-alert"] as const,

  securities: (params: SecuritiesQueryParams) => ["screen", "securities", "search", params] as const,
  securitiesReference: () => ["screen", "securities", "reference"] as const,


  roleMatrix: () => ["screen", "access-control", "role-matrix"] as const,
  clientListGroups: () => ["screen", "access-control", "client-list-groups"] as const,
};
