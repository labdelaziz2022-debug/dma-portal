# ATDL Trade Analysis

Implemented route: `/atdl-analysis`; protected API: `GET /api/screens/atdl-analysis` and `/api/screens/atdl-analysis/export`. Existing reports remain separate.

## Source configuration

The supplied source is configured as the default, not a placeholder:

```dotenv
SQL_ATDL_SERVER=EFGHorizonDB-AG.uae.efg-Hermes.local
SQL_ATDL_DATABASE=PostTrade
# Optional SQL_ATDL_PORT=1433
```

The retained Windows backend uses its existing Windows-integrated SQL authentication, ODBC driver and encryption/certificate policy. Its service identity needs SELECT permission on `pti.Orders` and `pti.Executions` on this host. ATDL pools are distinct by server/port/database and do not replace the existing DMA/reference connection. No SQL password, browser SQL access, PostTrade linked server or new PostTrade table is introduced.

The supplied query is retained as the reporting basis: join executions by OrderID, group by order date/broker/currency/access/trading/market/source security code/type, and calculate `SUM(LastShares * execution Price)`. The query additionally returns `COUNT_BIG(DISTINCT OrderID)`, execution-row count and executed quantity. Date predicates use a half-open range. Counts describe executed orders and source execution rows, not all submitted orders or verified trade tickets. Correction/bust semantics remain those of the supplied query; reconcile these and numeric precision on the live schema.

## Enrichment and permissions

- The [daily private JSON cache](ATDL_REFERENCE_CACHE.md) supplies ISIN/Bloomberg pairs and latest currency rates from the existing reference connection. Matching uses the actual ISIN string, without assuming PTI's identifier-type IDs equal DMA's. Source type/code remain visible.
- One distinct Bloomberg symbol is matched; multiple symbols are marked ambiguous, absent references missing. No join multiplies trade rows or amounts. Optional verified `ATDL_MARKET_MAP` narrows mappings to a canonical DMA market.
- Currency strings are normalized to uppercase. Non-USD rates are local units per USD, matching existing reporting; USD converts at 1. Unknown currencies/rates remain missing. Snapshots older than 24 hours withhold non-USD conversion. Covered USD and complete USD are distinct; incomplete complete totals remain null. Local totals remain separated by currency.
- This is **latest-rate valuation**, not historical trade-date FX. Reference timestamps describe when data was fetched; they do not assert the source rate's effective date.
- Screen permissions follow the existing analysis roles and appear in Access Control. API permission checks precede SQL reads. Existing gateway authentication remains in force.
- AccessCode/TradingCode are treated conservatively as sensitive account identifiers: full values are shown automatically for users with existing NIN reveal permission; other users remain masked. Account-code search still requires that permission, and disclosure uses the existing audit path. There is no manual reveal switch. They are not labelled NIN because that business identity was not established. Opaque row/account identifiers support selection and grouping without exposing originals.
- ATDL has no AccountsBrokerID. For non-Saudi sessions, Saudi and **unresolved PTI market codes are excluded server-side**. Configure `ATDL_MARKET_MAP` only after verifying PTI code meanings. Example syntax: `{"<verified-PTI-code>":1}`. Numeric PTI codes are not assumed to equal DMA MarketIDs. Saudi-entitled sessions may view the source set; this does not widen any existing report's permissions.

## Screen and dataset behavior

- Six views: execution details, brokers, securities, markets, account-code pairs and daily trend.
- Filters: inclusive dates (up to 366 days), B2B broker, currency, market, AccessCode, TradingCode, source ISIN, source identifier type, partial Bloomberg, mapping/conversion status, global search and min/max USD per execution-detail group.
- Source filters are exact and bound to SQL parameters. Enriched filters/search, grouping, sorting, all-match totals, top-broker chart and daily summaries execute on the backend before 50-row pagination. Global search uses protected account labels, so it cannot infer hidden raw identifiers.
- KPIs: covered USD with coverage warnings, distinct executed orders, execution rows, executed quantity, securities and mapping exceptions. Broker/date chart items drill into matching details. Original ISIN and exception statuses remain available.
- Table columns are selectable, headers retained on empty results, filters always available, and clear/reset does not require a nonempty response.
- CSV/Excel supports all matching current-view rows, all matching details or selected rows (1–200), with selectable export columns. Server exports strip internal identifiers and use the same masking, scope and filters. Latest-rate basis and reference timestamp are included as default-selectable metadata columns. Existing spreadsheet protections apply.
- Requests exceeding 50,000 source groups fail explicitly with a narrowing instruction rather than return truncated totals. Bloomberg/search/USD filters are applied after this bound; narrow dates/source fields first for very large sets. Source query results use the existing bounded 20-second process cache, keyed by identity/scope/filters. The Refresh button bypasses that short cache; daily reference refresh remains independent.
- The default date range is Today (Cairo). Direction uses the confirmed OrderSideID mapping: 1 Buy, 2 Sell, other values Short sell. Buy/Sell/Short sell quantities and net (Buy − Sell − Short sell) use all matching executions, including full exports. Custom source mappings remain optional; unknown directions withhold the split instead of producing zeroes. P&L and positions remain unavailable because the source has no position/cost basis. See [analysis insights and configuration](ANALYSIS_WORKSPACE_UPDATE.md).

## Verification and deployment

Regression tests exercise date/option validation, supplied backend/server/database, parameterization, aggregation, mapping ambiguity, missing/stale rates, full-match totals, scope, masking, sorting/pagination and complete/selected exports. Browser tests use the real reporting route with mocked SQL to verify six views, filters, downloads, account reveal/remasking, persistent empty search and responsive layouts.

Live Windows SQL access, source schema/count reconciliation and production performance have not been exercised from this workspace. Deploy both the updated backend and built client through the existing production process. The production deployment target/access is still not configured in this environment; no live deployment is claimed.

## Analysis workspace usability update

The screen now includes reporting-period/calculation/visibility context, applied-filter summaries, guided investigation steps, clickable broker/daily breakdowns and direct missing/ambiguous mapping and missing/stale rate filters. Counts and summaries still cover the full filtered dataset. No trading formulas or entitlement rules were relaxed.
