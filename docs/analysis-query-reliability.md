# Analysis query reliability

Incident references supplied: `UX-5FA0A309` (historical DMA Trade Analysis) and `UX-67C8E4FB` (Broker & Client Analysis). These references identify user-facing failures; without the corresponding server logs they do not establish whether the cause was timeout, SQL permissions, an unavailable reporting view or another SQL error.

## Changes

- Both report repositories use node-mssql 12's per-request `overrides.requestTimeout`, defaulting to 120,000 ms for Today and the archive budget (180,000 ms) for Historical. `SQL_ANALYSIS_REQUEST_TIMEOUT_MS` accepts 1,000–600,000 ms and explicitly overrides either default. Other SQL requests retain their existing timeout. See [archive timeout settings](archive-orders-troubleshooting.md).
- Analysis browser requests allow 300,000 ms. ASP.NET's compatibility bridge uses a separate 300-second analysis client; other compatibility endpoints retain 180 seconds. External IIS/Azure/ingress time limits still apply. Raising SQL above the five-minute HTTP window requires coordinating those outer limits; an asynchronous report workflow is preferable for longer runs.
- Historical execution rows are aggregated by OrderID before security, currency, broker and client identity lookups. Date predicates remain half-open and operate on the original datetime columns. Existing weekly Trade Analysis batching, volume limits, bound filters, enabled-market checks, entitlement rules and USD validation remain in place.
- Broker & Client Analysis converts NIN to nvarchar before applying text collation in its identity lookup. This supports numeric NIN columns in reporting views and avoids SQL error 4191 at that expression.
- SQL timeouts return HTTP 504 with a shorter-range/filter suggestion. Other database failures remain HTTP 503, with a service-account/read-permission hint. SQL details stay in operational logs.

## Deployment and verification

Rebuild/restart the compatibility server, ASP.NET API and client. The new SQL timeout has a default, so an environment override is optional. No SQL writes or schema changes are performed by this fix.

The runner cannot reach the live reporting databases or service-account context. There are therefore no credible production before/after query timings. Use the original failing filters on deployment, first with one historical day and then the requested range. If either reference recurs, correlate the new request/incident ID with operational logs; inspect the SQL error number/code and execution plan. Confirm the service account can read archive Orders/ExecutedQuantities, live reference data, BS identity tables and the configured currency-rates view or linked server. Today Broker & Client Analysis also requires the configured reporting view and database.

Execution-plan review should confirm date-index access to Orders and an OrderID index on ExecutedQuantities. Index changes require the database team's review and are not applied by the portal.

Validation: client production build, server typecheck and the analysis timeout, Trade Analysis USD/query, Today/Historical, workspace, Broker & Client Analysis, insights and identifier/privacy regression checks. Live SQL execution plans/timings and native .NET compilation are unavailable in this runner.
