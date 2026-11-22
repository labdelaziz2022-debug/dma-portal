# Frontend v2 parity contract

This document is the acceptance contract for replacing the EFG ET Portal frontend. The replacement may change presentation, component structure, routing internals, and frontend libraries. It must preserve the backend contracts, security boundaries, operational workflows, and user-visible capabilities listed here.

The current frontend remains the behavioral reference until every applicable criterion passes. Old frontend code may be removed only after the replacement route has passed automated validation, browser validation, and user acceptance for its production role and entitlement combinations.

## Non-negotiable behavior

- Preserve all existing API paths, request shapes, response validation, cancellation behavior, and deployment settings unless a separately reviewed backend migration explicitly changes them.
- Preserve authentication modes, session restoration, sign-out, LDAP and Windows flows, local super-admin access, role checks, screen permissions, desk entitlements, NIN masking/reveal rules, Saudi/IB12 restrictions, and audit behavior.
- Treat client-side navigation and visibility as presentation only. The server remains the authority for authentication, permissions, data scope, mutations, and protected values.
- Preserve all Force Cancel safeguards, including protected broker `40333`, exact reviewed order IDs, fresh server-side revalidation, endpoint revision checks, duplicate-submission protection, action/destination review, and explicit handling of uncertain outcomes.
- Preserve all read-only/write-disabled modes and change-review dialogs. Do not expose a mutation action when the backend reports that the action is unavailable.
- Preserve Cairo display conventions and source timezone semantics. Do not silently reinterpret UTC, Cairo reporting dates, business dates, or archive ranges.
- Preserve loading, refreshing, stale, partial, empty, error, restricted, and unavailable states as distinct states.
- Preserve complete-data calculations. A chart, KPI, sort, filter, export, or insight that is defined over all matching rows must not be recalculated from a visible page.
- Preserve CSV/Excel safety, selected/loaded/all export scopes, export limits, and raw-value restrictions.
- Preserve keyboard access, visible focus, skip navigation, semantic labels, table captions, dialog names, live status announcements, reduced-motion behavior, and sufficient contrast.

## Shared application acceptance

### Shell and navigation

- Navigation shows only routes available to the signed-in role and retains the existing task groups: Operations, Analytics, Connectivity & routing, Reference data, and Administration.
- The sidebar works as a full mobile drawer and a separately persisted collapsed desktop rail.
- Page titles and breadcrumbs reflect the active route, including `/router/rules`, `/router/brokers`, and order/monitor detail routes.
- `/intelligence` continues to redirect to `/tasks`; `/clients` continues to expose the account-code workspace; unknown routes produce a permission-safe not-found screen.
- Ctrl/Cmd+K opens global search, Escape closes it, and `/` focuses a screen search when focus is not already in an input.
- Global search respects route permissions and searches the existing categories: screens, current orders, B2B brokers, securities, local brokers, and monitoring cards. Recent searches and quick commands remain available.

### Alerts and work state

- The alert bell retains monitoring events, API rejected orders, task reminders, account-code alerts, and performance alerts.
- Rejected Orders API refreshes every three seconds under its established visibility/background policy, alarms visually and audibly according to preferences, sorts newest first, shows relative age, and supports acknowledgement.
- Monitoring events retain grouping, acknowledgement mode, per-event acknowledgement, mute controls, desktop notification routing, quiet hours, sound preferences, and edge/bell signals.
- Saved views, pinned investigation evidence, filter preferences, table preferences, onboarding completion, and user refresh schedules remain scoped to the correct user.
- Background polling is deduplicated. A route transition must not multiply timers or requests, and stale responses must not overwrite newer state.

### Search, filters, and dates

- Primary filters remain immediately editable above results; secondary filters remain available through a clear disclosure.
- Applied filters are distinguishable from unsaved drafts, active filters can be removed individually, and Clear all remains visible.
- Filter controls remain present after zero results, errors, refreshes, and page changes.
- Filter changes reset to the first page. Refresh preserves the current applied filter and sort state.
- Shareable routes encode the filters required to reproduce the result. Sensitive values are never added to URLs.
- Today, exact archive date, and archive date-range modes retain their current business rules and limits.

### Tables and exports

- Tables support readable sticky headers, keyboard access, full values, long-text wrapping where appropriate, and easy copying of technical identifiers.
- Existing tables retain the applicable features: full-result server sorting, column filters, row selection, virtualization, column visibility/order/width, row density, first-column pinning, and saved table views.
- Sorting labels identify the active column and direction and must state whether the sort covers all matching results or loaded rows.
- Loading does not erase usable previous data during background refresh and does not cause scroll jumps.
- Export options accurately distinguish selected rows, loaded rows, all matching data, and visible/selected columns.

