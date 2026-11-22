# ET Portal — screen review and proposed design

Review date: 2 November 2026 (Cairo). **Proposal only: no application, API, SQL, permission or business-rule changes in this review.**

## What was reviewed

Current React routes/navigation, page components, shared tables/search/export controls, SQL/reporting contracts, identity lookups, date boundaries, monitoring state and settings persistence. Browser evidence is produced with the actual built client against an isolated mock-data API at 1600×1000 and 1280×1000. This is not production SQL, AD, endpoint or real-volume validation. Dynamic detail routes require existing IDs; an empty/not-found fixture is not a production defect.

The portal already supports trading operations, reporting, reference maintenance, incident monitoring and investigation. Improve its organization and consistency rather than replace these workflows. Existing APIs, route URLs, source databases, role/desk restrictions, Saudi scope and confirmation rules must survive.

## Browser review evidence

The first complete pass covered **25 route surfaces × 2 desktop widths = 50 layout checks** against the isolated mock-data API. No JavaScript errors or screen error boundaries were recorded. **Team Tasks has document-level horizontal overflow at 1280 pixels**; this is a concrete layout issue to address in the implementation phase, not fixed during the design review. All other checked route/width combinations stayed within the document width. Separate browser checks exercise the proposal's source switching, market/search filters, empty state, inspector, FIX sequence and sample CSV export; the proposal makes no API calls.

This is a layout/smoke review, not proof that every production endpoint, mutation or business calculation works. Screen controls and business rules were also reviewed in source; existing test results from previous work are not represented as a new exhaustive test run here.

## Findings and priorities

### High priority — establish correctness and trustworthy interpretation

1. **Different date semantics:** DMA Trade Analysis uses UTC Today; Broker/Client and ATDL business-date controls use Cairo calendar dates. A Cairo date label does not prove source timestamps are converted. Show the actual report basis and resolved range on every screen/export. Obtain an explicit business-date rule before changing query boundaries.
2. **Persistence gap:** compatibility role/screen matrix and manual broker groups still mutate process memory (`backend/server/src/mockData/accessControl.ts`, `routes/accessControl.ts`). The native startup also warns when its account/settings store has no database configured. Existing atomic JSON storage for other services does not make every store durable. Catalogue each store, then make a separate reviewed persistence change, with backup/restore and restart tests. Follow the user's JSON preference where compatible with the native authentication store; do not silently put credentials in ordinary JSON files.
3. **Dataset boundaries vary:** Orders and dedicated analyses have full-match server behavior; generic configuration-table filters work on supplied/loaded rows. Large analysis sources have 50,000-group/record safeguards. Show scope, returned count, total match count where known and export scope. Do not describe capped or loaded data as the full database.
4. **Identity constraints:** client names require AccountCodes → AccountID → ETclients.ClientID. Conflicting mappings stay unresolved. The Broker/Client view lacks raw broker code: its adviser/IB mapping remains unavailable, as requested. ATDL account pairs remain separate identities unless verified. Never infer IDs from NIN strings or grouped broker labels.
5. **FX limitations:** current reports may use latest FX for historical trades; expose the rate basis and conversion coverage. Missing USD is unknown, not zero. Keep local totals by currency. Accurate trade-date valuation needs a historical FX source.

### Medium priority — simplify navigation and reduce effort

**Verified layout defect:** Team Tasks overflows at 1280px in this pass. Reflow its queue/editor and toolbar before changing task behavior; preserve follow-ups and confirmation exemptions.

