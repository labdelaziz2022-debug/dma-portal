# EFG ET Portal frontend v2 architecture

## Status and objective

Rollout update, 13 November 2026: the V2 shell and shared workspace design system now cover every production page and subpage by default. Orders, Force Cancel and Monitoring retain their specialized V2 presentation adapters; all remaining modules consume the shared V2 workspace foundation. Existing behavior modules remain in place for compatibility. See `frontend-v2-default-rollout.md` for activation and rollback.

This document defines the architecture for replacing the current portal frontend while preserving its backend contracts, authentication, authorization, audit behavior, trading safeguards, deployment configuration, and operational workflows. The v2 frontend will be built alongside the current client and will replace it only after route-level feature parity and production-readiness checks pass.

The replacement is a presentation and frontend-architecture program. It is not a backend rewrite. Existing APIs remain the source of truth for permissions, desk scope, PII access, query scope, mutations, Force Cancel eligibility, and audit records.

## Architecture decision

Frontend v2 will retain React 19, TypeScript, Vite, and the TanStack data libraries as its core platform. The controlled preview currently includes the shared V2 shell, DMA Orders, Force Cancel, Card Monitor, and monitoring detail. These routes remain presentation adapters over the proven behavior owners until their complete parity and deployment gates pass.

The current repository already uses current stable versions of these tools. Replacing them would add migration risk without addressing the portal's main problems: very large screen modules, overlapping global styles, scattered persistence, globally mounted polling, inconsistent screen composition, limited component testing, and custom visualization code that is difficult to extend.

The selected platform is:

- **React 19 and TypeScript 5.9+** for UI composition and strict application contracts.
- **Vite 8+** for fast local development, route-level chunks, and a static deployment artifact compatible with the current hosting model.
- **React Router 7** initially, preserving existing URLs and query parameters. TanStack Router may be reconsidered only if a route prototype proves that typed search schemas materially reduce complexity without breaking deep links.
- **TanStack Query** for all server state, cancellation, deduplication, cache ownership, retry policy, and refresh state.
- **TanStack Table and TanStack Virtual** for operational datasets. They are already current, free and open source, and preserve the existing server-side filtering, sorting, pagination, saved-view and export contracts. A grid replacement is considered only after a measured dataset proves the shared table cannot meet a documented requirement.
- **Scoped CSS with CSS-variable design tokens** under `data-ui="v2"` during migration. V2 classes are locally owned and must not add another portal-wide override layer.
- **Locally owned semantic React components** for dialogs, popovers, menus, tabs, tooltips, command search, and forms. A new primitive library is added only when a concrete accessibility or interaction gap remains after reuse.
- **Inter** for interface text and **JetBrains Mono** for order IDs, FIX fields, timestamps, and other technical values.
- **Apache ECharts** is the preferred free, route-lazy option when analysis migration starts and a prototype proves it against the existing reporting contracts.
- **Existing typed request modules and domain validators** remain the API boundary. Runtime schemas may be introduced feature by feature when they replace, rather than duplicate, current validation.
- **Versioned, per-user browser persistence helpers** own UI preferences. Server data remains in TanStack Query and sensitive response data is never persisted.
- **ExcelJS and the existing safe CSV utilities**, loaded only when needed, remain the export path while bundle splitting is improved.
- **The existing Node regression suites and Playwright** remain release gates. Component, accessibility and visual tooling may be added incrementally when it covers a migrated shared component.

All additions must be free and open source. Dependency licenses must be recorded during implementation.

## Application boundaries

The replacement lives under `frontend/client/src/v2` inside the existing Vite application. This keeps the same-origin `/api` path, ASP.NET static-file deployment, Windows/LDAP session behavior, build workflow and production artifact. A separate package would duplicate providers and create a second deployment origin before it produced user value. V2 routes run beside legacy routes until each parity gate passes and never contain direct database access.

```text
frontend/client/
  src/
    v2/
      components/         # shell and V2-only shared presentation
      features/           # route-by-route migration adapters and replacements
        orders/
        force-cancel/
        monitoring/
      tokens.css          # scoped foundations
      v2.css              # scoped shell primitives
    api/                  # one shared request/auth/query contract
    context/              # one shared provider tree during migration
    components/           # proven behavior reused until replaced
    pages/                # legacy behavior owners removed after parity
  e2e/                    # legacy and V2 browser workflows
```

V2 feature modules compose existing API hooks and behavior owners during the strangler phase. They must not copy API clients, authentication providers, export engines, polling providers or portal-wide state. As a route becomes independent, its feature owns presentation while continuing to import the shared `frontend/client/src/api`, domain utilities and security boundaries.

## Design-system rules

