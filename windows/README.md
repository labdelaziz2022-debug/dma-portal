# DMA Portal for Windows

DMA Portal runs as a Windows desktop application on users' PCs. A single Windows Service hosts the portal and API on Windows Server and supervises the existing Node reporting process. The client uses the Microsoft Edge WebView2 Runtime to render the portal over HTTPS. The API serves the interface and data from the same origin. The reporting process listens on server loopback only.

Users sign in with their approved Active Directory accounts through LDAPS. Both backend processes support Windows integrated authentication or a SQL Server login. The Windows service account runs the processes in either mode. The desktop client has no SQL connection settings or credentials.

## Install from the Windows release ZIP

1. Download [DMA-Portal-Windows-x64.zip](https://raw.githubusercontent.com/labdelaziz2022-debug/dma-portal/windows-server-download/DMA-Portal-Windows-x64.zip). Verify it came from your repository. If Windows shows an **Unblock** option in the ZIP file’s Properties, use it before extracting the verified package. Follow your organization’s PowerShell policy.
2. Ask your Windows administrator to complete **Prepare the server** below first. The setup uses an existing HTTPS certificate, SQL login, Active Directory details, and Windows service account.
3. Extract the ZIP. Right-click **Setup.cmd** and select **Run as administrator**. Follow the prompts. The setup installs and starts the Windows service and prints the portal URL.
4. Check `/health/ready` at the printed HTTPS address and sign in with the new portal administrator. Give users the portal address. They can use it in their browser.

The release ZIP includes the compiled app and runtimes. Node.js and the .NET SDK are needed only to build from source.

## Build the release

On an x64 Windows build machine, install the .NET 10 SDK and x64 Node.js 22. Then run from the repository root:

```powershell
.\windows\Build-Release.ps1 -OutputDirectory C:\Releases\DmaPortal-1
```

The release contains a self-contained `Server` package, a self-contained `Desktop` package, the service installer and example configurations. Build on Windows so the reporting package installs the Windows native SQL driver binding. If the binding has no prebuilt binary for the installed Node version, install the Visual Studio C++ build tools and Python required by node-gyp and rebuild.

## Prepare the server

- Use a domain-joined x64 Windows Server supported by .NET 10. Install Microsoft ODBC Driver 18 for SQL Server and its required Visual C++ Redistributable.
- Create a dedicated domain service user and grant it **Log on as a service** on this server. Grant the configured SQL login or Windows principal the database access and object permissions required by your deployment. The [backend deployment notes](../backend/README.md) list the reporting view and SQL prerequisites. Grant SELECT on the approved reporting objects. Evaluate write permissions separately for any administrative features you enable.
- Install the portal certificate with private key in `Local Computer → Personal` and give the service account read access to the private key. Trust the issuing CAs for the portal, SQL Server, and Active Directory on the respective Windows machines. The certificate must match the portal DNS name.
- Allow inbound TCP 8443 from the intended clients, or the HTTPS port you select. Keep TCP 4001 available on loopback. Permit outbound connectivity to the configured SQL Server and LDAPS endpoints.
- Copy the release into an administrator-managed location such as `C:\Program Files\DmaPortal\1`. Grant the service account read and execute access to the release. Keep package files writable only by administrators.

## Configure and install

Make an administrator-only copy of `server.example.json` and replace the example values.

| Setting | Value |
| --- | --- |
| `WindowsDeployment.ServiceAccount` | The dedicated `DOMAIN\username` chosen above |
| `WindowsDeployment.ServiceAccountPassword` | The encrypted Windows service-account password generated below. Leave blank to use the installer prompt |
| `Authentication.SuperAdmin.Username` and `InitialPassword` | Portal administrator username and initial password for a fresh deployment |
| `WindowsDeployment.PortalHost` and `PortalUrl` | The HTTPS DNS name and full origin users will access, including any nondefault port |
| `WindowsDeployment.DataDirectory` | A dedicated empty data folder on the server for a new install |
| `Authentication.Ldap` and `Authentication.Windows.AllowedDomains` | The LDAPS controller FQDN, NetBIOS domain and base DN |
| `ConnectionStrings` | The native SQL targets with encryption and certificate validation enabled |
| `SqlAuthentication` | Set `Mode` to `SqlLogin` and supply the SQL Server `Username` and `Password`. Use `Integrated` for Windows integrated authentication |
| `LegacySql` | SQL host, port, databases, and optional reporting flags for Node routes |
| `Kestrel.Endpoints.Https` | The HTTPS listener and installed certificate |

For SQL Server login mode, enter the username and password once in `SqlAuthentication` in the protected server JSON. Keep the server and database names in `ConnectionStrings` and `LegacySql`. The configured SQL login must have access to every SQL Server instance used by this deployment, including the ATDL server if configured. The installer copies the private settings to the restricted config directory. Keep the populated file accessible only to administrators and the service as needed.

For Windows integrated authentication, `SqlAuthentication.Encryption` defaults to `Required`. Set it to `Optional` only if your organization allows SQL traffic without guaranteed encryption. Both backend processes then let SQL Server decide whether to require encryption. If SQL Server requires encryption, its certificate still needs to be trusted. The portal continues to serve HTTPS.

The installer generates the two internal signing keys if blank. Keep them stable during upgrades. If this is the first installation, set `Authentication.SuperAdmin.InitialPassword` in the administrator-only configuration for bootstrap. Use a strong unique password. Remove that setting from the installed configuration as soon as the first administrator signs in, then restart the service. Generate the encrypted service-account password on the target server as the same Windows user who will run the installer:

```powershell
Read-Host "Windows service account password" -AsSecureString | ConvertFrom-SecureString
```

Copy the encrypted output into `WindowsDeployment.ServiceAccountPassword` in your protected installation JSON. Windows encrypts it for that machine and Windows user. Keep the populated installation JSON out of source control. The portal super-admin password is a separate bootstrap credential.

Run in an elevated Windows PowerShell session:

```powershell
.\Install-Service.ps1 -ConfigPath C:\Protected\dma-server.json
Start-Service DmaPortal
Get-Service DmaPortal
Invoke-RestMethod https://portal.example.com:8443/health/ready
```

The installer reads the encrypted password from the installation JSON when supplied, or prompts if the field is blank. It registers the credential with Windows Service Control Manager and omits the encrypted password from the runtime configuration. The installed configuration is at `%ProgramData%\DmaPortal\Config\server.json`. Administrator and SYSTEM access is retained, and the service gets read access to configuration and modify access to the private data directory. Provision SQL Server grants and certificate access before starting the service. Check the Windows Application event log if startup or readiness fails.

Verify desktop sign-in with a test domain user, a current and historical Orders query, and at least one compatibility screen. Check SQL Server auditing to verify that SQL connections arrive as the configured SQL login or Windows account. A healthy endpoint verifies the native reporting connection and that the loopback process responds.

## Distribute and upgrade

Install the Microsoft Edge WebView2 Evergreen Runtime on client machines where it is absent. Copy `Desktop` to a managed application folder, copy `desktop.example.json` to `desktop.json`, and set `portalUrl` to the production HTTPS URL ending in `/`. Users launch `DmaPortal.Desktop.exe`. Certificate problems must be resolved through Windows trust and the server certificate configuration.

To upgrade, back up the private configuration and data. Stop `DmaPortal`, replace its binary package in the same protected location or update the service binary path to the new version, then start it and verify readiness and sign-in. Keep the private configuration, data, signing keys and service identity. Roll back by stopping the service and restoring the previous binary package and its compatible state backup.
