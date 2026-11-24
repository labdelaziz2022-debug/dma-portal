# DMA Control — Operations Workspace — Build Spec

Monorepo root: `/home/claude/dma-portal`
- `backend/server/` — Node + TypeScript + Express API (mock data layer standing in for read-only SQL Server)
- `frontend/client/` — Vite + React + TypeScript frontend

## Response envelope (every screen GET endpoint)

```ts
interface ApiResponse<T> {
  data: T[];
  lastUpdatedUtc: string; // ISO
  nextCursor: string | null;
  hasMore: boolean;
  appliedScope: Record<string, unknown>;
  warnings: string[];
}
```

Non-array/single-object endpoints (e.g. overview cards, B2Broker profile) use the same envelope with `data` as a single-element array or a dedicated shape documented per-endpoint — keep it consistent within each screen's own module.

## Roles

- `admin` — all screens incl. Access control
- `et_member` — Overview, DMA orders, DMA analysis, DMA performance, Inbound router, DMA securities, Business logic
- `brokerage_support` — Overview, DMA analysis, DMA performance, Inbound router, B2Broker workspace, DMA securities, Business logic

Screen permission is checked in Express middleware BEFORE any query executes. Additionally, data entitlement rules (below) are enforced independently — a user with screen access still only sees rows within their resolved scope.

For this mock build: no real login. A dev-only role switcher (top-right in the header) lets the demo user switch between the three roles at runtime by re-issuing a signed mock session token; the server is the source of truth for what the switched-to role may see (client just calls `/api/auth/dev-login` with a role and stores the returned token).

## Business rules (enforce server-side, in a shared `entitlements.ts` module used by every screen handler)

- `B2BBroker.Code` = FIX Tag 115 = a connection/sender route, NOT the business client.
- Many B2Broker codes -> one client list.
- Sell-side identity/grouping key: International Broker (`AccountsBrokerID`).
- Buy-side identity/grouping key: International Broker + Fund Manager (`AccountsBrokerID + AccountsAdviserID`).
- Account/SubAccount are booking entities beneath the client, not identity.
- Buy-side account scope restricted to resolved Fund Manager.
- Sell-side account scope = full authorized DVP account universe.
- Visibility is coverage-based and cross-hub.
- Saudi local GCC flow under International Broker 12 (`AccountsBrokerID === 12`) visible ONLY to users whose entitlement profile includes the Saudi desk flag (`desks: ['saudi']`). Everyone else: rows with `AccountsBrokerID === 12` AND `MarketID === 14` (KSA) are filtered out server-side, never just hidden in the UI.
- Egypt account identity = NIN + Trading Code + Counterparty.
- Saudi trading identity is CPA, not NIN (one NIN -> many CPAs) — reflect this in the mock security/NIN report data (Saudi rows carry a CPA field alongside/instead of NIN framing).
- Full NIN is PII: mask by default (`"xxxxx" + last 3 chars`), require `canRevealNin` entitlement to reveal, log/audit reveal actions (append to an in-memory `auditLog` array with user, timestamp, screen), and never include unmasked NIN in server logs.

Mock users to seed (`backend/server/src/mockData/users.ts`), each with a role + entitlement profile:
1. `admin@dma.local` — admin, full universe, canRevealNin true, desks: ['egypt','saudi','gcc']
2. `et.member@dma.local` — et_member, full universe (ET sees cross-hub), canRevealNin false, desks: ['egypt','gcc'] (no Saudi desk — used to demonstrate the IB12 wall)
3. `brokerage.support@dma.local` — brokerage_support, full DVP account universe (sell-side), canRevealNin true, desks: ['egypt','saudi','gcc']
4. `saudi.desk@dma.local` — brokerage_support, desks include 'saudi' — the only seeded user who can see IB12/KSA rows, for demoing the wall.

## Screens / endpoints (server routes under `/api/screens/...`)

1. **Overview** — `GET /api/screens/overview`
   - ordersToday, successfullyRouted, rejectedOrders, activeB2BrokerProfiles, suspendedB2BrokerProfiles
   - systemHealth: [{ system: 'DMA Portal'|'Inbound Router'|'B2Broker Config', status: 'healthy'|'degraded'|'down', message }]
   - latestOrders: last ~15 orders (subset of Orders columns)
   - routingFlow: [{ stage: string, count: number }] (queue summary funnel)

