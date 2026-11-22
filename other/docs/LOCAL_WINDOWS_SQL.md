# Test the portal against SQL using your Windows account

The confirmed listener is **EFGDMADB-AG** and the main database is **DMA**. `npm.cmd run dev:sql` starts both APIs under the Windows account running your PowerShell window, and SQL uses Windows Integrated Authentication. The portal's superadmin password authenticates you to the portal; it is not a SQL credential. No Windows/SQL password is requested for the database connection.

## Run on your machine
1. Download the updated repository and keep any existing local data/configuration files you need. Install the .NET 10 SDK, Node 22 and the company-approved ODBC Driver 18 for SQL Server. Connect to the company network/VPN. Confirm SSMS can open EFGDMADB-AG / DMA with Windows Authentication using the same account.
2. From the main project folder, install dependencies if not already installed:
   ```powershell
   npm.cmd ci --prefix frontend/client
   npm.cmd ci --prefix backend/server
   ```
3. Stop the running demo with Ctrl+C. In the same PowerShell window, choose your private superadmin passphrase and start SQL mode:
   ```powershell
   $env:Authentication__SuperAdmin__Username = "superadmin"
   $secure = Read-Host "Your superadmin passphrase (at least 14 characters)" -AsSecureString
   $env:Authentication__SuperAdmin__InitialPassword = [System.Net.NetworkCredential]::new("", $secure).Password
   npm.cmd run dev:sql
   ```
4. Open http://localhost:5173, select **Super administrator sign-in**, and use the password you chose. Open **Access control → Database → Test Windows database connection**. It displays the server, database and the exact Windows identity reported by SQL Server.

SQL mode requires Windows and a bootstrap passphrase. It disables demo-user login and starts only the local-superadmin authentication profile; OIDC/IIS Windows login is not needed for this desktop test. Local-only authentication is restricted to Development and cannot be selected in Production. The launcher keeps the API/UI on local development endpoints. For shared production deployment use the documented IIS/AD profile instead.

Reporting screens use the Windows-authenticated Node compatibility service during the migration. Native Orders stays disabled for this profile so Orders follows the same SQL configuration as other existing screens. Portal accounts/settings/schedules remain in the development memory store unless you separately configure a dedicated Portal SQL database; do not use the DMA trading database as the Portal configuration database. A new in-memory local admin is created on each restart using the chosen initial passphrase. If you already configured a persistent Portal database, bootstrap never overwrites its existing password hash.

## Reporting databases and overrides
Defaults follow the existing application's reporting configuration: current Orders/Trade use DMA, archive uses Arch_dma, current performance uses DMAstream, archive performance uses Arch_dmastream, and Account Codes cross-reference BS. The confirmation of the listener and DMA does not establish access to every related database. Missing access can cause the corresponding screen to fail while the main DMA connection succeeds.

Set environment variables **before** `npm.cmd run dev:sql` to override backend/server/database or the installed approved driver:
```powershell
$env:SQL_SERVER = "EFGDMADB-AG"
$env:SQL_DATABASE = "DMA"
$env:SQL_DATABASE_ORDERS = "DMA"
$env:SQL_DRIVER = "ODBC Driver 18 for SQL Server"
```
Other supported names are SQL_DATABASE_ORDERS_ARCHIVE, SQL_DATABASE_TRADE_TODAY, SQL_DATABASE_TRADE_ARCHIVE, SQL_DATABASE_STREAM_TODAY, SQL_DATABASE_STREAM_ARCHIVE and SQL_CLIENTS_LOCAL_DATABASE. Driver, encryption and certificate policy are explicitly supplied to the child process, avoiding older .env defaults silently selecting a different policy. Defaults use encrypted SQL traffic with certificate verification (`SQL_ENCRYPT=true`, `SQL_TRUST_SERVER_CERTIFICATE=false`); have IT install the correct trusted SQL certificate chain if validation fails. Follow your company's approved policy for overrides.

The Database button makes a bounded read-only identity query; it does not create/alter database schema. Give the reporting identity appropriate read permissions. A full optional check of the related reporting databases is available through the existing `server` db:check command using the SQL settings in that process's environment/server .env. It does not share the launcher's generated child-only configuration automatically.

On an IIS server SQL normally sees the app-pool/service account, not the person browsing the portal. This local mode intentionally uses the account starting the processes. Per-browser Windows impersonation/delegation to SQL is not implemented.

Live connectivity has not been tested from this development environment. Verify the identity and access from your own Windows machine.