6. About 20 flat sidebar entries mix reports, configuration, high-impact actions and daily operations. Group links by task; retain existing permissions and URLs.
7. Broker/Client Today and History are separate sidebar entries. Present one visible workspace with persistent Today/History tabs while preserving both deep links.
8. DMA Trade Analysis has two tabs but repeats the consolidated turnover table; its period/broker/market/security lenses are less comprehensive than the supporting data. Separate overview, dimensions, contributors and data quality without duplicating totals or inventing order counts.
9. Monitoring currently repeats card search inside and outside its filter disclosure. API rejection details/count are distinct from database-card alerts. Unify the toolbar, retain source distinction, reported-versus-verified count labels and existing notification behavior.
10. Market options differ by source; some screens use constant market lists. Populate from entitled source references and valid matching values where feasible. Do not hide selected filters simply because a result set is empty.
11. Export actions vary between page/all/loaded/matrix/client-flow. One clear Export control should describe scope and columns before download. A personal export preference does not need database-write confirmation.
12. Dense configuration tables expose many technical fields at once. Default to a small operational set; keep all IDs, FIX templates, matching behavior and limits in visible detail sections and optional columns.

### Lower priority — maintainability and consistency

13. Large page components and multiple global CSS layers increase regression risk. Introduce scoped page patterns gradually with visual/contract checks; avoid a framework rewrite.
14. Use consistent verbs: Apply filters, Clear filters, Refresh data, Edit columns, Export results, Add rule, Review changes. Icon+text for important actions; tooltips for icon-only secondary actions.
15. Separate healthy/no matches/no activity/stale/error/not configured/no permission. Show retry, last successful refresh and source status; do not label a failed query as zero activity.

No fresh dependency audit or penetration test was performed for this design review. Older security-review audit counts are historical evidence, not current assurances.

## Proposed screen categories

| Category | Screens | Purpose |
|---|---|---|
| Operations | Operations overview; DMA Orders + Order journey; Card Monitor + card detail; Team Tasks; Investigations | What needs attention, inspect, hand off, resolve |
| Analytics | DMA Trade Analysis; Broker & Client Analysis (Today/History); ATDL Trade Analysis; Execution Performance | Explain flow, clients, securities, markets and execution quality |
| Connectivity & routing | Inbound Routers; Routing Rules; Router B2B registrations; Service Monitor | Observe connectivity and inspect routing; privileged maintenance remains explicit |
| Reference data | B2B Broker Workspace; Local Brokers; Securities; Clients & Account Codes | Find an entity, inspect its identity and mappings, maintain allowed settings |
| Administration | Users & access; APIs & integrations; Manage Services; Alerts/schedules; Broker groups; Storage & health | Manage permissions and configuration with visible persistence and health |

Force Cancel remains an explicit, permission-controlled Orders action/workspace, not a primary navigation action that resembles a routine filter. Manage Services moves visually under Administration but keeps its existing route and role checks. These category changes are proposed, not applied.

## Screen-by-screen review and proposed changes

