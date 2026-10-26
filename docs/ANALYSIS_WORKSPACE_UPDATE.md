# Analysis workspace update

## Automatic identifier visibility

Broker & Client Analysis and ATDL Trade Analysis no longer have reveal switches. The server automatically returns full NIN/account identifiers for sessions with the existing `canRevealNin` permission. Sessions without that permission remain masked, including profiles and exports; requests cannot grant this permission. Account/NIN exact search still requires the permission. Existing request flags remain compatible but do not override server authorization.

Disclosure uses the existing PII-free audit event, once per report response rather than once per distinct identifier. Permission is still checked per value. This avoids generating tens of thousands of identical audit entries for normal large reports. No raw NIN/account values are added to logs.

## Broker & Client Analysis

- Clear reporting-period, full-match group count, calculation basis and permission-based visibility summary.
- Buy USD, Sell USD and net buying, with an explicit reminder that net buying is not profit or position.
- Local amounts remain separated by currency.
- Clickable broker concentration, market activity and daily traded-value breakdowns, computed over all matching data before pagination. Broker/market/date drill-downs preserve other applied filters and reset table paging/selection.
- Short workflow guidance and view-specific descriptions explain the client/security/broker/detail tables. NIN links retain the full client execution profile, matching-record navigation and existing selectable exports.

## ATDL Trade Analysis

- Reporting context, applied-filter summaries and clear steps from overview to investigation/export.
- Quick filters for missing/ambiguous Bloomberg mappings and missing/stale FX.
- Clickable broker and daily breakdowns include order/execution/quantity context, using full-match server summaries.
- View-specific descriptions distinguish execution-detail groups from broker/security/market/account/day totals.
- Existing six views, full-match calculations, latest-rate coverage rules, Saudi/unresolved-market restrictions, source configuration, JSON reference cache and selectable exports remain.

## Verification scope

Client/server builds and lint, regression tests for auto-authorized disclosure/denied disclosure and exports, full-match breakdowns, report-level PII-free auditing, and fixture browser checks for profiles, drill-downs, filters, exports and responsive layouts. No live database execution or deployment is implied by these tests. The production deployment target/access remains unconfigured in this workspace.

## Reporting periods and profile navigation

Broker & Client Analysis now defaults to **Today**, using the Cairo business date and an enforced single-day server range. **Historical** enables a past-date range (default previous seven days, maximum 366 days); it queries the same configured reporting view. Existing API clients without the new source option retain their explicit date behavior. Exports and client profiles use the selected period. A client profile loads separately in a modeless slide-in panel, leaving the table, its width and page scroll position intact. Escape/Close restores focus without scrolling.