The visual system uses EFG green as the brand color and reserves red, amber, and blue for operational meaning. Component colors, spacing, type sizes, radii, shadows, control heights, focus rings, and density values are tokens. Screens may not introduce untracked brand colors or redefine shared control styles.

The default body size is 14 to 15 pixels with comfortable line height. Technical identifiers use the mono font without reducing their size. Text that operators need during an incident must remain available without hover.

The design system provides one supported implementation for:

- Page and workspace headers.
- Buttons, icon buttons, links, and destructive actions.
- Text, number, date, multi-select, and searchable-select fields.
- Primary filters, More filters, active-filter chips, and Clear all.
- Tables, grids, column controls, saved views, selection, and exports.
- Badges, status indicators, data freshness, loading, empty, partial, and error states.
- Dialogs, full-screen workspaces, drawers, confirmation reviews, and toasts.
- Tabs, cards, charts, alarms, command search, and keyboard shortcuts.

Each shared component needs a repeatable review fixture or browser test covering loading, empty, error, disabled, focus, hover, selected, and high-density states. A component explorer can be added when the shared V2 library is large enough to justify its maintenance cost.

## API and query ownership

Each backend resource has one query-key factory and one fetch function. Components never create ad hoc query keys. Query functions accept an `AbortSignal`, validate responses with Zod, and preserve the backend's error details without exposing credentials or SQL internals.

Server-side filtering and sorting remain authoritative for complete result sets. Client sorting is allowed only when the UI explicitly labels the scope as loaded rows.

Mutation modules retain the existing review and confirmation boundary. Force Cancel, router configuration, B2B broker maintenance, local broker changes, monitoring configuration, and administrative actions must revalidate the reviewed payload immediately before dispatch.

## Polling plan

Polling is managed by one registry rather than independently mounted providers. A registry entry is keyed by resource, user scope, and parameters. Multiple consumers share the same TanStack Query observer and never create duplicate intervals.

Polling policy:

- Rejected Orders retains its required three-second refresh and one shared result for the card, alarm button, desktop notification, and detail view.
- Monitoring snapshots and events share a coordinated four-second schedule.
- Service health, task reminders, reference data, schedules, and administration queries use their existing operational frequencies unless measurement supports a change.
- Route-only polling starts when the route is visible and stops when its last consumer unmounts.
- Background-critical alarms may continue while the authenticated session is active. Noncritical polling pauses when the document is hidden.
- A slow request never overlaps the next interval for the same key.
- A stale response cannot replace a newer response.
- Manual refresh joins or invalidates the existing request rather than creating a parallel request.
- Poll failures use bounded backoff and remain visible as stale/error states. They do not clear the last valid result.

The polling registry exposes last success, last attempt, current in-flight state, next scheduled refresh, and stale status for screen diagnostics.

## Persistence plan

Persisted UI state belongs to a versioned, per-user preference store. Storage keys use this form:

```text
efg-et:v2:<user-id>:<feature>:<preference>
```

Every persisted object includes a schema version and migration function. Invalid or obsolete state falls back to a documented default without blocking the screen.

Persisted state includes:

- Applied filter drafts and saved searches.
- Column visibility, order, width, pinning, density, and saved grid views.
- Sidebar state and display density.
- Analysis visualization preferences.
- Notification preferences and local acknowledgement markers where the server does not own acknowledgement.

Authentication tokens continue to use the established authentication adapter and are never copied into the preference store. Query results, raw FIX, client identity data, API credentials, and other sensitive payloads are not persisted in browser storage.

URL search parameters are the shareable source for active screen filters. On first entry without URL filters, the preference store may supply the last valid view. URL filters always win over saved preferences.

## Performance plan and budgets

These budgets are migration targets measured against an agreed reference laptop and Chromium profile. Phase 1 records them in its validation report; a dedicated CI budget check must be added before route cutover. Environment and dataset conditions must be recorded with every baseline.

### Asset budgets

- Initial shell JavaScript: **200 KB gzip or less**.
- Initial global CSS: **45 KB gzip or less**.
- A normal route's first-party JavaScript: **120 KB gzip or less**.
- A future ECharts or other large route dependency chunk: **350 KB gzip or less**, loaded only by a route that uses it.
- Excel/export chunk: **300 KB gzip or less**, loaded only after an export action.
- No uncompressed image above **500 KB** without documented compression and responsive delivery.
- The cutover CI gate will fail when a budget grows by more than **10%** without an approved architecture note.

### Runtime budgets

