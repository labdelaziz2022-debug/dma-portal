# DMA Portal architecture and performance review

Reviewed and refactored on 4 October 2026. This package is for local development; nothing was deployed and no live database schema was changed.

## Scope and approach

Before editing, I inventoried the entire source tree, parsed all 131 original TypeScript modules, traced imports and application entry points, and reviewed frontend/provider/API interactions, route authorization, repositories, SQL construction, schedulers, configuration and persistence. The original source inventory contained 139 TypeScript/CSS files and approximately 30,700 lines. Detailed flow review focused on orders, reporting, client/account codes, monitoring, permissions, task follow-ups and workspace settings. The final dependency review parses 133 TypeScript modules; only the required ambient `vite-env.d.ts` is outside application/script import reachability.

This was a source review, local build/test exercise and mocked-data browser verification. I could not connect to the user's Windows-authenticated SQL Server, collect its execution plans, or measure production query latency. Business-sensitive SQL joins, status mappings, market restrictions, CPA coverage rules, calculations and date limits were preserved. No speculative indexes or financial-rule rewrites were applied.

## Existing architecture

- React/TypeScript pages run inside shared authentication, workspace and notification providers. TanStack Query manages most remote state; the typed fetch wrapper carries bearer sessions and cancellation.
- Express routers enforce authentication and screen permissions, validate filters, apply reporting scopes and return the established response envelope.
- Repository modules read SQL Server through shared Windows-authenticated connection pools. Source flags retain the existing SQL/mock behavior. The browser does not supply the Windows database identity.
- Tasks, user settings and monitoring runtime/configuration use local JSON files. Role permissions and broker/client group configuration still use process-local state. These are single-process storage choices, not a distributed architecture.
- Monitoring imports configured read-only queries, schedules execution, classifies rows, maintains acknowledgement state and emits notifications. Task follow-ups create recipient-scoped reminder records.

## Prioritized findings and outcomes

| Priority | Problem | Outcome |
| --- | --- | --- |
| Critical | Demo tokens used a known signing secret and had no meaningful expiration. | Replaced with a configured private key or random process key, timing-safe verification, payload checks, expiration and production startup guard. Local demo role switching is preserved. **Real identity-provider authentication remains required before shared production use.** |
| High | Permission/card changes could mutate state before all fields were validated. | Validate whole updates before committing; reject malformed rules and oversized condition sets. Admin access protection remains intact. |
| High | File writes could leave memory ahead of disk, lose concurrent changes, or silently reset corrupt state. | Shared atomic-file helper; serialized task/settings mutations commit after successful writes; corrupt files fail startup. Monitoring snapshots are coalesced and shutdown surfaces failed flushes. Monitoring mutations still save asynchronously. |
| High | Concurrent cache misses duplicated SQL/computation work; cache retention was unbounded. | Per-key shared computations, TTL/LRU eviction, 128-entry cap and a 32 MiB serialized-size budget. Oversized responses are returned without retention. Invalidated old computations cannot repopulate entries. This budget is not an exact heap-memory limit. |
| High | Monitoring polling rehashed every row; simultaneous refreshes could flood pools; stale queries could restore removed cards. | Cache first-seen timestamps during query processing, compile rule groups once per query, limit active queries to two, and guard results with card membership/configuration revisions. |
| High | Role changes and overlapping settings saves could expose stale data or overwrite newer edits. | Cancel and clear query state on identity changes, use user-scoped shared settings queries, serialize workspace saves, and reject stale responses by write version/session ownership. Failed settings loads block destructive replacement with empty defaults. |
| High | Vulnerable dependency versions. | Patched brace-expansion within its existing major and constrained qs to the patched 6.16 series. Production server audit is clear; client runtime advisories remain as described below. Development Vite advisories also remain. |
| Medium | All route pages were loaded into the initial frontend bundle. | Lazy route imports with loading and error boundaries; shell remains usable while a page loads. |
| Medium | Requests could wait indefinitely; resource shutdown was incomplete; operational errors could reveal SQL details. | Shared client deadlines/cancellation cleanup, controlled retries, scheduler shutdown/draining, pool cleanup, safe error envelopes and classified logs with request IDs/durations. |
| Medium | Retired code and broken server lint setup obscured maintenance. | Removed unreachable modules and retired client APIs/query keys; added server ESLint configuration and a root test/build/lint entry point. |
| Low | Large UI files and CSS layering remain expensive to maintain. | Documented for smaller, behavior-focused follow-up refactors rather than a risky wholesale rewrite. |

## Incremental implementation and verification