2. **DMA orders** — `GET /api/screens/orders` (keyset pagination, mirrors `06-dma-orders-mapping-template.sql`)
   - Query params: fromUtc, toUtc (max 7-day range, default = today, half-open bounds), hubId, b2bBrokerId, orderStatusId, marketId, orderSideId, account, clientName, securitySearch, status, ib, clientListScope, cursorOrderDateTime, cursorOrderId, pageSize (default 25, max 100), search (global)
   - Columns EXACTLY in this order per row: selection is client-only (not a data field), OrderID, OrderType, HubName, B2BBroker, Account, ClientName, Market, Stock, Quantity, Price, ExecutedQuantity, OrderStatus, FIXStatus, OrderExpiryTerm, ExpiryDate, ExecutionTerm, IB, OrderTime, BloombergCode, ReutersID
   - Scope tree endpoint: `GET /api/screens/orders/scope` -> hubs -> b2bBrokers nested -> clientListGroups
   - `GET /api/screens/orders/export.csv` — same filters, capped at 5000 rows, returns text/csv with a `warnings` header note if truncated (put the cap warning in an `X-Warnings` response header since CSV has no envelope)

3. **DMA Trade Analysis** (sidebar label; screen key stays `analysis`) — base `GET /api/screens/analysis/base` (mirrors `03-dma-trade-analysis.sql` result set 1) plus derived tabs computed server-side from the same filtered base rows (don't refetch per tab, compute in one handler and return a bundle). Rebuilt (2026-09) to match the "EFG Hermes — Broker Flow by Market" reference report the user supplied directly:
   - `source` (`today`|`historical`, default `today`) — same seam as Performance: `today` is always bounded to the one mock "current" business day (the swap-in point for a live query against `dma`), `historical` uses `fromDate`/`toDate` (max 31 days, the swap-in point for the same query against a separate `arch_dma` archive database). Echoed back in `appliedScope` as `source` and `dataSource` (`'dma'|'arch_dma'`).
   - `GET /api/screens/analysis` returns `{ source, overview: {...}, turnoverMatrixUsd: [...], turnoverMatrixLocal: [...], topSecurities: [...], topSecuritiesByMarket: [...], brokerGrouping: [...], base: [...] }` under the standard envelope (`data` = `[bundleObject]`, one element).
   - `topSecuritiesByMarket`: `{ market, buy: RankedSecurityAmount[], sell: RankedSecurityAmount[] }[]` — each market's own top-3-by-side ranking (the reference report's "Top Traded Securities" panel), independent of the flat top-20-across-everything `topSecurities` list kept alongside it.
   - `brokerGrouping`: `{ groupLabel, rawCodes: string[] }[]` — the reference report's "Broker Grouping Applied" table, read back out of the actual seeded B2BBroker codes grouped by `normalizeBrokerLabel` (never hand-typed, so it can't drift from what the grouping logic actually does).
   - The reference report's per-market "Broker turnover by market" stacked bar and "Consolidated Turnover" (local/USD, broker rows x market columns + a per-market Total row) are both built client-side from `overview.brokerTurnoverByMarket` / `turnoverMatrixUsd` / `turnoverMatrixLocal` — no separate endpoint needed for either.
   - `GET /api/screens/analysis/nin-report` — mirrors `05-security-nin-report.sql`; apply NIN masking per the caller's entitlement; if `revealNin=true` query param and caller lacks `canRevealNin`, ignore it and return masked + a warning string.
   - `GET /api/screens/analysis/top-securities-nin` — the reference report's "Top Traded Securities per NIN" panel: same filters as the bundle above, plus `nin` (free-text substring match against the masked NIN — works without `canRevealNin`, since the masked form is deterministic). Returns `{ byAmount: [...], byQuantity: [...] }`, each a per-market Buy/Sell top-10 ranking (by USD amount, or by executed quantity).
   - USD vs local toggle is a client-side view of the two matrices already returned.