- Portal shell usable within **2.0 seconds at p75** on the reference laptop with a cold browser cache and recorded corporate-network conditions.
- Previously visited lazy route usable within **750 milliseconds at p75**, excluding backend response time.
- Filter controls acknowledge input within **100 milliseconds**.
- Applying a filter produces loading/refresh feedback within **150 milliseconds**.
- No stale request may overwrite a newer filter result.
- Grid scrolling holds **55 frames per second or better at p75** with representative columns and server-paged data.
- No routine UI task exceeds **200 milliseconds** on the main thread.
- Background refresh does not reset scroll position, selection, column state, or open details.
- A 30-minute monitoring session remains below **250 MB browser memory** on the reference dataset and shows no unbounded listener, timer, query, or DOM growth.
- Only one in-flight request exists for a given query key.

### Data-volume fixtures

Performance tests cover:

- Orders and exports with 50,000 matching records and server paging.
- Rejections with burst updates and continuous three-second refresh.
- Monitoring with the maximum supported cards and result rows.
- FIX messages with long raw messages and large decoded tag sets.
- Analysis reports with dense time series and drilldowns.

Synthetic fixtures exercise rendering and interaction only. Production continues to use validated backend data.

## Validation gates

A route is eligible for cutover only when all gates pass:

- Feature-parity checklist completed against the current route.
- API request, response, query parameter, error, and permission contracts match.
- Keyboard-only workflow passes.
- axe reports no serious or critical violations; shared components target WCAG 2.2 AA.
- Loading, empty, partial, error, stale, and zero-result recovery states are verified.
- Desktop, laptop, and narrow viewport checks pass.
- Representative-volume performance budgets pass.
- Deep links, saved filters, refresh, pagination, sorting, selection, export, and navigation-return behavior pass.
- Role, desk, PII, raw-FIX, and Saudi-market restrictions pass.
- Mutation review, audit, replay, revision, and revalidation safeguards pass.
- Playwright covers the route's primary workflow and one failure/recovery workflow.

The final cutover additionally requires the full production build, lint, typecheck, unit/component suite, Playwright suite, dependency audit, security review, and deployment preflight.

## Migration sequence

1. Capture current-screen screenshots, API fixtures, interaction timings, and parity checklists.
2. Create the v2 tokens, component library, API client, auth adapter, router, and shell.
3. Migrate DMA Orders, full-screen order details, executions, and FIX journey.
4. Migrate Force Cancel, including batch Active/All scope and exact Single/Selected behavior.
5. Migrate Rejections and Monitoring, including the shared three-second rejection query and alarms.
6. Migrate Analysis, Broker and Client, ATDL, Performance, and reporting exports.
7. Migrate FIX Parser, routing, B2Broker, reference data, tasks, service screens, and administration.
8. Run legacy and V2 route trees behind the controlled `VITE_ENABLE_FRONTEND_V2` super-admin preview during user acceptance testing.
9. Switch production to v2 after all route and global gates pass.
10. Remove the old client, legacy CSS, compatibility persistence keys, and migration flag in a separate reviewed change.

## Risks and mitigations

### Authentication and permissions

OIDC, LDAP, Windows/local sessions, role guards, desk scope, PII access, and raw-FIX access can regress if treated as visual concerns. The v2 auth adapter must reuse the existing token/session behavior and backend authorization. Contract tests cover all supported identity modes and representative roles.

### Trading and mutation safeguards

Force Cancel and configuration mutations are high-impact workflows. UI replacement must preserve protected brokers, maximum counts, exact-ID rules, preview freshness, endpoint revision checks, replay prevention, review dialogs, server-side revalidation, audit events, and the backend posting switch.

### URL and preference compatibility

Support teams depend on saved and shared Orders, rejection, analysis, and monitoring links. Existing parameters remain valid throughout migration. A compatibility parser converts supported v1 URLs to the v2 typed schema. Preferences are migrated explicitly or safely reset; they are never silently reinterpreted.

### Time and reporting semantics

Today, Historical, Cairo time, UTC boundaries, exact dates, and date ranges have business meaning. Shared time helpers and regression fixtures remain the only supported conversion path.

### Export security and completeness

Exports must remain protected against formula injection and must clearly distinguish selected rows, loaded rows, and all matching records. Large exports remain backend-bounded or streamed according to existing contracts.

### Dual-route drift

Building V2 routes beside legacy routes creates a temporary parity risk. Both route trees use the same API modules, providers and behavior owners until a feature is replaced. Captured fixtures, route parity checklists, browser tests and a time-bounded migration schedule prevent indefinite duplication. New product features should be implemented in the behavior owner shared by both routes until V2 owns that feature completely.

### Dependency and bundle growth

Charting, editors, and export libraries can dominate route bundles. They are route-lazy, tree-shaken where supported, and governed by the budgets above. The base shell cannot import them.

## Non-goals

- Replacing backend APIs or SQL views as part of the frontend migration.
- Moving authorization decisions into the browser.
- Persisting sensitive response data in browser storage.
- Introducing server-side rendering for this authenticated internal operations portal.
- Removing the current frontend before v2 reaches validated feature parity.