1. **Cache and authorization boundaries:** replaced duplicate miss work with a bounded cache; validated role/card patches before applying them; hardened demo token signing. Regression tests cover 64 concurrent misses, expiration/eviction, failed computations, invalidation races, token forgery/expiry and permission-update rollback.
2. **Persistence and concurrency:** extracted `JsonFileStore`, `LatestJsonWriter` and `TaskLimiter`. Task/settings writes now serialize and roll back on disk failure; background monitoring retains one active and one pending snapshot. Tests cover 50 concurrent mutations, clone isolation, corrupt files, temporary-file cleanup, coalescing, reentrant writes, failed flush/recovery and bounded work.
3. **Monitoring hot path:** compile notification/mute groups once, normalize each row once, and reuse first-seen timestamps during snapshots. Preserve grouped AND/OR matching, legacy first-column behavior, blank/null distinction, Star priority, muted visual alerts and individual/shared acknowledgement semantics. Tests exercise those semantics plus card removal during an active query.
4. **Application lifecycle and API handling:** separated `createApp()` from port/scheduler startup. Added loopback binding by default, API no-store/nosniff headers, parser-error handling, safe logging and graceful cleanup. Real HTTP tests cover authentication, forbidden access, task creation/completion, invalid permission updates, malformed JSON, internal saved links, mocked overview and retired-route behavior.
5. **Frontend architecture and state:** added route splitting/error isolation, deadlines, session-expiry handling, role cache cleanup and ordered workspace saves. Replaced repeated table `indexOf` work with a memoized row map and a spreadsheet spread-maximum with a safe reduction. Browser checks preserve the existing unified clients/codes experience and card presentation.
6. **Removal and tooling:** removed the unreachable OverviewPage, StatCard, BarChart, performanceAggregate, retired background account-code job service and business-logic mock, plus their retired frontend API/query-key helpers. Retired persisted data files were retained rather than deleting user data. Required ambient type declarations remain.

## Measured improvements

| Measurement | Before | After |
| --- | ---: | ---: |
| Computations for 64 simultaneous identical cache requests | 64 | 1 |
| Row hashes during 100 dashboard reads of a 5,000-row card | 500,000 | 0 |
| CPU time for those dashboard reads in the local benchmark | 1,172 ms | Less than 1 ms at rounded measurement resolution |
| Main production JavaScript bundle | 545.04 kB | Approximately 261 kB |
| Main bundle compressed with gzip | 154.93 kB | Approximately 82 kB |

The main bundle is about 52% smaller before compression. These are local measurements, not production SQL/API latency claims. The polling benchmark isolates snapshot processing; JSON serialization, network transfer and browser rendering still cost time. ExcelJS remains an approximately 939 kB lazy chunk and is still loaded when spreadsheet functionality is used.

Reporting cache keys now normalize filter order. Forced performance refresh warms the ordinary cache key. Stable broker/router/security reference lists receive five-minute TTL caching; reporting data keeps its existing short TTL. Reference changes may therefore take up to five minutes to appear through these cached lookups.

## Validation

- Both TypeScript/production builds pass.
- All ten regression suites pass via `npm.cmd test` from the project root.
- Server lint passes without errors or warnings. Client lint has zero errors and ten existing Fast Refresh export-organization warnings.
- Browser verification covers 21 layouts across 1,366, 768 and 390 pixel widths, without horizontal page overflow. It checks code-to-client lookup, client search mode, GMT ages under a Cairo browser timezone, broker/Bloomberg/rejection summaries, readable badge sizing, notification-edit navigation, settings expansion and permission saving.
- Additional browser checks exercise overlapping save/remove operations: at most one settings save is active and the final saved-view list reflects the newer edit.
- Tests use temporary state files, mocked SQL boundaries and fixture browser responses. They do not prove live SQL, native Windows notifications, OS sound delivery, shutdown signals on Windows, or production identity-provider behavior.

## Dependency audit and security limits

After compatible fixes, `npm audit --omit=dev` reports **zero server advisories** and **four moderate client advisories** (React Router/React Router DOM and ExcelJS/transitive uuid; package counts include affected dependants). No high or critical production dependency advisory remains in these audit results.

The full client audit additionally reports a **high Vite development-tool advisory** and a moderate esbuild advisory. The full server audit also flags the development-only ESLint parser/glob dependency chain (braces and affected dependants); upgrading the TypeScript ESLint toolchain is a separate compatibility check. Those development-tool findings are not included in the production-only zero-advisory server result. The installed Vite 5 series remains in place; npm suggests a major Vite upgrade, which must be checked against Node versions, plugin compatibility and the Windows development workflow. Keep the development server bound locally. Audit results are a point-in-time check, not a security guarantee.

The suggested React Router fix is a major version upgrade; SSR-specific exposure is absent in this client-rendered portal. Internal saved-view/investigation links now reject external, backslash and control-character paths to reduce the open-redirect surface. The suggested ExcelJS audit fix would downgrade the library; it was not applied blindly. Review a maintained compatible release or replace the export adapter, with workbook/import regression tests. The older uuid API is transitive, so forcing a new major without checking its callers is unsafe.

