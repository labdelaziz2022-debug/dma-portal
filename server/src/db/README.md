# Read-only SQL Server data sources

The production reporting listener is configured through `server/.env`. Windows
trusted authentication is used, so the Node process connects as the Windows
identity running the API and no SQL password is stored in the project.

For a user to connect with their own database permissions, they must start the
API on their Windows machine while signed in with their own domain account. Run
`npm.cmd run db:check` from `server/` first; it reports the Windows identity SQL
Server received and verifies read access to every configured reporting database.
Opening only the browser does not transfer the visitor's Windows identity to a
centrally hosted API—the central API would use its Windows service account.

Current screen mapping:

| Screen | Today | Historical |
| --- | --- | --- |
| DMA Orders | `DMA` | — |
| Card Monitor | `DMA.Monitoring.Cards` definitions and imported read-only queries | — |
| Inbound Router | `DMA` | — |
| B2Broker Configuration | `DMA` | — |
| DMA Securities | `DMA` | — |
| DMA Trade Analysis | `DMA` | `Arch_dma` |
| DMA Performance | `DMAstream` | `Arch_dmastream` |

`sqlServer.ts` maintains one connection pool per database. The repositories in
this folder issue parameterized, bounded `SELECT` queries only. Access Control
changes remain in memory and never write to these databases.

Monitoring card definitions are copied into `server/data/monitoring-state.json`
only after an administrator explicitly imports them. Visibility, alert style,
acknowledgement, mute state, and whitelist rules are stored in that local control
file; the production `DMA` database is never updated. Imported query text is
validated as a single read-only `SELECT`/CTE statement and result sets are capped.

## Configuration and safety

1. Copy `.env.example` to `.env` and set the availability-group listener and
   database names for the environment.
2. Connection pools use:
   - **Max pool size: 4.**
   - **Pool acquire timeout: 60 seconds.** This leaves enough time for the
     first Windows-authenticated production connection to be established.
   - **Connect timeout: 30 seconds.**
   - **Query timeout: 60 seconds** for the bounded archive/reporting queries.
   - Grant the user's **Windows account or Active Directory group**
     `db_datareader` (or a narrower reporting role) only. Do not create or store
     a SQL username/password for this portal. The API must never be able to write to the OLTP
     schema. `AccessControl` writes stay in-memory and
     should remain in-memory (or move to a small separate config store) in
     production too — they are not meant to hit the DMA reporting replica.
   - Prefer a reporting replica / read-only routing connection string over
     the primary if one exists.
3. New repositories must run a **parameterized** query (never
   string-concatenated values, never
   `SELECT *`, never `NOLOCK`, never `CAST(timestamp AS date)` in a
   predicate — use half-open `>= @FromUtc AND < @ToUtc` ranges instead) and
   return rows shaped like the existing TypeScript interfaces.
4. Keep every bounded-range/`THROW`-style validation in
   `lib/dateRange.ts` — those limits (7-day orders range, 31-day analysis
   range, 1-day performance range) are enforced in the API layer
   independent of whatever the underlying query does, so they don't
   regress if a query is rewritten.
5. Keep `lib/entitlements.ts` as the policy source for the Saudi IB12 wall
   and NIN masking. Repository predicates may enforce that scope earlier for
   safety and efficiency, but must not weaken it.
6. Reference-list caching (5 min) and reporting-result caching (15-30s) in
   `lib/cache.ts` should sit in front of the new async query calls exactly
   as it does in front of the mock data now — swap the compute function
   passed to `cache.getOrSet`, not the caching itself.

## Result-set → screen mapping

| Screen | Source `.sql` file |
| --- | --- |
| Overview | ad hoc aggregate over Orders/B2BBrokers — no single supplied file |
| DMA orders | `06-dma-orders-mapping-template.sql` |
| DMA orders CSV export | `06-dma-orders-mapping-template.sql` (same predicate, capped at 5000 output rows) |
| DMA analysis (base + tabs) | `03-dma-trade-analysis.sql` (result sets 1-9) |
| DMA analysis — Security/NIN report | `05-security-nin-report.sql` |
| DMA performance | `04-dma-technical-performance.sql` (result sets 1-7) |
| Inbound router — mappings | `dmaReferenceRepository.ts` using local router configuration tables |
| Inbound router — activity | `dmaReferenceRepository.ts` using recent `DMA.Orders` |
| B2Broker workspace | `dmaReferenceRepository.ts` using `DMA.B2BBrokers` and configuration tables |
| DMA securities | `dmaReferenceRepository.ts` using `DMA.Securities` and `DMA.SecurityCodes` |
| Business logic | static content, no query |
| Access control | static/in-memory config, no query |

## Production schema notes

- `DMA.B2BBrokers` does not expose `AccountsBrokerID` or
  `AccountsAdviserID`. Live trade analysis groups by the stable B2B connection
  id/code; a requested fund-manager filter returns no inferred rows.
- The non-Saudi production scope conservatively excludes KSA because the
  account-master mapping required to isolate IB12 is not present in DMA.
- `DMAServicesMessages.ProcessingTime` is the indexed, interactive latency
  measurement used by DMA Performance. The raw four-leg correlation join is
  not run interactively because the correlation columns are not indexed.
- Inbound Router, B2Broker Configuration, and DMA Securities are deliberately
  independent read-only workspaces. They do not expose broker-to-security,
  security-to-order, or broker-to-order navigation relationships.