4. **DMA performance** — rebuilt (2026-09) to mirror the real production query the user supplied directly, superseding the original `04-dma-technical-performance.sql` draft. That query is always bounded to one business day (`@myTime = CAST(GETDATE() AS DATE)`) against `DMAStream.DMAServicesMessages`, and returns five result sets off one fastest-match-per-`ReceivedClOrdID` temp table: orders/sec overall, orders/sec per `MarketServiceCode`, AVG/MIN/MAX round-trip per `MarketServiceCode` (no percentiles), orders/sec per `HubServiceCode`, and the raw fact rows.
   - `GET /api/screens/performance` — query params: `source` (`today`|`historical`, default `today`), `aggregation` (`raw`|`p90`|`p95`|`p99`, default `raw`), `hubServiceCode`/`marketServiceCode`/`msgType` (each **comma-separated** — multiple hubs and/or markets may be selected at once, e.g. several hubs feeding one market or one hub feeding several markets), `fromTime`/`toTime` (UTC `HH:mm` or `HH:mm:ss` — an intraday seconds-of-day window), `noCache` (`true` bypasses the 20s in-memory reporting cache and recomputes the bundle — what the header Refresh button sends), and for `source=historical` an optional `fromDate`/`toDate` range (max 31 days). Returns one bundle: `{ source, aggregation, businessDates, summary: {totalOrders, maxOps, avgOps}, overallSummary: RoundTripStats|null, opsSeries: [{secondUtc, ops}], perMarketSeries: [{marketServiceCode, series}], perHubSeries: [{hubServiceCode, series}], marketSummary: [RoundTripStats & {marketServiceCode}], hubSummary: [RoundTripStats & {hubServiceCode}], dailyTrend: [...] }` (`dailyTrend` only populated for `source=historical`). `overallSummary` is the same avg/min/max shape as one market/hub row, computed over the whole filtered set — it backs the always-visible "global monitor" strip above the tabs.
   - `aggregation`: `raw` returns the true avg/min/max (outliers included). `p90`/`p95`/`p99` sort each round-trip column ascending and trim to the bottom N% of the distribution before recomputing avg/min/max — so selecting P90 removes the extreme top-10% outlier tail from the min/max shown, not just from an extra percentile column. This is a display feature the user asked for directly (mirroring an existing Power BI dashboard); it is NOT a `PERCENTILE_CONT` figure and the source query has no percentile columns.
   - `GET /api/screens/performance/messages` — the raw `SELECT * FROM #max_market_time` result set, exposed as its own keyset-paginated (`cursorOrderId`) endpoint since it can be large; bounded to exactly one business day (today, or a single `businessDate` when `source=historical`); same multi-select hub/market/msgType and fromTime/toTime filters as the bundle endpoint. Plus `GET /api/screens/performance/messages/export.csv` (capped at 5000 rows) and `GET /api/screens/performance/reference` (dropdown option lists: hub/market/msgType/aggregation vocabularies + available historical business dates).
   - `GET /api/screens/performance/raw` — the whole business day's fact rows in **one uncapped-pagination response** (capped at 10,000 rows, not keyset-paginated), scoped only by `source`/`businessDate` — no hub/market/aggregation/time-of-day filtering server-side. This is the endpoint behind client-side filtering (see below): the client fetches a day's rows ONCE and recomputes everything else in the browser. Same `noCache=true` bypass as the bundle endpoint.
   - `HubServiceCode` ∈ {RORINBound, BLPInBoundRouter, RORINBoundRouter, LD4InBound, FDSInBoundRouter}; `MarketServiceCode` ∈ {DirectADX, DirectDFM, DirectEGX, DirectKSA, DirectKuwait, ROROutBound}; `MsgType` ∈ {D, F, G} — read directly from the user-supplied sample export, not invented.
   - "Today" vs "Historical" (`source`): the live query always reads one day off the live reporting DB; `source=historical` is this portal's deliberate mock stand-in for pointing the identical query at a **separate** historical/archive database connection — see `backend/server/src/db/README.md` for the documented swap-in seam. Never blend today's and historical facts in one response.
   - Client: multi-select checklist filters (Markets/Hubs — "Select all" + individual; the Msg type filter was removed from this screen's UI per user request, though the server param above still exists and other callers may still use it), a Raw/P90/P95/P99 aggregation toggle, a UTC seconds-of-day From/To filter, and drag-to-zoom (plus Zoom in/out/Reset buttons) on the intraday orders/sec chart, which also labels several minute-level x-axis ticks (not just first/last) and draws y-axis gridlines for readability. `MultiSelectChecklist`'s `selected` prop is always the literal, explicit checked list (never "`[]` means everything") — the page defaults both axes to fully-checked once the option lists load, and a deliberately-empty selection renders an empty state rather than being sent to the server as "no filter."
   - Client-side alerting lets a user configure metric-threshold alerts (summary OPS metrics, or per-market round-trip metrics) with a chosen highlight color each — a display-only feature persisted to the browser's `localStorage`, out of scope for the server contract above. Alerts are edited from a bell icon in the app header (`AppShell`, reachable from every screen), which flashes while any enabled alert is breached; the user independently chooses any combination of a flashing bell, a pulsing screen-edge flash, and a one-shot notification sound per new breach. Only the Performance screen evaluates alerts live (it's the only screen with the data), reporting its evaluated snapshot into a shared `AlertsContext` the bell reads from.
   - The header Refresh button on this screen calls the bundle endpoint (Historical) or the raw endpoint (Today) with `noCache=true` and writes the result straight into the query cache, bypassing the 20s in-memory reporting cache server-side — a genuine "refetch, don't reuse the cached value" as opposed to the default polling/refetch behavior every other screen's Refresh button uses. Because the mock data generator is deterministic per server process, the *numbers* returned won't change on a forced refresh in this mock build — the bypass itself is real and documented as such.
   - **Client-side filtering (Today mode only) — minimizing DB calls.** For `source=today`, the client fetches the whole business day's raw rows ONCE via `/performance/raw` and caches them (`frontend/client/src/lib/performanceAggregate.ts` ports the exact same `statsFor`/`filterByTimeOfDay`/bucketing logic the server uses). Every hub/market/aggregation/time-of-day filter change after that is recomputed entirely in the browser from the cached rows — **zero additional server requests** per filter interaction. Only two things re-hit the server: an explicit Refresh click, and the configured auto-refresh schedule (below). Historical mode is NOT included in this — a multi-day range's daily-trend rollup would mean shipping tens of thousands of rows to the browser for one page load, so Historical stays server-filtered/aggregated per request, same as before. The Raw messages tab (search + CSV export) also stays server-paginated in both modes — a searchable, exportable grid is the one part of this screen where server-side pagination is the right call regardless of the dataset already being cached client-side for the summary views.
   - **Configurable auto-refresh** (`frontend/client/src/lib/autoRefresh.ts`, `components/AutoRefreshSettings.tsx`; configured from Access Control → "Refresh schedules", not from this screen's own sidebar — see section 9): the admin sets an active time-of-day window (UTC from/to) and a refresh interval in minutes; outside that window, or with the recurring schedule turned off, nothing polls the server at all — data only updates on a manual Refresh, or a one-time time (below). The panel shows the resulting "≈N refreshes/day" so the window+interval combination stays legible as one number. On top of that recurring schedule, any number of one-off "refresh at HH:mm" (UTC) times can be added per screen — each fires once on its day (5-minute grace window, per-day dedup so it can't double-fire), independent of whether the recurring schedule is enabled. Persisted per-browser in `localStorage`, same pattern as alert preferences.
   - **Round-trip tab chart.** An intraday `LineChart` ("Avg total RTT over time", Today mode only — Historical stays on the "Daily trend" tab), bucketed by minute (`rttSeries`/`RttPoint` on `PerformanceBundle`; `rttSeriesOverall` server-side, `bucketByMinuteRtt` client-side, kept in lock-step) sits above the two round-trip summary tables.

