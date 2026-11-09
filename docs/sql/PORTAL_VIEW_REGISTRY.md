# EFG ET Portal view registry

This registry is the durable contract for future query changes. The deployment definitions are in `PORTAL_REPORTING_VIEWS.sql`. The API must switch to a view only after the DB team deploys it in live and archive databases and confirms column types, row counts, permissions and execution plans.

| Portal screen or feature | View contract | Owning database |
| --- | --- | --- |
| DMA Orders, Historical Orders, Orders export, single-order authorization | `reporting.vw_DmaOrderDetail` | `DMA`, repeat compatible definition in `Arch_dma` |
| Order executions and journey | `reporting.vw_DmaExecutionDetail` | `DMA`, `Arch_dma` |
| Force Cancel filters and eligible rows | `reporting.vw_ForceCancelEligibleOrder` | `DMA` |
| Securities | `reporting.vw_DmaSecurityDetail` | `DMA` |
| Trade Analysis and market turnover | `reporting.vw_DmaTradeExecutionFact` | `DMA`, archive-compatible source |
| Broker & Client Analysis | existing `dbo.VW_MIS_DMA_TradesAnalysis`; archive equivalent | configured analysis DB |
| Account Codes | `reporting.vw_AccountCodeDetail` | `DMA` |
| Account-code coverage and duplicate alert | `reporting.vw_AccountCodeDuplicateGroup` | `DMA` |
| Local Brokers | `reporting.vw_LocalBrokerMarketMapping` | `DMA` |
| B2B Broker list/detail | `reporting.vw_B2BBrokerProfile` | `DMA` |
| B2B connection overrides | `reporting.vw_B2BBrokerConfiguration` | `DMA` |
| B2B market configuration | `reporting.vw_B2BBrokerMarketConfiguration` | `DMA` |
| B2B behavior | `reporting.vw_B2BBrokerBehavior` | `DMA` |
| B2B limits | `reporting.vw_B2BBrokerLimit` | `DMA` |
| B2B FIX assignments | `reporting.vw_B2BBrokerFixAssignment` | `DMA` |
| Enabled-market scope | `reporting.vw_EnabledDmaMarket` | `DMA` |
| ET broker groups and labels | `reporting.vw_EtBrokerIdentity` | `BS` |
| ET end-client names | `reporting.vw_EtClientIdentity` | `BS` |
| ATDL Analysis | `reporting.vw_AtdlExecutionDetail` | `PostTrade` |
| Performance and latency | `reporting.vw_DmaMessagePerformanceFact` | `DMAstream`, `Arch_dmastream` |
| Router configuration | `reporting.vw_RouterMappings`, `reporting.vw_RouterBrokers` | each `OrderRouter_*` DB |
| Monitoring definitions | `reporting.vw_MonitoringCardDefinition` | `DMA`, only when `DMA.Monitoring.Cards` exists |

No SQL view applies to FIX Parser (browser-local files), Rejected Orders/FIX Messages API cards (HTTPS APIs), tasks/preferences/access-control state (portal persistence), or administrator-imported monitoring queries. Writes for B2B, router and local-broker maintenance remain parameterized transactions or should become stored procedures; a view cannot preserve their locking and revision guarantees.

Runtime dates, filters, sorting, paging, row limits, Saudi/IB12 scope, account masking and Force Cancel revalidation remain in the API.