| Existing screen / route | What it does now | Filters and controls to preserve | Proposed experience |
|---|---|---|---|
| Home `/` | Market phases/readiness and attention items | Schedules, freshness, operational links | Operations overview: attention first, source health, market readiness; no arbitrary sum of DMA and ATDL turnover |
| DMA Orders `/orders` | Live/archive orders, full-match quantities, sorting, paging/export | Source/range, hub/broker, market, side/status, account, security, execution state, per-field modes, columns | One compact primary filter row, advanced drawer, clear applied chips; sticky ID/broker/security columns; retained frontend/client/IB IDs above names and right FIX inspector |
| Order journey `/orders/:id/journey` | Order timeline and investigation context | Source, fills, message metadata, evidence pinning | Event timeline with frontend/client/market legs, elapsed times, original timestamps and explicit missing events |
| Force Cancel `/force-cancel` | Eligible active unmatched orders, payload and responses | Hub→available broker→market, all selection, actions 3/4/both, copy/download/API POST | Three steps: select scope → review eligible orders/payload → confirm execution; exact count, target/actions and per-order response; fresh server eligibility unchanged |
| Card Monitor `/monitoring` | Scheduled database cards, alert inbox and API rejection card | Compact four equal cards/row, columns/order, thresholds, mute/acknowledge, schedules, source distinctions | Complete alert data at top; one search/filter toolbar; equal-size informative tiles; stale/error visible; selected-card inspector |
| Card detail `/monitoring/:id` | Full alert results and history | Full record text, acknowledgement and matching-order links | Sticky source/status header, complete rows, investigation links; no reintroduced related-orders table |
| Service Monitor `/service-monitoring` | Category/status/schedule-aware endpoint monitoring | Search/category/status, category grouping, first-zero incidents, history/ack | Group by category/market/environment, status and age; distinguish disconnected, reconnecting, unavailable, inactive; do not change schedule/escalation policy in a redesign |
| Manage Services `/service-management` | Approved metrics endpoint configuration and tests | URL/metric/category/schedule/refresh, dry-run, edit/delete | Table + right editor; test result and last-good value; never expose tokens; save review for configuration writes |
| DMA Trade Analysis `/analysis` | Broker/market turnover, concentration, client contributors and exports | Today/archive range, broker/group, market, side, Bloomberg; original currency rules | Analytics workspace: Overview, Brokers, Clients, Securities, Markets, Quality; click each figure to inspect contributing records; only supported lenses enabled |
| Broker & Client Today `/broker-client-analysis` | Client/security/broker aggregations and profiles | Broker label, NIN/name/search, market, security, side, currency, system, full-match sort/export | Shared workspace with persistent Today/History switch; Client ID/name/NIN distinct; profile drawer, source coverage; no unsupported IB/adviser mapping |
| Broker & Client History `/broker-client-analysis/historical` | Historical source with date-range analysis | Independent historical source, limits, selected dates | Same layout, clear archive basis and comparison period; retain existing URL and past-only range rules |
| ATDL `/atdl-analysis` | PostTrade execution aggregates and enrichment | Today default, range, broker, market, ISIN/Bloomberg, Access/Trading pair, side, currency, mapping issues | Turnover/Buy/Sell/Short sell quantities, account-pair and security lenses, separate FX/security/client coverage; no combined cross-system total before deduplication |
| Performance `/performance` | Latency dashboard/details/trend/raw messages | Source/date/time, hub/market services, message type/search, zoom | Keep **Average latency breakdown** visible; distributions/p95/p99 only from valid matched samples; sample counts, missing legs and comparable filters |
| FIX Parser `/fix-parser` | Local parsing, Tag115 filter, LastShares sum, chains/latency | Upload, tag/message/direction filters, full-filtered LastShares, paging/export | Upload → filter → inspect; horizontal chain + decoded detail; distinguish execution-message sum from deduplicated fill quantity |
| Inbound Router `/router` | Router selection and mapping inspection | Family/backend/server/broker/text, matching details, exports | Router switch stays fixed; summary + Rules/Registrations tabs; link broker workspace without jumping layout |
| Routing Rules `/router/rules` | Preview/add/edit/multi-delete rules | Searchable markets, broker-derived IDs, target/instruction rules, supported hubs, Saudi condition | Add rule at top; readable grouped filters; selection toolbar; explicit inherited/wildcard values; existing transaction/duplicate validation retained |
| Router B2B `/router/brokers` | Inbound router broker registrations | Router/broker search, identifier types, validated writes | Registrations table linked from router/broker; preserve full technical fields in drawer and export |
| B2B Workspace `/b2broker` | Broker identity/configuration/assignments/behavior/routing/limits | Broker search including supported parent names; selected-broker FIX assignments only | Searchable broker directory, stable identity header, summary/routing/behavior/FIX assignments/limits; clear effective versus overridden setting |
| Local Brokers `/local-brokers` | Per-market default and B2B assignments | Market/local/B2B/default filters, same-market default replacement, mappings CRUD | Market-first view: one default summary then alternate brokers; rule action opens mappings; keep protections for unassigned rules |
| Securities `/securities` | DMA master/identifiers/state/trading controls | Identifier/market/currency/state filters, server paging/sort/export | ID + Bloomberg headline, market/currency/state chips, identifier detail drawer and explicit limits; search remains after no matches |
| Clients & Account Codes `/codes` (alias `/clients`) | Forward/reverse/batch account-code lookup and reconciliation | Client ID/account code/market/type/matching mode, missing/duplicate evidence, CSV | Clear lookup mode selector, batch input and matched/ambiguous/missing summary; no fabricated client lifecycle state |
| Team Tasks `/tasks` | Ownership, priority/status, ETA and follow-ups | Search/owner/priority/status, notifications/reminders | Queue + optional board, overdue/blocked visibility; no extra confirmation for routine task actions |
| Investigation `/investigation` | Saved evidence, notes and source links | Search, case records, pinning | Evidence grouped by order/frontend/client/broker; stable links preserve scope; distinguish personal case notes from audit records |
| Access Control `/access-control` | Users, role matrix, APIs, groups, schedules/settings | Super-admin restrictions, screen/desk permissions, endpoint controls, automatic read-only groups | Administration landing with sections; show each store's actual durability and integration health; do not imply manual groups/role edits persist today |

