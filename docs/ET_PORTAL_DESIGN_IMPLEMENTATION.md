# ET Portal design implementation

Implemented from the reviewed proposal on 2 November 2026. The operator explicitly excluded the **Home dashboard**. `CommandCenterPage.tsx` is unchanged; Home is excluded from the new workspace class and breadcrumb. The existing logo, name, dashboard widgets and status badges were retained. Navigation organization changes apply throughout the shell.

## Delivered

- Task-based navigation: Operations, Analytics, Connectivity & routing, Reference data and Administration. Existing routes, Today/History deep links, role visibility and collapsed navigation remain available. Route definitions now live in a `.ts` module because they contain no JSX; import paths/URLs are unchanged.
- Scoped desktop styling for screens other than Home: consistent controls, readable labels/buttons, tables, source links, tabs, configuration sections and dialogs. Shared tabs support arrow keys/Home/End. Table scrolling remains within panels.
- Fixed Team Tasks overflow at 1280px by removing the toolbar's excessive minimum widths and reflowing the queue/editor. Ownership, follow-ups, task actions and confirmation exemptions are unchanged.
- Removed duplicate card-search input while retaining the visible search, rejection filters, schedules, acknowledgements, equal compact cards and source-specific API behavior.
- Broker/Client and ATDL show a common source switcher, unapplied-filter notice and removable applied-filter chips. Private NIN/profile/account filter values are not repeated in those chips. Each report keeps its existing source, date, filtering and export contract.
- DMA Trade Analysis retains Overview and Consolidated turnover, and adds broker, adviser, client-account, security, market, currency and data-quality lenses. Measures include Buy/Sell quantity, Buy/Sell/Net executed USD, gross USD, local amounts by currency and distinct contributing broker/security/market counts. Source aggregates are explicitly not labelled orders or fills.
- Each new lens filters and sorts all returned matching source groups **before** 50-group pagination. Selected-column CSV exports contain all matching groups, not only the current page. Contributor inspectors expose the actual source rows and scoped Orders links. Archive ranges over Orders' 31-day limit show a narrowing instruction rather than generate an unusable link or silently change dates.
- Adviser grouping uses verified IB + adviser IDs. Client accounts are separated by market + account code; they are not presented as unique clients or combined by name. Existing backend disclosure and reference-mapping rules remain authoritative. Missing/invalid USD hides comparable USD figures; local amounts are not combined across currencies.
- Data quality shows reference-field coverage by source aggregate, currency basis, source completeness and disclosure caveats. Reports remain separate datasets; DMA, ATDL and Broker/Client totals are not added together.
- Time/quality measures requiring unavailable dated data or order denominators are explained with links to the existing Orders, historical client analysis and Performance screens. No fabricated trends, holdings, P&L, rejection rates or fill ratios were added. Average latency breakdown remains in Performance.
- Fixed a session-startup race encountered during browser checks: cached identities no longer mount screen queries before session restoration clears the previous query cache. Protected screens show a restoring state until restoration completes. Existing server authentication, token validation, role/desk permissions and cache clearing remain intact.
- Administration now exposes the existing process-memory limitation for role-matrix edits/manual groups. This UI change does **not** migrate storage or make those edits durable.

## Preservation boundaries

No SQL queries, database schemas, population jobs, write flags, endpoints or configured SQL servers were changed. Routing instruction rules, Saudi exclusions, router families, local-broker defaults, FIX template assignment scope, force-cancel eligibility/payload/revalidation, database confirmations and acknowledgement/task/view exemptions retain their implementations. Native/compatibility authorization remains server enforced. Current reporting date boundaries and FX basis were not silently converted.

## Verification

- Client production build and compatibility TypeScript build pass.
- 68 Node regression suites pass, including new aggregate conservation, account/adviser disambiguation, separate local currencies, unknown-USD suppression, historical-link bounds, role-aware grouped navigation and loading-state tests.
- Native test runner passes.
- Client/server lint has zero errors and 12 existing warnings. The existing lazy ExcelJS bundle-size warning remains.
- Desktop smoke/layout pass: 25 route surfaces at 1600px and 1280px, 50 checks, no document overflow, JavaScript errors or screen error boundaries. Dynamic detail routes may show unavailable/not-found fixture states; this does not prove populated production detail behavior.
- Populated analytic browser fixture: 110 groups, cross-page sorting, complete matching export, empty-search recovery, contributor dialog/Escape, exact Orders scope, all lens tabs at both desktop widths, source filter submission, removable chips and Home styling exclusion.
- Existing Broker/Client + ATDL browser checks pass: Today/full-filtered quantities, protected client profiles, independent historical navigation/exports, unknown ATDL direction coverage, masked account drill-down and Sell filter.
- Production SQL, AD and external APIs were not accessed; no production deployment or database writes were performed.

## Remaining data/platform work

Historical FX, validated dated DMA aggregates, trading calendars, cost/position/P&L data and cross-system reconciliation keys are separate source-contract work. Role-matrix/manual-group durability and the optional native account/settings store still need a separately reviewed persistence change. The proposal's synthetic HTML/screenshots remain illustrative, not deployed data or proof those future capabilities exist.