5. **Inbound router** — `GET /api/screens/router/messages` (recent messages: messageId, source, messageType, b2bBroker, routeStatus, latencyMs, receivedAtUtc) and `GET /api/screens/router/mappings` (mirrors `01-b2broker-workspace.sql` result set 6: router, b2bBrokerCode, b2bBrokerId, marketCode, marketId, marketCodeType, securityCode, handleInstruction, accountCode, targetSystem, marketCodeValidationWithB2BBroker) with `router` filter (BlpIn/FdsIn/RorIn) and `marketCodeType` filter tied to the selected B2Broker.

6. **B2Broker workspace** — `GET /api/screens/b2broker/search?query=` (by B2BrokerID, raw code, client-list group, IB, FM) and `GET /api/screens/b2broker/:id` returning `{ profile, configKeys, marketBehaviors, matchingCriteria, routingMappings, marketLimits, marketConfig }` (mirrors all 8 result sets in `01-b2broker-workspace.sql`).

7. **DMA securities** — `GET /api/screens/securities` (search by SecurityID/SEDOL/ISIN/RIC/exchange symbol/Bloomberg/BourseMarketCode/OrdersIdentifier/Other; mirrors `02-dma-securities.sql` all 3 result sets merged: security master + linked B2Broker connections + linked order count) and `GET /api/screens/securities/:id/orders` for the "navigate to linked orders" action, `GET /api/screens/securities/:id/b2brokers` for the "navigate to linked B2Broker profiles" action.