## Route parity and acceptance criteria

### Home — `/`

- Shows real current summary values with honest unavailable values; it does not invent totals.
- Supports up to six role-allowed workspace shortcuts, add/remove/reset, and persists the choice.
- Shows monitoring items needing attention with freshness/error state and links to the relevant monitoring workflow.

### DMA Orders — `/orders`

- Supports Live DMA and Historical sources with the current source windows and exact/range archive rules.
- Preserves URL/session filter restoration, broker groups, hub, B2B broker, market, side, account, client, international broker, security/Bloomberg, status, FIX status, rejection, execution-state, numeric, order ID, and order-date filters with their current operators.
- B2B broker filtering does not crash and remains parameterized through the API. Zero-result recovery leaves every filter editable.
- Server filtering and sorting operate on the complete matching set before numbered pagination.
- Shows complete matching summary values for order count, ordered quantity, executed quantity, execution count, completed orders, and fill rate.
- Preserves selectable current-day rows, the 100-order selection limit, page selection/clear, and the Force Cancel selected-orders shortcut.
- Supports configurable page/all export columns and preserves masking and CSV safety.
- Selecting a row opens a full-screen order workspace containing all order/security/frontend/client/broker values, rejection reason, execution history, and the complete FIX journey.
- Current-day FIX journey retains inbound/outbound/execution/error filters, decoded fields, raw FIX, differences, message health, state progression, copy/export, pin-to-investigation, and restricted-value behavior.
- Historical orders retain metadata and clearly state that current-day FIX messages are unavailable.

### Order journey — `/orders/:orderId/journey`

- Loads the exact entitled order for the selected source and shows a safe not-found/out-of-scope state.
- Preserves lifecycle timeline, evidence context, execution history, refresh, fill export, back-to-filtered-orders link, and pin-to-investigation.
- Does not expose account or raw FIX values outside the user's entitlement.

### Force Cancel — `/force-cancel`

- Preserves Batch, Single, and Selected modes.
- Batch supports Active orders and All cancellable orders. Single and Selected evaluate the exact requested IDs regardless of Active status.
- Batch filters cascade through hub, B2B broker, market, Bloomberg/security, and destination. Reference counts match the selected scope.
- Fully executed orders and protected broker `40333` remain excluded. Saudi restrictions remain server enforced.
- The preview contains the complete eligible set or fails safely; it never silently creates a partial payload over the configured limit.
- Payload copy/download never sends a request. POST requires an explicit review against the saved endpoint revision.
- Submission revalidates the exact preview scope and order IDs immediately before dispatch, does not automatically retry, and prevents replay/concurrent duplicate submissions.
- Response UI preserves succeeded, failed, and needs-review outcomes with searchable, pageable per-order/action details and the complete raw response.

### Clients & Account Codes — `/codes`, `/clients`

- Retains Code search, Client search, and Coverage views.
- Code search accepts pasted values and spreadsheet upload with explicit source-column mapping; client search resolves one Client ID to all codes.
- Preserves market, code type, status, match mode, result search, pagination, missing/duplicate distinctions, and complete result counts.
- Preserves result, missing-only, copy-missing, and enriched-workbook exports.
- Coverage retains frontend/client/market filters and duplicate-slot review without conflating permitted different CPA values.

### Team Tasks — `/tasks`

- Retains All/Mine/To do/In progress/Blocked/Done views, search, assignee and priority filters, risk/priority/ETA ordering, and task counts.
- Supports create, edit, delete, inline status updates, assignee, priority, due date, description, and custom assignee behavior.
- Preserves hourly, daily, after-hours, and exact-date follow-ups with user/team audiences and reminder acknowledgement.

### Investigation — `/investigation`

- Loads user-persisted order, alert, broker, security, and other pinned evidence.
- Preserves search/type filtering, exact source links, remove with undo, clear case, and empty-filter recovery.
- Allows exactly two items to be compared side by side and shows shared metadata fields honestly.
- Preserves operator notes, checklist, and copyable client-ready brief without inventing missing details.

### DMA Trade Analysis — `/analysis`

- Preserves reporting source/date/market/side/broker-group filters and separate local/USD treatments.
- KPIs, broker/market turnover, concentration, rankings, client flow, and contributing-flow drill-down use the complete filtered dataset.
- Drill-down links to Orders retain broker, security, side, market, and date scope without adding unrelated account/rejection restrictions.
- Preserves turnover-matrix and client-flow exports and honest states for missing/stale FX or unavailable dated/latency measures.

### Broker & Client Analysis — `/broker-client-analysis`, `/broker-client-analysis/historical`

