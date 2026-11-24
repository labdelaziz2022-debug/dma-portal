# DMA Portal SQL query catalog

DB-team deployment definitions and the permanent view-name contract are maintained in `PORTAL_REPORTING_VIEWS.sql` and `PORTAL_VIEW_REGISTRY.md` in this directory.

This catalog covers production SQL issued by the ASP.NET gateway and the Node compatibility service. Tests, diagnostics and deployment-only schema scripts are excluded. The linked repository files are the source of truth for the exact parameterized SQL, including optional predicates, paging and permission scope.

## Read query families

| Portal area | Production function | Database / primary objects | Suitable view boundary |
| --- | --- | --- | --- |
| DMA Orders list, totals and export | `findOrders` in `backend/server/src/db/ordersRepository.ts`; `backend/DmaPortal.Api/Sql/Orders.sql` | Today `DMA`; archive database; `DMA.Orders`, `Executions`, `Securities`, `VW_DMAPortal_SecurityCodes`, `Markets`, `B2BBrokers`, `_OrderStatus`, `_OrderSide`, `_OrderType`, `_ExecutionTerm`, `LocalBrokerMarkets`, `LocalBrokers`; ET identity and client tables | `reporting.vw_DmaOrderDetail`; keep date, entitlement, sorting and paging predicates in the API |
| Single-order authorization | `findOrderAccess` | `DMA.Orders`, `Securities`, `Markets`, `B2BBrokers` | Reuse the order-detail view, filtered by `OrderID` |
| Order executions | `findOrderExecutions` | `DMA.Executions` | `reporting.vw_DmaExecutionDetail` |
| Order filter scope | `loadOrderScope` | `_OrderStatus`, `_OrderSide`, `Securities`, `Markets`, `B2BBrokers`, `B2BHubs` | Small reference views are optional |
| Force Cancel reference | `forceCancelReference` in `backend/server/src/db/forceCancelRepository.ts` | `Orders`, `Executions`, `Securities`, security codes, `B2BBrokers`, `B2BHubs`, `Markets`, `_OrderStatus` | `reporting.vw_ForceCancelEligibleOrder`; API must still revalidate immediately before sending |
| Force Cancel eligible orders | `findForceCancelOrders` | Same as above | Same view, with broker/market/hub/order/security predicates retained in API |
| Inbound Router activity | `findInboundActivity` in `backend/server/src/db/dmaReferenceRepository.ts` | `Orders`, `Securities`, `Markets`, `B2BBrokers`, `B2BHubs`, `_OrderStatus`, `_OrderSide` | `reporting.vw_InboundOrderActivity` |
| Router mappings | `findRouterMappings` | Three `OrderRouter_*.OrderRouter.RoutingConfigurations` tables, `TradingSystems`, `DMA.B2BBrokers`, `MarketCodes`, `_MarketCodeTypes`, `Markets` | `reporting.vw_RouterMappings`; preserve `UNION ALL` and database collations |
| Router references | `loadRouterReference` | `B2BHubs`, `B2BBrokers`, `_MarketCodeTypes`, `_OrderStatus` | Optional reference views |
| B2B broker list and totals | `findB2Brokers`, `loadB2BrokerReference` | `B2BBrokers`, `B2BHubs`, `_MarketCodeTypes`, `_ProtocolVersions`; ET identity tables | `reporting.vw_B2BBrokerProfile` |
| B2B broker detail | `findB2BrokerDetail` | Broker profile plus configuration, behavior, matching criteria, router mappings, limits, market settings and FIX assignment tables | Use the broker views listed below; retain separate result sets in the API |
| B2B maintenance rows and lookup choices | `brokerMaintenanceView` in `backend/server/src/db/b2brokerMaintenance.ts` | `B2BBrokerConfigurations`, `B2BBrokerMarketConfigurations`, `B2BBrokerMarketCustomBehaviors`, `B2BBrokerMarketLimits`, `B2BBrokerFIXTemplates`, lookup tables | `vw_B2BBrokerConfiguration`, `vw_B2BBrokerMarketConfiguration`, `vw_B2BBrokerBehavior`, `vw_B2BBrokerLimit`, `vw_B2BBrokerFixAssignment` |
| Securities list, totals and filters | `findSecurities`, `loadSecuritiesReference` | `Securities`, `VW_DMAPortal_SecurityCodes`, `Markets`, `Currencies` | `reporting.vw_DmaSecurityDetail` |
| Local broker mappings | `findLocalBrokerMarkets`, `localBrokerReferences` in `backend/server/src/db/localBrokersRepository.ts` | `LocalBrokerMarkets`, `LocalBrokers`, `B2BBrokers`, `Markets`, `MarketCodes`, `_MarketCodeTypes` | `reporting.vw_LocalBrokerMarketMapping` |
| Account Code search | `searchAccountCodes` in `backend/server/src/db/accountCodesRepository.ts` | `AccountCodes`, `_AccountCodeTypes`, `Markets`, `B2BBrokers`; ET clients | `reporting.vw_AccountCodeDetail`; the JSON input/search CTE remains in API or a stored procedure |
| Account Code coverage and duplicate alert | `loadAccountCodeCoverage`, `loadAccountCodeDuplicateAlert` | Same account-code objects | `reporting.vw_AccountCodeDuplicateGroup` |
| Account Code references | `loadAccountCodeReference` | `_AccountCodeTypes`, `Markets`, `AccountCodes`, `B2BBrokers` | Optional reference views |
| DMA Trade Analysis | `findTradeAnalysisRows` in `backend/server/src/db/analysisRepository.ts` | `Orders`, `Executions`, `Securities`, security codes, `B2BBrokers`, currencies and configured currency-rate view; archive equivalents | `reporting.vw_DmaTradeExecution`; do not bake date or Saudi/client masking into the view |
| Broker Client Analysis | `findClientAnalysisRecords` in `backend/server/src/db/brokerClientAnalysisRepository.ts` | Configured reporting view from `BROKER_CLIENT_ANALYSIS_VIEW` / archive source | Already view-backed; keep the API limits and masking |
| ATDL analysis | `findAtdlRecords` in `backend/server/src/db/atdlAnalysisRepository.ts` | Post-trade `pti.Orders`, `pti.Executions`, ET broker mappings | `backend/docs/sql/ATDL_BASE_ANALYSIS.sql` is the supplied base query; a view can expose the joined record set |
| ATDL references | `loadAtdlReferences` in `backend/server/src/db/atdlReferenceRepository.ts` | Currency-rate view, securities and security codes | Optional reference views |
| Performance summary and facts | `findPerformanceFacts`, `loadPerformanceSqlReference` in `backend/server/src/db/performanceRepository.ts` | `DMAStream.DMAServicesMessages`, today/archive streams | `reporting.vw_DmaMessagePerformanceFact`; keep one-day range and fact limit in API |
| Market metrics | `approvedRates`, `readMarketMetrics` in `backend/server/src/db/marketMetricsRepository.ts` | Currency-rate view, `Executions`, `Orders`, `Securities`; stream facts for latency | Reuse trade/performance fact views |
| Monitoring card definitions | `listMonitoringCardDefinitions`, `findMonitoringCardDefinitions` in `backend/server/src/db/monitoringRepository.ts` | `DMA.Monitoring.Cards` | `reporting.vw_MonitoringCardDefinition` if schema isolation is wanted |
| Monitoring imported card results | `executeMonitoringQuery` | Administrator-imported single `SELECT`/CTE | Cannot be represented by one portal view; each imported card query is independent and read-only validated |
| Portal API order authorization | `findCurrentApiOrders` in `backend/server/src/db/portalApiOrdersRepository.ts` | `Orders`, `Securities`, `Markets` | Reuse order authorization/detail view |
| Enabled DMA markets | `getEnabledDmaMarkets` in `backend/server/src/db/enabledMarketsRepository.ts` | `DMA.Markets` | Optional `vw_EnabledDmaMarket` |
| ET broker identities and groups | `loadEtBrokerIdentities`, `brokerCodesForName`; helpers in `etIdentitySql.ts` | `ETB2bbrokers`, `ETAccountsBrokers`, `ETAccountsAdvisers` | `reporting.vw_EtBrokerIdentity`; retain ambiguity-safe grouping |
| ET client names | `loadClientNamesForOrders`, `loadAccountPairClientNames` | `AccountCodes`, ET clients | `reporting.vw_EtClientIdentity`; retain exact/unique-match rules |
| Portal user settings | `SettingsStore.cs` | Portal DB `portal.UserSettings` | No reporting view needed |
| Market schedules/readiness | `MarketSchedules.cs`, `MarketReadiness.cs` | Portal DB JSON payload tables | No reporting view needed |
| Portal account registry | `PortalAccounts.cs` | Portal DB `portal.AccountRegistry` | No reporting view needed |

