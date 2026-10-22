# ATDL executed-trade analysis: server-side reporting proposal

Status: original design and read-only baseline. The application-side [ATDL analysis screen and API](ATDL_TRADE_ANALYSIS.md) are now implemented using the daily JSON cache, without PostTrade linked servers. The SQL-view design below remains an alternative. Nothing has been deployed or executed against PostTrade.

Update: because PostTrade has no linked server, a [daily server-side JSON reference cache](ATDL_REFERENCE_CACHE.md) is now implemented as the application-side enrichment foundation. The SQL-view approach below remains an alternative requiring DBA reference provisioning; it is not assumed to be available.

## Source and reporting basis

Source: `EFGHorizonDB-AG.uae.efg-Hermes.local`, database `PostTrade`, `pti.Orders` joined to `pti.Executions` by OrderID. Preserve the supplied query's order-date basis and executed-value calculation. This is not a report of all submitted orders: the inner join only includes orders with execution rows. Do not label execution-row count as trade count until correction/bust semantics are confirmed.

[Read-only baseline SQL](sql/ATDL_BASE_ANALYSIS.sql) names OrderDate, uses an index-friendly half-open date range and adds distinct executed-order count, execution-row count and executed quantity. Values remain grouped by currency; no combined local-currency KPI. Verify numeric types, overflow/rounding and correction handling against the actual schema before financial acceptance.

## Enrichment owned by SQL, not the browser

Preferred contract: a DBA-maintained reporting view, provisionally `dbo.VW_MIS_ATDL_TradesAnalysis`, queried with bound date/filter parameters by the portal. This is a proposed object name, not an existing view. Host it on the approved reporting server if PostTrade must remain isolated; otherwise use approved linked-server reference access from PostTrade. Do not hard-code credentials or add an unrestricted cross-server connection from the browser.

1. Aggregate executions before joining reference data.
2. Match the source security type/value and market to a canonical instrument, then retrieve its Bloomberg identifier. The current DMA master uses type 4 for ISIN and type 10 for Bloomberg, but PTI's type IDs must be confirmed independently. ISIN can identify multiple market listings; never join on ISIN alone when that can multiply rows. Preserve the original code/type for traceability. Multiple matches must be flagged as ambiguous, not silently selected with TOP 1/MAX.
3. Normalize the source Currency against an approved currency mapping. Confirm whether it contains ISO codes or another identifier. Resolve exactly one approved rate per currency/effective date. The existing portal rate view is `[EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates`, with `shortnamee` and `DollarRate`. Its latest-rate basis does not establish historical rates.
4. If the rate means local units per USD, `AmountUSD = AmountLocal / NULLIF(DollarRate, 0)`, matching the current DMA report. Confirm this convention before use. Missing, nonpositive, ambiguous or out-of-policy rates yield null USD plus a reason; never default a non-USD currency to 1 or report missing conversion as zero.
5. Keep USD conversion coverage visible: covered and uncovered local values per currency, mapped/unmapped securities, ambiguous mappings, rate date/source and valuation basis. Avoid presenting a partially converted sum as complete USD turnover.

Proposed columns: OrderDate, B2BBrokerCode, Currency, AccessCode, TradingCode, MarketCode, SourceSecurityCode, SourceSecurityCodeTypeID, BloombergCode, SecurityMappingStatus, ExecutedOrderCount, ExecutionRowCount, ExecutedQuantity, AmountLocal, DollarRate, RateDate, RateBasis, AmountUSD, ConversionStatus. AccessCode/TradingCode must not be relabelled as NIN/client account without business confirmation. No direction column was supplied; Buy/Sell analysis requires a verified source field.

## Proposed portal screen

Add **ATDL Trade Analysis** alongside existing DMA reports, retaining existing reports and permissions. Use date, broker, market, currency, AccessCode, TradingCode, source identifier, Bloomberg and mapping/conversion-status filters. The backend must apply filtering/sorting before pagination and calculate KPIs over the full matching dataset.

- KPI row: covered USD executed value with a partial-coverage warning when applicable, executed-order count, execution-row count, executed quantity and active securities.
- Analysis tabs: broker, security, account-code dimensions, market and daily trend. Show local values separately by currency. Keep identifiers and missing-reference diagnostics accessible.
- Detail table: source and Bloomberg identifiers together, local/USD values, order counts, quantities and reference status/date. A weighted executed price is meaningful only inside compatible security/currency groups.
- Export: full filtered results or selected rows, chosen columns, CSV/Excel, same permissions/masking as on-screen, with report date/rate basis and coverage warnings. Apply existing spreadsheet-formula protections.
- Do not infer profit, positions, net buying or Buy/Sell breakdown from the supplied fields.

## Required before implementation/deployment

- Approved linked server or reporting host and complete reference object locations; confirm PTI identifier/currency conventions and market mapping.
- Historical trade-date FX versus explicitly labelled latest-rate valuation; provide historical rate source if required.
- Confirm order-date versus execution-date analysis, correction/bust treatment and numeric precision.
- Confirm AccessCode/TradingCode sensitivity, user/desk entitlements and any Saudi exclusion rule for this source. Existing DMA entitlements cannot be blindly inferred from different market codes.
- Reconcile base and enriched amounts/counts per date/currency and ensure lookups never multiply rows. Test missing/ambiguous mappings, rates, multi-execution orders, date boundaries, full-result exports and scope enforcement.
