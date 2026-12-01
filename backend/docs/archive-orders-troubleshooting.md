# Historical DMA Orders query and archive timeouts

The supplied Companion Page contained no page/document snapshot, and this runner cannot reach the production SQL databases. A specific production failure cannot be confirmed from that alone. The code review found several concrete failure paths that have been addressed below.

## Queries for the database team

- [Compatibility-server query](sql/historical-dma-orders.sql): the actual `findOrders` SQL captured with a representative one-day archive range, default sort and the non-Saudi scope. This is the backend used by the standard compatibility configuration.
- [Native ASP.NET query](sql/historical-dma-orders-native.sql): the native query template expanded with equivalent representative parameters. This path is enabled only when the native Orders migration setting and user routing conditions select it.

Both files are read-only and executable in SSMS. Replace database names and dates for the deployment. The end timestamp is exclusive: November 12 uses `2026-11-12T00:00:00` through `2026-11-13T00:00:00`. The portal binds parameters, adds predicates for the chosen filters and chooses sort expressions from an allowlist. The samples are not a capture of the user's unknown failing filter combination.

The archive connection supplies `dma.Orders` and `dma.Executions`. Securities, markets, brokers, status/side/term lookups, security/account codes and local brokers come from the configured live DMA reference database. The BS database supplies client and broker identity mappings. Missing archive tables, live cross-database permissions or BS access can therefore fail the entire query even when a simple archive Orders SELECT works.

Filtering, count/summary calculations and sorting precede pagination. Window totals intentionally require the entire matching set; a small page size alone cannot make a broad archive query cheap. `OPTION (RECOMPILE)` lets SQL Server compile for the selected date/filter values rather than reuse an unsuitable parameterized plan. No measured production performance improvement is claimed without the execution plan and real data.

## Concrete fixes

- Native Orders had a fixed 30-second SQL command timeout; archive commands now default to 180 seconds.
- Compatibility Orders list, scope, access checks and execution-detail requests now use the dedicated archive SQL budget.
- Historical DMA analysis and Broker & Client Analysis use the archive default when no explicit analysis timeout is supplied. ATDL date-range queries and historical Performance reads also use it.
- Performance archive-date discovery no longer requires an index named `IX_DBA_DMAServicesMessages_Timestamp`. SQL Server chooses an available access path instead of failing when that particular index is absent.
- Archive JSON/CSV browser requests use at least five minutes by default. The compatibility proxy also uses its five-minute client for archive requests, ATDL and Performance archive-date discovery. Caller cancellation is preserved. Other screens retain their existing limits.
- Orders and Performance distinguish SQL timeouts (504) from other database failures (503), retaining the operational log details for support.

## Settings

| Layer | Setting | Default |
| --- | --- | --- |
| Compatibility archive SQL | `SQL_ARCHIVE_REQUEST_TIMEOUT_MS` | 180000 ms |
| Analysis-specific override | `SQL_ANALYSIS_REQUEST_TIMEOUT_MS` | Optional; overrides the archive analysis default if explicitly set |
| Native archive SQL | `Reporting__ArchiveCommandTimeoutSeconds` | 180 seconds generally, 900 seconds in the OpenShift template |
| Native regular SQL | `Reporting__CommandTimeoutSeconds` | 30 seconds |
| Archive browser / compatibility proxy | request policy / dedicated HTTP client | 300 seconds |

SQL timeout values must be between 1 second and 10 minutes. Keep SQL limits below the outer HTTP/ingress window; increasing SQL past five minutes alone cannot extend an external IIS/Azure gateway limit. Existing `SQL_CONNECTION_TIMEOUT_MS` and pool-acquisition settings are separate from query execution and remain unchanged. External reverse-proxy limits still require deployment configuration.

## Verify the actual failure

From the `server` directory on the Windows host, in the same environment/identity used to run the portal:

```powershell
npm run db:orders -- --historical --date=2026-11-12
```

The command runs the real one-day Orders query, reports duration on success and probes missing SQL dependencies on SQL errors. It performs no SQL writes or permission changes. Running SSMS as a personal administrator does not establish that the service account has the same access.

Check `SQL_DATABASE_ORDERS_ARCHIVE` (default `Arch_dma`), `SQL_DATABASE_ORDERS`, the SQL listener and the BS identity database against the actual deployment. For the native path also check `ConnectionStrings__Archive` and `Reporting__ReferenceDatabase`.

If the query times out in SSMS too, capture its actual execution plan and review date access on Orders, OrderID access on Executions and identity/code lookup indexes with the database team. Do not remove the full-result sort/count or entitlement predicates to hide the problem. If it succeeds but the portal fails, correlate its new incident/request ID with server logs and inspect the proxy/client limit and service-account context.

Validation: all 86 regression suites passed, including the archive request-policy and Orders SQL-path tests; client production build, server typecheck and server lint passed. These checks use SQL request doubles and demo data, not the live archive. Native .NET compilation is unavailable in this runner. No SQL schema changes were applied.