## Exact query source files

- Orders: `backend/server/src/db/ordersRepository.ts` and `backend/DmaPortal.Api/Sql/Orders.sql`
- Force Cancel: `backend/server/src/db/forceCancelRepository.ts`
- Router, brokers and securities: `backend/server/src/db/dmaReferenceRepository.ts`
- B2B configuration reads and writes: `backend/server/src/db/b2brokerMaintenance.ts`
- Local broker mappings: `backend/server/src/db/localBrokersRepository.ts`
- Routing rule reads and writes: `backend/server/src/db/routingRulesRepository.ts`
- Account Codes: `backend/server/src/db/accountCodesRepository.ts`
- Trade Analysis: `backend/server/src/db/analysisRepository.ts`
- Broker Client Analysis: `backend/server/src/db/brokerClientAnalysisRepository.ts`
- ATDL: `backend/server/src/db/atdlAnalysisRepository.ts`, `backend/server/src/db/atdlReferenceRepository.ts`
- Performance and market metrics: `backend/server/src/db/performanceRepository.ts`, `backend/server/src/db/marketMetricsRepository.ts`
- Monitoring: `backend/server/src/db/monitoringRepository.ts`
- ET identities: `backend/server/src/db/etIdentitySql.ts`, `backend/server/src/db/etBrokerGroups.ts`, `backend/server/src/db/etClientNames.ts`
- Portal configuration persistence: `backend/DmaPortal.Api/SettingsStore.cs`, `MarketSchedules.cs`, `MarketReadiness.cs`, `PortalAccounts.cs`

## What should not be moved into a view

- User-entered filters, half-open date ranges, paging and approved sort expressions.
- Saudi/IB12 entitlements, client-name disclosure and NIN masking.
- Force Cancel freshness/replay checks and eligibility revalidation.
- `UPDLOCK`, `HOLDLOCK`, revision matching and `@@ROWCOUNT = 1` checks used for mutations.
- Monitoring queries imported by administrators.
- Cross-database write operations. Use stored procedures with explicit grants if these are centralized.

Views should expose stable facts and resolved labels. The API should continue binding values as parameters and enforcing result limits. Avoid `SELECT *`, `NOLOCK`, and date casts in predicates.
