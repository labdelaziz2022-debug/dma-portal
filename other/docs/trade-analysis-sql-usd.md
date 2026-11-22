# Trade Analysis SQL turnover and USD

Live and archive Trade Analysis use `DMA.ExecutedQuantities.CummulativeAmount` and
`CummulativeQuantity`, joined to Orders, with the selected date range applied to
`Orders.OrderDateTime`. The portal preserves its UTC date bounds, filters and market entitlements.

SQL returns local turnover and `SUM(CummulativeAmount / DollarRate)` as USD.
The API uses these USD values unchanged for summaries, rankings, concentration,
matrices, exports and contributing flow. No approved JSON FX file or 48-hour
freshness rule applies to Trade Analysis. Home market metrics keep their separate FX configuration.

By default, Trade Analysis reads the established report's SQL view:
`[EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates`.
No environment setting is required for that source. To use another existing
two-, three- or four-part view, set `SQL_CURRENCY_RATES_VIEW` as an override.
It must provide `shortnamee` and `DollarRate`, with one distinct positive rate per selected currency. Repeated rows with the
same numeric rate are collapsed; conflicting or invalid rows are rejected. Currency comes from Orders.CurrencyID joined to DMA.Currencies.
The view can reside on a linked server; the reporting service identity requires
read access through that link. No schema, table or view is created or dropped.

For Windows BAT startup, save the identifier as `SqlCurrencyRatesView` in
`%LOCALAPPDATA%\DMA-Portal\local-config.json`. Install preserves it automatically;
Start passes it to the reporting API. A session SQL_CURRENCY_RATES_VIEW override
takes precedence; an absent/blank setting uses the default view above.

Currency codes are trimmed, uppercased and grouped under the matching collation.
Invalid numeric values are detected with TRY_CONVERT rather than failing an unrelated conversion.
USD/USD defaults to its exact identity rate of 1 only when USD is absent from the view.
Missing non-USD, zero, negative, invalid or conflicting rates fail with the affected
currency and reason, without substituting demo rates, omitting currencies or returning partial USD totals.
The selected rates are the SQL view's latest rates, including for historical
queries, matching the supplied reference report; they are not historical trade-date FX.

Live SQL/linked-server parity must be verified on the company network. Unit tests
mock the SQL result and confirm the application never recalculates its USD values.


## Read-only diagnostics for the DB team

Run against the configured rates view (replace the identifier if overridden):

```sql
WITH RateInputs AS (
 SELECT UPPER(LTRIM(RTRIM(CONVERT(nvarchar(32),shortnamee)))) COLLATE Arabic_CI_AI AS Currency,
        TRY_CONVERT(decimal(28,12),DollarRate) AS DollarRate
 FROM [EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates
)
SELECT Currency, COUNT_BIG(*) AS SourceRows,
       COUNT(DISTINCT DollarRate) AS DistinctRates,
       MIN(DollarRate) AS MinRate, MAX(DollarRate) AS MaxRate,
       SUM(CASE WHEN DollarRate IS NULL OR DollarRate<=0 THEN 1 ELSE 0 END) AS InvalidRows
FROM RateInputs
GROUP BY Currency
ORDER BY Currency;
```

Repeated identical positive rates are safe. More than one distinct rate, any invalid row, or a required non-USD currency missing from this output needs source correction. No portal SQL update is enabled by this fix. The monthly regression covers a 31-day archive range merged from five non-overlapping bounded queries; live rates and totals still require company-network verification.
