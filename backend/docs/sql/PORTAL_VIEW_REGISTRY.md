# EFG ET Portal view registry

This registry is the durable contract for future query changes. The deployment definitions are in `PORTAL_REPORTING_VIEWS.sql`. The API must switch to a view only after the DB team deploys it in live and archive databases and confirms column types, row counts, permissions and execution plans.

| Portal screen or feature | View contract | Owning database |
| --- | --- | --- |
| DMA Orders, Historical Orders, Orders export, single-order authorization | `dbo.ET_vw_DmaOrderDetail` | `DMA`, repeat compatible definition in `Arch_dma` |
| Order executions and journey | `dbo.ET_vw_DmaExecutionDetail` | `DMA`, `Arch_dma` |
| Force Cancel filters and eligible rows | `dbo.ET_vw_ForceCancelEligibleOrder` | `DMA` |
| Enabled Markets | `dbo.ET_vw_EnabledDmaMarket` | `DMA` |
| Local Brokers | `dbo.ET_vw_LocalBrokerMarketMapping` | `DMA` |
| Securities | `dbo.ET_vw_DmaSecurityDetail` | `DMA` |
| Trade Analysis and market turnover | `dbo.ET_vw_DmaTradeExecutionFact` | `DMA`, archive-compatible source |
| Broker & Client Analysis | existing `dbo.VW_MIS_DMA_TradesAnalysis`; archive equivalent | configured analysis DB |
| Account Codes | `dbo.ET_vw_AccountCodeDetail` | `DMA` |
| Account-code coverage and duplicate alert | `dbo.ET_vw_AccountCodeDuplicateGroup` | `DMA` |
| B2B Broker list/detail | `dbo.ET_vw_B2BBrokerProfile` | `DMA` |
| B2B connection overrides | `dbo.ET_vw_B2BBrokerConfiguration` | `DMA` |
| B2B market configuration | `dbo.ET_vw_B2BBrokerMarketConfiguration` | `DMA` |
| B2B behavior | `dbo.ET_vw_B2BBrokerBehavior` | `DMA` |
| B2B limits | `dbo.ET_vw_B2BBrokerLimit` | `DMA` |
| B2B FIX assignments | `dbo.ET_vw_B2BBrokerFixAssignment` | `DMA` |
| ET broker groups and labels | `dbo.ET_vw_EtBrokerIdentity` | `BS` |
| ET end-client names | `dbo.ET_vw_EtClientIdentity` | `BS` |
| ATDL Analysis | `dbo.ET_vw_AtdlExecutionDetail` | `PostTrade` |
| Performance and latency | `dbo.ET_vw_DmaMessagePerformanceFact` | `DMAstream`, `Arch_dmastream` |
| Router configuration | `dbo.ET_vw_RouterMappings`, `dbo.ET_vw_RouterBrokers` | each `OrderRouter_*` DB |

No SQL view applies to FIX Parser (browser-local files), Rejected Orders/FIX Messages API cards (HTTPS APIs), tasks/preferences/access-control state (portal persistence), or administrator-imported monitoring queries. Writes for B2B, router and local-broker maintenance remain parameterized transactions or should become stored procedures; a view cannot preserve their locking and revision guarantees.

Runtime dates, filters, sorting, paging, row limits, Saudi/IB12 scope, account masking and Force Cancel revalidation remain in the API.