Legacy `/intelligence` redirects to Tasks; `/clients` aliases Account Codes. Keep deep links and notification destinations working. Preserve not-found/retry states rather than treating every empty detail route as an error.

## Standard filter and table contract

- Visible primary row: source/period, search, market and one screen-specific entity. Advanced filters in a labelled drawer, with active-count badge.
- Applied filters shown as removable chips. Draft changes visibly marked **Not applied**. Enter/Apply commits server filters together; Reset resets only this screen. Do not silently mutate an execution scope.
- In dependent selectors: Hub → Broker → available Market; IB → Adviser → B2B code only where verified parent data exists. “All matching” and “All in hub” must be different labels, not interchangeable semantics.
- Searchable multi-selects show IDs above names; keep selected unavailable values visible and explain why they have no current matches. Empty results never remove filter controls.
- Date presets: Today, previous business day, 7 days, MTD, custom, subject to each backend's valid source/range. Previous business day and equal-session comparisons need a market holiday calendar.
- Result strip: matching count (if known), showing range, source, last successful refresh, rate basis, disclosure state and whether results are complete.
- Sort/filter before server pagination where supported. Clearly mark loaded-only configuration filtering. Never export page-only data under an “all results” label.
- Tables: sticky header and key columns, compact/comfortable density, selectable columns, center categorical cells; align numeric columns consistently, keep full precision in export and show units. Respect the user's centered-table preference while ensuring numeric readability.
- Row click opens a stable right inspector; nested buttons never toggle the row. Long text gets wrapping/expand/copy. Escape closes drawers and keyboard focus returns to the trigger.
- Export dialog: filtered results / current page / selected rows (when supported), selected columns, format, date/rate/source metadata and coverage caveats. No DB-write confirmation for exports/saved views.
- Writes: preview old/new values and affected records; confirm database insert/update/delete and configuration saves only. Existing acknowledgements, Team Tasks and personal-view exemptions stay.

## Analytics design: strong analysis with defined meaning

