# Broker & Client Analysis

Open **Broker & Client Analysis** in the sidebar (`/broker-client-analysis`). It reads `VW_MIS_DMA_TradesAnalysis` using the existing Windows-authenticated SQL reporting connection. It makes no database changes.

The default source is `dbo.VW_MIS_DMA_TradesAnalysis` in the existing orders/reporting database (`SQL_DATABASE_ORDERS`, otherwise `SQL_DATABASE`). If the view lives elsewhere, set the optional compatibility-server environment variables:

```dotenv
SQL_CLIENT_ANALYSIS_VIEW=dbo.VW_MIS_DMA_TradesAnalysis
# SQL_CLIENT_ANALYSIS_DATABASE=YourReportingDatabase
```

A two-, three- or four-part view name is supported, including bracketed identifiers. The SQL identity needs SELECT access to the view. `TRADE_ANALYSIS_DATA_SOURCE=sqlserver` uses the existing SQL connection; unavailable SQL never falls back to invented data. The ASP.NET gateway forwards the new read-only endpoints through the existing compatibility service.

Expected source columns are `OrderDate`, `Broker`, `Bloomberg`, `Direction`, `NIN`, `Market Name`, `Currency Code`, `DollarRate`, `Internal System`, `Total Amount Local Currency`, `Total Amount USD`, and `quantity`. Direction is Buy/Sell. NINs are treated as strings. USD values come directly from the view; the page does not recalculate historical FX.

## Views and calculations

- **Clients:** one group per NIN, broker, Bloomberg/security and market, with buy/sell/gross/net USD, quantity and separate local-currency totals.
- **Securities:** client and broker counts and values by security/market. View clients carries the security/market into the client view.
- **Brokers:** frontend/client/security counts and buy/sell values per broker. View clients carries the broker filter.
- **Execution details:** original analysis records using the supplied columns, with masking applied. Records may already be aggregated; no order/trade count is fabricated.

Gross USD is Buy + Sell; net buying USD is Buy − Sell, not P&L. Local totals remain separated by currency. Missing USD causes affected USD totals to be unavailable; it is never silently treated as zero. KPI totals and charts use all matching records before 50-row pagination. Column sorting runs on the complete matching set before pagination.

Selecting a NIN opens its profile within the current filters: values, brokers, securities, active dates and recent analysis records. View matching execution records narrows the details view to that client. Date filters are inclusive and accept 1–366 days. The initial window is the last seven dates. Other filters cover broker, market, direction, security, NIN (permission required), currency, internal system and minimum USD per source record.

## Permissions and limits

The independent `broker-client-analysis` screen permission appears in Access Control. Initial role defaults mirror Trade Analysis. The server checks it before SQL. Non-Saudi sessions conservatively exclude Saudi-labelled markets because the view has no AccountsBrokerID for the narrower IB12 rule.

NINs are masked by default. Full reveal and exact NIN search require the existing `canRevealNin` entitlement; reveal follows the existing audit policy. Opaque, process-scoped, per-user client keys distinguish clients even when masked suffixes collide. Grouping and exports never merge clients by masked text. Raw NIN values and internal identifiers are not exposed to unauthorized clients or written to application logs.

At most 50,000 matching source records are processed per report/export. A larger result returns an explicit request to narrow dates/filters; no partial totals or silently truncated export are shown. SQL filters apply before this limit. The short-lived bounded cache is scoped to user and desk entitlements. Refresh starts a fresh cache generation and timestamps show when data was loaded.

## Exports

**Export** offers all matching execution records, all rows in the current view, or selected rows. Choose columns and download CSV or Excel. Both include matching records beyond the visible page and enforce the same filters, client scope, screen permission, Saudi scope and NIN reveal state. CSV escapes quotes, delimiters and formula-like strings; Excel uses typed values with frozen headers and filters. Local totals are exported as currency-keyed data, without combining currencies. Selected-row exports validate every row identifier against the authorized matching set. These read-only exports do not trigger the change-confirmation dialog.

Validation covers repository binding/limits, full-match grouping, NIN collisions/permissions, exports, and real route/browser interactions with fixture SQL. Production view access and execution time require the deployment's SQL environment.
