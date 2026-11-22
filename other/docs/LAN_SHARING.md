# Share a local EFG ET Portal on the LAN

Use this for temporary testing with colleagues connected to the same trusted company network or VPN. It exposes only the Vite frontend on TCP 5173. The ASP.NET Core API and compatibility service remain bound to `127.0.0.1` and are reached through the frontend proxy.

## Start the portal

From the repository root on Windows:

```powershell
npm.cmd run dev
```

For the Windows SQL profile:

```powershell
npm.cmd run dev:sql
```

LAN sharing is enabled automatically by the normal startup commands. On Windows, double-click `Start-EFG-ET-Portal.cmd` to start the portal and open it in your browser, or `Start-EFG-ET-Portal-SQL.cmd` for the SQL profile. Use `npm.cmd run dev:local` or `npm.cmd run dev:local:sql` for loopback-only operation.

The launcher prints one or more addresses such as:

```text
http://192.168.1.25:5173
```

Keep the terminal open and give that address to the other user. Their computer must be on the same network or connected VPN.

## Allow the frontend through Windows Firewall

If the other computer cannot connect, open PowerShell **as Administrator** in the repository and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Enable-LanSharing.ps1
```

The rule applies only to the Windows **Private** network profile and TCP port 5173. It does not expose ports 4000, 4001, SQL Server, or portal credentials.

You can remove the rule later with:

```powershell
Remove-NetFirewallRule -DisplayName "EFG ET Portal LAN (TCP 5173)"
```

## Find the address manually

Run `ipconfig`, locate the active Wi-Fi or Ethernet adapter, and copy its IPv4 address. Open or share `http://IP_ADDRESS:5173`.

If several addresses are printed, use the address belonging to the active company Wi-Fi, Ethernet, or VPN adapter. Addresses from Docker, Hyper-V, WSL, or disconnected adapters may not be reachable by another computer.

## Limits

- This mode is for temporary internal testing while your computer remains powered on.
- The address can change after reconnecting to the network.
- Demo sign-in remains development-only. Use `dev:share:sql` and configured local authentication when testing live reporting.
- For regular use, deploy the portal to an internal HTTPS server with company authentication instead of relying on a workstation.
