# Trade Analysis SQL turnover and USD

Live and archive Trade Analysis use `DMA.ExecutedQuantities.CummulativeAmount` and
`CummulativeQuantity`, joined to Orders, with the selected date range applied to
`Orders.OrderDateTime`. The portal preserves its UTC date bounds, filters and market entitlements.

SQL returns local turnover and `SUM(CummulativeAmount / DollarRate)` as USD.
The API uses these USD values unchanged for summaries, rankings, concentration,
matrices, exports and contributing flow. No approved JSON FX file or 48-hour
freshness rule applies to Trade Analysis. Home market metrics keep their separate FX configuration.

Set `SQL_CURRENCY_RATES_VIEW` to the existing two-, three- or four-part SQL view name.
It must provide `shortnamee` and `DollarRate`, with exactly one positive rate per
selected currency. Currency comes from Orders.CurrencyID joined to DMA.Currencies.
The view can reside on a linked server; the reporting Windows identity requires
read access through that link. No schema, table or view is created or dropped.

For Windows BAT startup, save the identifier as `SqlCurrencyRatesView` in
`%LOCALAPPDATA%\DMA-Portal\local-config.json`. Install preserves it automatically;
Start passes it to the reporting API. A session SQL_CURRENCY_RATES_VIEW override
takes precedence. Company view/server identifiers remain local rather than in GitHub.

Missing, zero or duplicate rates fail the query clearly instead of silently
substituting demo rates, omitting currencies or returning partial USD totals.
The selected rates are the SQL view's latest rates, including for historical
queries, matching the supplied reference report; they are not historical trade-date FX.

Live SQL/linked-server parity must be verified on the company network. Unit tests
mock the SQL result and confirm the application never recalculates its USD values.