Parameterized SQL filters and validated identifiers were retained. The monitoring SQL guard now lexes escaped quotes, delimited identifiers and nested comments, and rejects forbidden/multiple statements. It is **defense in depth**, not a complete SQL parser or entitlement system: the host's Windows account must still have read-only database permissions. Arbitrary imported SELECT queries may expose data outside application-level desk restrictions, so only trusted administrators should configure them.

Bearer sessions remain in local storage and demo identities remain selectable. Production deployment needs real identity verification, a session-storage/CSRF design appropriate to that authentication method, rate limiting and durable authorization/audit policy. No secrets or SQL exception details are included in the report or HTTP logs.

## Remaining technical debt and recommended next work

**Critical:** Integrate a real identity provider before network production use; remove demo identity selection from that deployment. Define authorized monitoring-query scope alongside database grants.

**High:** Review the Vite and TypeScript ESLint development-tool migrations and remaining runtime advisories. Confirm financial/reference provenance: live reporting still mixes some seeded currency/market/broker-health data, and Bloomberg account-code type assumptions differ between query families. These may be business-specific and were preserved. Obtain representative query plans and SQL logical reads before optimizing OUTER APPLY/window/aggregation queries or changing indexes. Move permissions/groups and audit records to durable storage if restart persistence is required. Monitoring saves remain asynchronous and can return success before disk write completion; use awaited transactional mutations if durable acknowledgement/configuration guarantees are required.

**High:** Define event/reminder retention and recovery policy. Existing monitoring retention can evict older events, including unacknowledged ones; persisted new-row payloads and the append-only in-memory audit array can grow. Preserve the current workflow until policy is agreed. Move large FIX parsing to a worker with cancellation and bounded input/streaming if real files cause UI stalls.

**Medium:** JSON storage and caches are explicitly single-process. Before multiple API instances, introduce shared transactional task/settings storage, version checks, scheduler ownership and a shared invalidation strategy. Split OrdersPage, PerformancePage and B2BrokerPage along existing filter/result/export boundaries, adding behavior tests first. Add full record-level schema validation for loaded state, not just top-level file schemas. Expose persistence failures and cache/query queue statistics through authenticated operational health metrics.

**Medium:** Measure p50/p95 API latency, SQL CPU/logical reads, pool wait time, rows/bytes returned and browser long tasks on representative data. Evaluate keyset pagination, query/index changes, incremental monitoring payloads, table virtualization and caching from that evidence. The existing index proposal file is a DBA review artifact; no index installation was performed here. Test local Windows SQL connectivity with `npm.cmd run db:check` and critical read-only screens before relying on live results.

**Low:** Consolidate layered CSS and separate mixed component/helper exports to clear Fast Refresh warnings. Add CI for builds, regression suites, lint and dependency review. Improve observability incrementally rather than adopting a distributed-service architecture before there is a demonstrated need.

## Running locally

Install using `npm.cmd ci --include=dev` separately in `server` and `client`, then run `npm.cmd run dev` in each folder/terminal. The existing PowerShell policy workaround remains `npm.cmd`; no execution-policy change is needed. Configure Windows SQL access as described in README.md. New signing/host/deadline options are documented in the example environment files. Restart the API and switch/select a demo user if an older token is rejected.

From the root, run `npm.cmd test`, `npm.cmd run build` and `npm.cmd run lint`. No deployment step is required or included.

## Startup correction — 5 October 2026

The delivered monitoring state contained 103,215 null bytes instead of JSON.
This was missed by tests that initialized temporary empty defaults. The strict
loader therefore crashed before the API listened on port 4000, producing Vite
ECONNREFUSED errors. The original bytes are preserved as a backup in this
package, and the shipped monitoring state is now valid JSON. There are no
recoverable card definitions in those null bytes. Restore a valid earlier
state backup or re-import/configure the monitoring cards.

The shared loader now accepts Windows UTF-8 BOM and BOM-marked UTF-16LE/BE
files. It backs up empty/null-only files before atomically writing defaults;
partially malformed JSON and invalid schemas still fail closed without changes.
File-access/recovery errors are not treated as missing files. The tenth suite
checks encoding preservation, recovery backups and idempotence, malformed-file
protection, every shipped JSON data file, and actual Express health startup
using copies of the packaged state with a mocked native SQL boundary. All ten
suites, the server build and server lint pass after this correction.

## Card threshold correction — 9 October 2026

The user selected threshold control for both notifications and flashing. Previously, below-threshold detections generated muted events that still flashed red, and Star events bypassed the numeric threshold. New detections now require a nonempty actionable result meeting the threshold. Pending historical events are dynamically suppressed below threshold without modifying acknowledgement history. The frontend excludes suppressed events from pending counts, sound, desktop notifications and new-row flashing, and displays Below threshold. Star matches override mute only once the threshold is met. Whole-number validation replaces silent fractional truncation. All 11 regression suites, both builds and lint (zero errors; ten existing frontend warnings) pass. See THRESHOLD_FIX.md for details.
