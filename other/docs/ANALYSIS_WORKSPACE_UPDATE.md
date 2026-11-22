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

Broker & Client Analysis now defaults to **Today**, using the Cairo business date and an enforced single-day server range. **Historical** enables a past-date range (default previous seven days, maximum 366 days); it opens `/broker-client-analysis/historical` and reads archived transactions from `Arch_dma` by default. An explicitly configured historical view remains supported. Existing API clients without the new source option retain their explicit date behavior. Exports and client profiles use the selected period. A client profile loads separately in a modeless slide-in panel, leaving the table, its width and page scroll position intact. Escape/Close restores focus without scrolling.

## Directional quantities and deeper insights

Broker & Client Analysis now returns buy, sell and net executed quantities in full-match
summaries, frontend/client/security/broker groups, individual execution-analysis records, client
profiles and selected-column exports. Net quantity is Buy minus Sell execution activity,
not a position, holding or profit. Concentration cards use complete gross USD, not the
visible page, and become unavailable with missing/negative USD. The most active client
panel aggregates each NIN across its brokers/securities. Opaque client keys keep identical
masked labels separate and support the existing smooth profile drawer without a scroll jump.

The historical screen has its own sidebar entry, bookmarkable URL and past-date controls.
History reads `DMA.Orders` and `DMA.ExecutedQuantities` in `SQL_DATABASE_TRADE_ARCHIVE`
(default `Arch_dma`), confirmed by the operator. Live `DMA` supplies broker, security,
Bloomberg code, currency and side lookups, matching the existing Trade Analysis pattern.
Dates are bound half-open predicates on `OrderDateTime`; results group by day, broker,
NIN, security, side, market and currency. Only positive executed turnover is included.
Bloomberg codes and FX rates are reduced before joins so duplicate lookup rows do not
multiply executions. Missing/duplicate/nonpositive FX yields unavailable USD, not zero.
FX uses the existing **latest** currency-rate view, not historical trade-date rates.
Broker label mappings follow the supplied report SQL. Search, desk restrictions,
quantities, full-match exports and the explicit 50,000-row cap remain in force.
`SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE` optionally overrides the archive database;
`SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW` optionally replaces the table query with a report
view exposing the existing columns. Today keeps its current view/database. No production
configuration or database writes were made. Live SQL connectivity still requires deployment verification.

ATDL adds broker/security/account-pair concentration, conversion and mapping coverage,
average converted value per executed order, execution rows per executed order and safe
account-pair drill-down. Monetary metrics label covered USD explicitly; average order
value uses only orders with usable FX, not all orders as a denominator. Account pairs
are source identifiers, not verified end-client identities.

ATDL now defaults to **Today** on the Cairo reporting calendar, both in the UI and for
API requests without explicit dates. Other date ranges remain available (maximum 366 days).
The operator confirmed `pti.Orders.OrderSideID`: **1 = Buy, 2 = Sell, ELSE = Short sell**.
The same CASE expression is used in SELECT, GROUP BY and bound direction filters, so
other IDs (including NULL, following the supplied SQL) form one Short sell category.
Quantity is `SUM(e.LastShares)` and local amount is `SUM(e.LastShares * e.Price)`.
Buy, Sell and Short sell quantities remain separate in summaries, all grouped views,
details and selectable CSV/Excel columns. Net quantity is Buy − Sell − Short sell,
representing execution activity rather than holdings or profit.

Existing custom sources remain supported using `SQL_ATDL_DIRECTION_COLUMN`,
`ATDL_BUY_SIDE_VALUE` and `ATDL_SELL_SIDE_VALUE`. Identifiers are validated and filters
are parameterized. For custom mappings, unrecognized directions remain unknown and
withhold directional totals; Short sell filtering requires the verified native mapping.
No production environment variables or database rows were changed.

Verification includes quantity reconciliation, masked-label collisions, history-source
selection, optional direction extraction, unknown-side handling, coverage/average maths,
opaque account drill-down, full-dataset sorting/export and historical navigation fixtures.
Production SQL and data-source configuration were not accessed or changed.