- Today uses the Cairo reporting date. Historical uses a past exact/range period up to the current limit.
- Preserves B2B/broker group, client, market, security, side, sorting/grouping, selection, pagination, and drill-down behavior.
- Preserves automatic IB and IB+adviser group semantics and manual groups.
- Client identity masking, reveal authorization, opaque drill-down, separate currencies, selected/all exports, and full-dataset totals remain unchanged.

### ATDL Trade Analysis — `/atdl-analysis`

- Preserves date, market, broker/group, client, ISIN/Bloomberg, direction, mapping-health, and conversion-health filters.
- Preserves summary totals, direction distribution, covered USD trend, broker contribution, top securities, local-currency totals, and reference-health states.
- Maintains separate grouping/detail tabs, complete totals, stable selection, pagination, selected/all export, and reference ambiguity/missing/stale-rate distinctions.

### DMA Performance — `/performance`

- Preserves Overview, Round trip, Daily trend, and Raw messages tabs and their saved active tab.
- Preserves Today/Historical source rules, business date, market/hub/broker/security/search filters, applied-filter state, refresh schedules, and complete exports.
- Throughput, matched RTT, market/hub matrices, slowest valid orders, and average-latency breakdown use valid complete samples and retain current outlier/invalid-sample rules.
- Selecting a latency sample links to its raw messages. Raw-message pagination/infinite loading and timestamps remain intact.
- The UI does not infer leg timestamps, ratios, or latency values not supplied by the reporting source.

### Card Monitor — `/monitoring`

- Preserves alert/pending/critical/watched summaries, manual refresh, desktop-notification request, and freshness/error state.
- Preserves custom API cards and the Rejected Orders API card as first-class cards.
- Rejected Orders results appear directly in a newest-first table and expose broker, Bloomberg/security, side, reason, time, age, account/client where authorized, quantity, price, and complete detail/FIX access.
- Clicking a rejection broker opens Orders with exact broker, security, and side filters and without unrelated restrictions.
- Preserves search, severity, state, broker/security/side/reason filters, active chips, compact/expanded modes, card reordering/reset, and persisted preferences.
- Preserves thresholds, active schedules, alert state, mute and acknowledgement controls.

### Monitoring detail — `/monitoring/:cardId`

- Shows the complete available card result, its columns, truncation state, source time, schedule, threshold, and enabled/paused state.
- Preserves column editing, result filters, event selection/history, pending acknowledgements, shared/individual acknowledgement names, refresh, mute, and authorized admin links.

### Service Monitoring — `/service-monitoring`

- Preserves search, category, status, grouped/flat display, five status counts, service freshness, active-hours semantics, and manual refresh.
- Tiles retain status, endpoint/method/category, error, recent status timeline, test/recheck, acknowledgement, and filtered history.
- Outside active hours remains distinct from a confirmed outage.

### Manage Services — `/service-management`

- Preserves configured-service table, search/category filters, add/edit/delete, connection test, and the 100-service limit.
- Editor retains category, name, endpoint, method, expected status, timeout, active hours, enabled state, headers and labels with validation and secret-safe display.

### FIX Parser — `/fix-parser`

- Parsing remains local to the browser; uploaded FIX/log content is not sent to the server.
- Retains file/drop/paste input, multiple files, Messages, Latency, and Order journey views.
- Preserves message/session/type/direction/text/Tag 115 filters, multi-value behavior, heartbeat hiding, filtered LastShares total across all pages, pagination, and filtered CSV export.
- Inspector retains summary, raw message, decoded tags, copy actions, and complete long values.
- Latency retains Original viewer, Acceptance, and FIX resend analyses with their existing correlation and inclusion rules.
- Order journey retains cross-file correlation and clear unmatched/ambiguous states.

### Inbound Router — `/router`

- Preserves mapping reference filters, counts, search, route status, expandable mapping evidence, export, and links to Rules and B2B Brokers.

### Routing configuration — `/router/rules`, `/router/brokers`

- Preserves broker/router/source lookup, market/instruction/target filters, previews, selection, and complete records.
- Write-disabled users see draft/read-only behavior; authorized writes retain review, expected-source/revision checks, atomicity, duplicate/conflict handling, and safe errors.
- Create, edit, and delete operations never expose credentials or execute from an unreviewed stale preview.

### B2Broker Workspace — `/b2broker`

- Preserves directory query/status/hub filters, result selection, deep link by broker ID, profile summary, export and empty/error states.
- Retains Overview, FIX templates, Configuration, Behavior, Routing, and Limits tabs.
- FIX templates retain message/category/target searches, complete tags/raw templates, and readable long messages.
- Authorized maintenance retains section-specific create/update/delete, revision/source checks, protected behavior, and shared-FIX safeguards.

### Local Brokers — `/local-brokers`