| Lens | Measures / questions | Readiness and limits |
|---|---|---|
| Executive flow | Gross USD, Buy/Sell/Short sell amount and quantity, net flow, active entities, coverage | Many already exist per source. Gross = Buy + Sell + Short sell when present; net excludes/handles shorts explicitly. Never sum different local currencies |
| Broker / adviser | IB → adviser → B2B contributions, market/security mix, Top1/Top3/Top5 concentration, share changes | DMA raw codes/ET parents support this. Broker/Client grouped view does not; leave unsupported filters disabled. Parent category is not order Buy/Sell side |
| End client | Client ID/name/NIN, securities traded, buy/sell/net, broker channels and repeated activity | Verified client identity only. Historical activity can be measured; holdings, profitability and complete client relationship cannot be inferred |
| Securities | Executed value/quantity, buy/sell balance, participating clients/brokers, security/market concentration | Within selected dataset; quantity can be summed for activity but is not comparable economic exposure across instruments |
| Market / currency | Market×broker heatmap, participation, currency breakdown, rate coverage | Current sources support much. Each source's enabled markets/entitlements apply; local totals separated by currency |
| Time / comparison | Daily/hourly flow, equal-period change, top gainers/decliners in activity, new/reactivated clients | Requires dated base rows/endpoints where currently aggregates discard the date; equal-session comparisons need calendar rules; mark sample comparisons as illustrative |
| Execution quality | Ordered/executed/remaining, partial/full fill rates, reject rate by broker/security/reason, time-to-first-fill | Requires Orders/executions with agreed eligibility/time window and denominators. Volume-filled ratio ≠ completed-order ratio; rejection-message count ≠ rejected-order count |
| Latency | Average breakdown, median/p95/p99, tail incidents, frontend/client/market legs | Existing Performance and FIX matching flows; valid matched sample counts, gaps/clock skew and message types required. Average of averages is invalid without weights |
| ATDL enrichment | FX/security/client coverage, unmapped ISINs, ambiguous account pairs, stale references | Existing enrichment layer; show covered USD, missing amount and per-currency exceptions, never zero-fill missing rates |
| Operational risk | Concentration, unusual activity flags, recurring rejections, connection downtime | Concentration is descriptive, not regulated risk capital. Baselines need stored history and explicit thresholds; alerts need calibration, not arbitrary sample percentages |
| Cross-system reconciliation | DMA versus ATDL amounts/fills, unmatched/late/duplicate activity | **Needs a validated cross-system key, timestamps, corrections/cancellations and currency basis. Do not add the two totals together** |
| Cost / investment performance | Commission, fees, margin, P&L, slippage vs benchmark, holdings | **Needs new authoritative data**: fee schedules, costs, positions/cash/corporate actions, market benchmarks/quotes. Not available from the supplied trade aggregates |

Recommended analytic tabs: **Overview · Brokers · Clients · Securities · Markets · Time trends · Execution quality · Data quality**. Each source enables only supported tabs. Every chart offers a corresponding table and filtered contributor links. Comparison metrics show comparator window, timezone, coverage and denominator. A short “Why this matters” sentence accompanies exceptions instead of unsupported recommendations to trade.

## Prototype scope

`et-portal-mockup.html` is a self-contained desktop proposal with local embedded Open Sans, synthetic sample data and no API calls. It includes grouped navigation, an operations overview, source-separated analytics, an order/FIX inspector, equal-size monitoring cards, a routing workspace, broker reference layout, and administration/storage status. Filters, lens tabs, source switching, empty states, a profile inspector, export-column dialog and sample CSV download are interactive. Unbuilt screens show their specific review proposal, not a misleading live report.

Numbers, identities, incidents, health indicators and comparisons in the mockup are illustrative. No sample client names, values or health states are production facts. Prototype states do not grant access or persist settings. Do not deploy it as the application.

## Suggested implementation order (after design review)

1. Correctness and durability: verify main listener/BS access, source/date definitions, permission persistence, scope/FX completeness, visible errors.
2. Shared shell and controls: grouped navigation, standard filter/table/export/drawer behavior, scoped CSS; preserve URLs and roles.
3. Analytics: improve existing DMA/Broker-Client/ATDL lenses and drill-downs; implement dated datasets and comparison semantics before promising trends.
4. Monitoring and maintenance: exception-first overview, compact cards, configuration drawers and explicit write reviews.
5. Extended insights: historical FX, trading calendars, baselines and cross-system reconciliation only after data contracts exist.

For each stage: full-match totals versus independent SQL, cross-page sorting/export, empty/error/permissions, source/date boundaries, role/desk/NIN restrictions, DB-write transactions, native/compatibility parity, keyboard usability, 1280/1600/1920 desktop layout and notification deep links. Live writes are not part of this review.
