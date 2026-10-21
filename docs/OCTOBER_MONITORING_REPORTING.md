# Monitoring and reporting updates

- Compact cards use equal column widths and equal grid-row heights. Preview limits and scrolling remain in place; expanded cards retain their layout.
- Market Amount defaults to the same SQL currency-rate view as Trade Analysis. `SQL_CURRENCY_RATES_VIEW` can override it. An explicitly configured `MARKET_USD_RATES_FILE` remains an optional override, including its existing 48-hour freshness validation. Missing/invalid rates remain unavailable rather than displaying an invented USD value.
- Order summary quantities come from SQL window aggregates over all matching orders before pagination. Empty later pages retain the full-match summary. The UI never substitutes sums of visible rows for full-match totals.
- Orders Export columns applies to both Export page and Export all, including the native .NET and compatibility APIs. The existing 5,000-row full-export cap is unchanged. Shared workspace exports also provide a column picker.
- Confirmation excludes acknowledgements, muting, read-only account-code operations, saved views, investigation pins and personal settings. Record/configuration mutations retain confirmation and server validation.
- Trade Analysis accepts up to 366 days. SQL reads run in consecutive, non-overlapping batches of at most seven days; identical dimensions are merged without taking a row cap. Any failed batch fails the report rather than returning partial totals. The rates lookup is grouped by currency before joining turnover. Production execution time still depends on SQL capacity and gateway/request deadlines.
- Table headers and cells use centered text. Average latency breakdown is an always-visible section. Performance market/hub/operation filters use compact expandable selectors with counts and search for longer lists.
- Each local-broker rule exposes a Manage rule menu for default selection and B2B mapping insertion/editing/deletion. Insert starts with that rule's market/local broker. Market-wide no-B2B rules remain protected from update/deletion. Removing or deleting a default requires another assignment in the same market. The serializable transaction verifies exactly one default remains before committing. Markets with existing missing/duplicate defaults must select one using Set as market default.

Validation uses mock SQL results and intercepted browser APIs, not production writes.