- Preserves code/B2B/market/status filters, mapping summaries, market distribution, complete table and expandable details.
- Authorized add/update/delete retains protected market-wide/default rules, exact stale-value checks, uniqueness, rollback, and review behavior.

### DMA Securities — `/securities`

- Preserves query/market/code-type/status filters, summary counts, server pagination, sorting, all identifiers, and expandable security detail.
- Matching-order links retain the correct security and source scope. Missing identifiers remain explicit rather than fabricated.

### Access Control — `/access-control`

- Section availability follows super-admin/admin permissions.
- Super admin retains Users & sign-in and Database connection testing without displaying secrets.
- APIs & integrations retains portal API, rejected-order, Order FIX, monitoring API-card, and Force Cancel endpoint management with safe credential references and revisions.
- Screen permissions retains role matrix search, draft/save/discard and the distinction between navigation permissions and server data entitlements.
- Cards & alerts retains monitoring import/configuration, thresholds, schedules, severity, sound/mute and rule behavior.
- Broker groups retains automatic read-only groups and manual group creation/deletion with IB versus IB+FM semantics.
- Refresh schedules retain per-user screen schedules, UTC active windows, interval/one-time behavior and automatic save.

## Migration phases and gates

### Phase 0 — Baseline and contract

- Record production-like test conditions, route screenshots, request counts, initial load, primary filter latency, pagination, background refresh, and representative large-data behavior.
- Freeze the API/type/security contract and map automated tests to this document.
- Gate: the current frontend can be run locally and the baseline report is reproducible.

### Phase 1 — Foundations and shell

- Build tokens, typography, icons, buttons, fields, dialog/drawer, feedback states, page shell, filter bar, table/grid, export menu, and chart primitives.
- Implement auth restoration, permission-gated routes, navigation, global search, alerts, saved views, investigation shortcut, density and accessibility foundations.
- Gate: every role can sign in, sees the correct navigation, can sign out, and passes shell keyboard/mobile/browser tests.

### Phase 2 — Orders incident workflow

- Migrate DMA Orders, full-screen order details, FIX journey, order journey, Force Cancel, Rejected Orders, Monitoring, and monitoring detail.
- Gate: the complete rejection-to-orders-to-FIX-to-force-cancel incident flow passes with representative data and all safety regression tests.

### Phase 3 — Analytics and reporting

- Migrate DMA Analysis, Broker & Client Today/Historical, ATDL, and Performance using shared chart/filter/export primitives.
- Gate: full-dataset totals, currency handling, drill-down filters, selected/all exports, missing-data states, and large-data responsiveness match the contract.

### Phase 4 — Connectivity and reference data

- Migrate FIX Parser, Inbound Router, routing configuration, B2Broker, Local Brokers, Securities, Account Codes, Service Monitoring, and Service Management.
- Gate: local-only parsing, read-only/write-enabled boundaries, mutation reviews, reference identities, status polling and exports pass.

### Phase 5 — Collaboration and administration

- Migrate Home, Tasks, Investigation, Access Control, onboarding and remaining cross-screen workflows.
- Gate: persistence is correctly user-scoped and all admin/super-admin boundaries pass.

### Phase 6 — Parallel acceptance and cutover

- Run old and new frontends against the same representative APIs and compare route results, permissions, filters, totals, exports and workflows.
- Run production builds, type checks, lint, unit/integration tests, Playwright at laptop/desktop/narrow widths, accessibility checks, security checks and deployment preflight.
- Document before/after performance, remaining environment-dependent checks, rollback and deployment instructions.
- Gate: every route above is signed off, no critical/high regression remains, and rollback has been tested.

### Phase 7 — Old frontend removal

- Remove old components/styles only after Phase 6 approval.
- Retain API types, test fixtures and parity tests that protect the established contracts.
- Gate: a clean install builds and tests the replacement without old frontend imports, duplicate routes, dead CSS or runtime fallback to the old application.

## Definition of done per migrated route

A route is complete only when all applicable items are true:

- Functional acceptance criteria in this document pass.
- Role, entitlement, masked/revealed, read-only/write-enabled, loading, empty, partial, error and stale states have been exercised.
- Filters, sorting, pagination, refresh, saved state, drill-down links and exports have been verified against representative full datasets.
- Keyboard order, visible focus, labels, dialog focus/close behavior, table semantics, contrast, zoom, reduced motion and narrow viewport behavior pass.
- No duplicate request, stale-response overwrite, polling overlap, avoidable rerender, table flicker or scroll jump remains in measured workflows.
- The route has a production build check, targeted regression tests and a browser test at laptop and desktop widths.
- Any unavailable environment dependency is recorded with an exact deployment smoke-test procedure.
