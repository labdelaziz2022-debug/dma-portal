# Windows local setup and recovery

Download and extract the latest repository ZIP into a new folder. Keep the local config and AD CA folder: they live under `%LOCALAPPDATA%\DMA-Portal`, outside the repository.

Install Node.js 22+ **64-bit**, the .NET 10 SDK, and Microsoft ODBC Driver 18 for SQL Server **64-bit**. Run `Install-DMA-Portal.bat`, then `Start-DMA-Portal.bat`.

The installer remembers the local AD/SQL values. Enter the AD controller FQDN; the AD domain field takes only the NetBIOS domain, not `DOMAIN\username`. Use exactly the same SQL server/instance/port as the working SSMS connection. The installer lets you select the ODBC driver and save the SQL certificate setting. Choose **yes** for “Trust SQL server certificate for local testing” only when you intentionally use that setting in SSMS. Encryption remains enabled, but server certificate verification is skipped. Deployment should use a trusted SQL certificate and **no**.

If downloaded PowerShell files are blocked under RemoteSigned, review and unblock only the helper:

```powershell
Unblock-File -LiteralPath '.\scripts\Setup-LocalPortal.ps1'
```

Run this from the extracted project folder in PowerShell. An organizational AllSigned policy requires IT to sign/approve the helper; the batch files do not override policy.

Copy only AD **public CA certificates** (`.cer`, `.crt`, `.pem`) into the folder displayed by Install. Export the top CA from Certification Path as Base-64 X.509; include intermediate CAs if present. Keep backend/server and leaf certificates and private keys outside that folder. Startup now names a rejected certificate file. AD CA trust is separate from SQL certificate trust and localhost HTTPS trust.

Start checks AD settings/CA files, optional portal database tables and the actual Windows SQL connection before starting the web services. If it fails, the local console displays the connection error. It keeps the server certificate option intact in the ODBC string, enables listener multi-subnet failover and allows a 30-second connection timeout. When ready, open **https://localhost:7443**. Ctrl+C stops the launcher-owned process trees; close any older portal windows before starting another.

Local test administrator: **superadmin / superadmin12**. It bootstraps a new account only; it never resets an existing stored administrator password. Production and password changes still require 14–128 characters.

## Which database to create

| Database | Action | Purpose |
| --- | --- | --- |
| `DMA` | Use the existing database | Current Orders, reference data and monitoring definitions |
| `Arch_dma` | Use existing database, if available | Historical Orders/Trade Analysis |
| `DMAstream` | Use existing database, if available | Current performance/stream reports |
| `Arch_dmastream` | Use existing database, if available | Historical performance/stream reports |
| `BS` | Use existing database, if available | Account Codes client lookup |
| `DMA_Portal` | Create separately for persistent portal configuration | Superadmin hash, directory-user approvals, user settings, market schedules/readiness and native audit entries |

**Do not create empty replacements for the trading databases.** Creating DMA_Portal will not repair an Orders connection failure. The reporting Windows account needs SELECT permissions in the existing reporting databases, including the required schemas and cross-database lookup in BS. Optional archive/stream access may fail independently of current Orders.

Ask the DBA to run `backend/DmaPortal.Api/Sql/CreatePortalDatabase.sql` on the approved writable SQL instance. It creates only DMA_Portal and its portal schema/tables, is safe to rerun, and creates a limited `portal_runtime` role. The DBA must map the approved Windows account/group and add it to that role using the commented example at the end. The installer never creates databases or grants SQL permissions automatically.

If using an availability-group listener, the DBA must make DMA_Portal accessible through that listener or host it separately. Install supports an optional **Portal database SQL server** field.

After the schema and permissions exist, rerun Install and enter **DMA_Portal** in the separate portal settings database field. Otherwise leave it blank on first setup (or enter `-` to clear a previous selection) for temporary development memory; native accounts, approvals and settings will disappear on restart. Existing JSON-backed compatibility features continue using `backend/server/data`; back up that folder before replacing your project.

## Local diagnostic

Start performs a connection-only probe against current Orders using the same driver and options as the API. It does not change data. For all report schemas, run `npm.cmd run db:check` from `server` with your local SQL environment configured. Do not post passwords or connection strings containing credentials.

For deployment use an approved Windows service account, persistent portal storage, trusted SQL/AD certificates, HTTPS hosting and a strong administrator password. These batches are local development tools, and actual Windows/AD/SQL connectivity must be tested on the workstation.

The desktop LDAP login prefills the Windows username of the account starting the launcher when its domain matches the configured AD domain. You can edit it and must still enter your AD password. This is only exposed to localhost clients in Development; deployed servers do not return a service-account username. Passwordless company sign-in uses IIS Windows Authentication instead.

The minimal Home screen shows real order totals, pending monitoring alerts, platform-health counts and market phases with country landmarks. Operator observations are no longer displayed on Home. Startup now runs the actual read-only Orders list query after the connection probe; if it fails, the local console displays the SQL diagnostic before any services start. The default OrderID sort is unique, and market sorting uses the selected MarketID alias. SQL schemas and live workstation access still require host verification.

## Market-card metrics and USD conversion

Home uses the approved coloured landmark artwork, next-phase countdowns, and three right-side metrics. The single Refresh button refreshes the market cards and Home totals. Edit saves your personal latency/orders/amount refresh periods (defaults: 15/1/1 minutes); authorised schedule editors also get Edit phases. No new SQL tables are required. Existing portal user settings store the preferences.

Orders today counts DMA orders for the exchange-local business day. Amount (USD) is gross positive executed-fill value (LastShares × Price), using the market's configured reporting currency, with the same positive-fill convention as Trade Analysis. It is not exchange-wide turnover or submitted order notional. Latency is the mean matched market RTT from DMA Performance for that business day, using its existing fastest-match-per-ClOrdID correlation. Invalid/negative RTTs and incomplete/truncated samples are not averaged. These read-only queries use the existing trading and stream databases; failed metrics show a dash, not demo numbers.

Non-USD executed amounts need an approved FX source. This feature intentionally does not use the existing demo `dollarRates` constants. Copy `backend/server/config/usd-rates.example.json` to `%LOCALAPPDATA%\DMA-Portal\usd-rates.json`, enter the approved **local currency units per 1 USD** for each currency and the UTC ISO timestamp in `asOfUtc`. Leave unknown rates as null. The launcher detects that file; for a service account set `MARKET_USD_RATES_FILE` to an approved absolute file path readable by the service. Never put the rates file in frontend/client/public. Update rates from your approved treasury/FX source: non-USD amounts show unavailable if the file is missing, invalid or older than 48 hours. USD-native amounts and genuine zero executed amounts do not require FX conversion. The Edit menu changes refresh periods, not exchange rates. Live FX-view integration can be configured once its actual table/view columns are supplied.

Hover a metric to see its timestamp or why it is unavailable. Calendar exceptions and local-time displays remain based on saved exchange schedules. The stored artwork includes the approved illustrative mockup, but only landmark regions are rendered; its sample numbers are never used as live data.
