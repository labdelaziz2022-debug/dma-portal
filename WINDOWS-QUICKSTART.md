# Windows local setup

Download and extract the latest repository ZIP. Install Node.js 22 or newer, the .NET 10 SDK, and Microsoft ODBC Driver 18 for SQL Server.

1. Double-click **Install-DMA-Portal.bat**. Enter your AD controller DNS name, login domain, base DN and SQL server. It installs npm dependencies, restores .NET packages and asks Windows to trust the localhost development HTTPS certificate.
2. Copy your AD root and intermediate **public CA certificates** (`.cer`, `.crt`, `.pem`) into the folder displayed by Install. Do not copy private keys or a server leaf certificate.
3. Double-click **Start-DMA-Portal.bat**. After the API reports it is listening, open **https://localhost:7443**. This serves the built frontend directly, avoiding the old Vite proxy startup error and missing `wwwroot` warning.

Local administrator: **superadmin / superadmin12**. The short password is explicitly allowed only for development bootstrap. Production and password changes still require 14–128 characters. Bootstrap does not reset an existing persistent password. Without an explicitly configured Portal account database, account approvals remain in development memory and disappear on restart.

Settings are saved outside the repository at `%LOCALAPPDATA%\DMA-Portal\local-config.json`. Run Install again to edit them. Your AD password is entered only at sign-in. SQL Integrated Authentication uses the Windows account that starts the portal; that account needs SQL permissions. The AD CA folder does not configure SQL certificate trust. SQL encryption and certificate verification remain enabled.

The installer detects locally installed prerequisites; it does not install Node, the SDK or the SQL ODBC driver. It needs internet access for package restoration. If organizational PowerShell policy blocks the helper, ask IT to approve it. The scripts do not bypass that policy. Stop an old portal instance before starting another.

For deployment, run the application under the approved Windows service account, configure persistent Portal storage and a strong administrator password, and omit `Authentication__SuperAdmin__AllowLocalTestPassword`. These batch files are for local testing.