8. **Business logic** — `GET /api/screens/business-logic` — static structured policy content (client identity, Tag 115 resolution, account scope, Egypt rules, Saudi rules, settlement model/entity, Saudi IB12 wall) as structured JSON the client renders as read-only prose sections. No filters, cache 5 min.

9. **Access control** — admin-only: `GET/PUT /api/screens/access-control/role-matrix` (role -> screen -> boolean), `GET/POST/PUT/DELETE /api/screens/access-control/client-list-groups` (id, name, side: buy|sell, groupingKey ('IB'|'IB+FM'), rawCodes: string[]). All writes are in-memory only (this is a view-only product overall — Access control is the one screen that's inherently config, per the prompt; keep writes in-memory, not persisted to "SQL"). Also hosts "Refresh schedules" — a client-only (not server-backed) config, one row per auto-refreshable screen (Overview, DMA Analysis, DMA Performance, Inbound Router, B2Broker Workspace, DMA Securities, Business Logic — DMA Orders and Access control itself are excluded, manual Refresh only), each with an independent active UTC time window + interval-in-minutes, plus any number of one-off "refresh at HH:mm" one-time times (fire once per day regardless of the recurring schedule, 5-minute grace window, per-day dedup). This is the only place DMA Performance's refresh schedule is configured — it no longer has its own "Data refresh" panel in its filter sidebar. Persisted in `localStorage` (`lib/autoRefresh.ts`), consumed by `lib/useScreenQuery.ts`'s optional `screenKey` for most screens and by a specialized scheduler on the Performance screen (see section 4).

## Non-negotiable engineering constraints (reflect in code/comments even though DB is mocked)

- Never `SELECT *` / no client-composed SQL — mock layer should still be structured as if parameterized (comment showing the real query each mock function stands in for, referencing the matching .sql file).
- Bounded half-open UTC ranges everywhere a time range applies; reject invalid/over-max ranges with 400 + the message text from the .sql files (`THROW` messages).
- Reference-list endpoints (lookups: hubs, markets, statuses, etc.) cached 5 min server-side (simple in-memory TTL cache module `backend/server/src/lib/cache.ts`); active reporting screens cached 15–30s per (screen+filter-hash) key, independent per screen.
- Default page size 25 / max 100 enforced server-side regardless of what client sends.

## Visual design (client)

- Dark navy (`#0b1830`-ish) left sidebar; white/light-grey (`#f5f6f8`) working surface; status colors restrained: green `#1f9d55`, blue `#2563eb`, amber `#d97706`, coral `#e2574c`.
- Serif page titles (e.g. "Source Serif 4" via @fontsource or system Georgia fallback — no external CDN font fetch needed at runtime, self-host via npm package or system stack), compact sans body (Inter/system-ui), monospace for IDs/codes (ui-monospace/SFMono).
- Dense tables, sticky toolbar + sticky header, subtle 1px borders, 4-6px radius cards, clear active/focus states, keyboard operable, visible focus rings, loading skeletons, empty states, error banners.
- No stock imagery. Charts: lightweight inline SVG/canvas (small custom components or a tiny lib like `recharts`) — data-focused, no chart-junk.
- Responsive: desktop/laptop/tablet/mobile breakpoints; sidebar collapses to a drawer under ~900px. Above that width, a topbar toggle collapses the sidebar to an icons-only rail on demand (persisted in `localStorage`, independent of the mobile drawer). Any screen's in-page `Tabs` row has its own built-in "Hide tabs"/"Show tabs" toggle.
- An alert bell in the topbar (see DMA performance's alerting notes below) is present on every screen, next to the role switcher.

## Header (every screen)

"Last updated · this page" in Africa/Cairo time (convert from `lastUpdatedUtc`), Refresh button (disabled + spinner while in flight, ignores duplicate clicks), independent per screen (own TanStack Query key, own cache). On DMA performance specifically, Refresh also bypasses the server's reporting cache (`noCache=true`) rather than just replaying a cached value — see that screen's section.

## Deliberately out of scope

No write actions anywhere except Access control's in-memory role matrix / client-list groups. No force-cancel. No real SQL Server connection (mocked, but structured to be a clean swap-in later — isolate all mock data behind `backend/server/src/mockData/*` and a single `backend/server/src/db/index.ts` facade that today returns mock data and is where a real `mssql`/`tedious` pool would plug in later; leave a `backend/server/src/db/README.md` explaining the swap: connection pool max 10 / 5s connect timeout / 15s query timeout, read-only login, parameterized queries only).
