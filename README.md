# DMA Portal — ASP.NET Core migration

React + TypeScript frontend, ASP.NET Core 10 API, Node 22 reporting, SQL Server operational data and private JSON portal state.

For the selected separate frontend/backend UAT deployment, see [OpenShift split UAT](other/docs/OPENSHIFT_SPLIT_UAT.md) and [Security review handoff](other/docs/SECURITY_REVIEW_HANDOFF.md). The APIs, frontend and Kerberos refresher run in OpenShift; an external Windows application host is not required. Corporate SQL/AD integration must be verified in staging.

The alternative Windows deployment and **Filename too long** / tracked node_modules repair remain documented in [Azure deployment review](other/docs/AZURE_DEPLOYMENT.md).

**This is a working staged migration, not a completed replacement of every Node route.** The ASP.NET Core API serves as the application entry point and implements authentication, user settings and the Orders query/export engine natively. The compatibility bridge preserves the existing Cards, thresholds, Rejections investigation links, reporting, tasks, account-code and administration behavior. Those routes still need the retained Node backend. No migration or deployment has been performed against company databases.

## Run locally

Prerequisites: .NET 10 SDK, Node 22, npm and Python 3 for HTTP tests.

```bash
npm ci --prefix frontend/client
npm ci --prefix backend/server
npm run dev
```

Open http://localhost:5173. The default launcher also prints LAN/VPN addresses that colleagues on the same trusted network can open. The launcher runs ASP.NET Core on port 4000, Node compatibility on 4001, and Vite on 5173. It generates one temporary shared signing key for the two APIs. Select a demo user. Legacy screens use synthetic/default data; operational runtime JSON and credentials were deliberately excluded from this repository. Configure an existing Windows reporting service to retain its operational state.

### Share a running portal on the same network

LAN sharing starts automatically with `npm run dev` and `npm run dev:sql`. The explicit aliases `npm run dev:share` and `npm run dev:share:sql` remain available. Use `npm run dev:local` or `npm run dev:local:sql` when the frontend must listen only on this computer.

The default launcher binds the frontend to the LAN and prints the addresses to share, such as `http://192.168.1.25:5173`. On Windows, you can also double-click `Start-EFG-ET-Portal.cmd`; it starts the portal and opens the browser automatically. Use `Start-EFG-ET-Portal-SQL.cmd` for the SQL profile. API ports 4000 and 4001 remain bound to this computer and are reached through the frontend proxy. Use `npm run dev:share:sql` for the Windows SQL profile. If Windows Firewall blocks the connection, follow [LAN sharing setup](other/docs/LAN_SHARING.md) to enable only TCP 5173 on the Private network profile.

The `.NET` development defaults allow isolated native Orders tests without Node. This isolated mode returns an explicit 503 on routes still awaiting migration. Use the launcher for the complete existing UI.

For live reporting on your Windows machine, use **`npm.cmd run dev:sql`**, with your private superadmin bootstrap passphrase configured first. See [local Windows SQL setup](other/docs/LOCAL_WINDOWS_SQL.md) for YOUR_SQL_SERVER / DMA and the super-admin Database connection test. This profile disables demo-user sign-in.

## What is native and what remains bridged

| Area | Implementation |
|---|---|
| API entry point, HTTP safeguards, cancellation, errors, health checks | ASP.NET Core |
| Development sessions and company JWT validation | ASP.NET Core |
| Company sign-in | React OpenID Connect authorization code + PKCE; runtime public configuration from ASP.NET Core |
| Per-user preferences, auto-refresh schedules, saved views and investigation items | ASP.NET Core; SQL-backed preferences with serialized transactions and audit entries |
| Orders grid and CSV | Native SQL implementation with allowlisted sort fields, server pagination, parameterized filters and existing Bloomberg mapping; opt-in during migration |
| Orders scope, executions and client-list-scoped queries | Node compatibility |
| Cards, thresholds, mute/Star rules, acknowledgements and scheduling | Node compatibility |
| Analysis, performance, router, brokers, securities, account codes, tasks, role matrix and client-list groups | Node compatibility |
| OpenShift Linux deployment | ASP.NET/React, Node+ODBC and Kerberos ticket refresher in one restricted pod; private PVC and corporate AD/SQL dependencies |

Native SQL Orders uses the existing `dma` schema and code type 10 for Bloomberg. DBA confirmation is required. Enable `Migration__NativeOrders=true` only after live SQL parity checks. In compatibility mode non-admin Orders and client-list filters retain the legacy implementation and its entitlement rules. Native administrator Orders checks the live compatibility role matrix before running. The SQL path conservatively excludes KSA for users without the Saudi desk, matching the existing Orders repository.

## SQL Server configuration

Apply `backend/DmaPortal.Api/Sql/PortalSchema.sql` to a **separate portal configuration database**, using a DBA deployment account. Application startup never creates or alters database schema.

Supply connection strings through environment variables or OpenShift Secrets:

- `ConnectionStrings__Reporting`: current trading database, read-only principal.
- `ConnectionStrings__Archive`: archival trading database, read-only principal.
- `ConnectionStrings__Portal`: portal configuration database, limited settings and audit permissions.
- `Reporting__ReferenceDatabase`: existing live reference database name, default `DMA`.

Microsoft.Data.SqlClient replaces the Windows-specific Node SQL driver on native routes. Configure encryption and certificate validation (`Encrypt=True;TrustServerCertificate=False`) and company-approved SQL authentication for Linux. Kerberos requires DevOps provisioning; it is not automatically configured by this project.

Only user settings have been migrated to SQL storage so far. Cards, event history, tasks and permission configuration remain in the compatibility service's existing persistence. Do not scale or replace that service until its scheduler and shared persistence have been migrated. Development without a Portal connection uses volatile settings; production refuses to start without that connection.

## Company authentication

Development demo login is disabled outside `Development`. Production validates JWT issuer, signature, lifetime and audience through the configured company authority. Register a public SPA client, using authorization code + PKCE and the redirect URI `https://YOUR_PORTAL_HOST/auth/callback`. No browser client secret is used.

Set:

- `Authentication__Authority`: HTTPS issuer URL with discovery metadata.
- `Authentication__Audience`: portal API audience.
- `Authentication__ClientId`: SPA client ID.
- `Authentication__Scopes`: `openid profile email` plus your API scope.
- `AllowedHosts`: actual portal hostname(s).
- `Cors__Origins__0`: actual frontend origin, if serving it separately.

The API expects `sub`, `email`, `name`, a `role` claim (`admin`, `et_member`, `brokerage_support`), and individual `desk` claims (`egypt`, `saudi`, `gcc`). `canRevealNin=true` is optional. Your identity team must configure and verify these claims. No role is inferred from an email address.

For bridged routes, additionally set:

- `Legacy__Enabled=true`.
- `Legacy__BaseUrl`: fixed internal HTTPS URL of the Windows compatibility backend.
- `Authentication__DemoSecret`: at least 32 characters, shared with the compatibility server's `SESSION_SIGNING_SECRET`; keep it in a Secret.
- `Legacy__IdentityMap__SUBJECT`: explicitly approved mapping from an IdP subject to the matching legacy profile. Unmapped users receive 403; no default privileged mapping exists.

The selected LDAPS profile forwards approved directory/SID identities and the separate super-admin through signed gateway tokens; it does not require seeded demo identity mappings. Legacy OIDC subject mappings remain transitional for that alternative profile. Compatibility remains loopback-only. Production gateway mode requires strong signing secrets and rejects demo authentication.

## OpenShift handover

`Dockerfile` builds React/ASP.NET with LDAP/GSSAPI libraries; `Dockerfile.compat` builds the Node/ODBC/Kerberos image. The manifest runs both plus a ticket refresher in one restricted Linux pod. It uses a private PVC, memory ticket cache, TLS passthrough, digest-pinned images, resource limits and NetworkPolicy.

DevOps must render the real inventory, provision private secrets/keytab/trust material, prepare Kerberos SPNs and SQL grants, validate admission/network behavior and complete the staging acceptance steps in [the OpenShift runbook](other/docs/OPENSHIFT_DEPLOYMENT.md). The example values deliberately fail preflight until replaced. No SQL credentials or external Windows application host are required for this profile.

No OpenShift deployment has been made. Live AD/SQL and cluster behavior require environment validation. Keep the configured single replica/Recreate strategy while the compatibility scheduler and JSON state are single-owner.

## Validation

```bash
npm run build
npm run test:native
python3 other/scripts/test-native-http.py
npm run build --prefix backend/server
npm run test:legacy
npm run lint
```

The native executable test harness checks signed-session tampering, secret separation, sort injection guards, date bounds, unsafe saved links and privilege-field rejection. HTTP tests verify auth, sorting across pages, Bloomberg fixture values, per-user settings isolation, rollback of invalid edits and screen permissions. SQL transactions and IdP need integration testing in your environment. Existing Node regression suites preserve the established threshold, filter and alert behavior.

GitHub Actions builds both backends and the frontend, runs both test sets and builds the container. The workflow has not passed until GitHub reports success.

## Remaining migration work

1. Port Orders scope/execution endpoints, role matrix and client-list persistence with full entitlement parity.
2. Port the monitoring worker, grouped Star/mute rules and per-user acknowledgements; move cards and events into SQL and add a distributed scheduler lease.
3. Port remaining reports, account-code searches, task reminders and configuration. Implement enterprise user/desk grants, NIN audit events and integration tests.
4. Replace compatibility identities with verified company authorization, then remove `LegacyBridge`, `backend/server/` and all shared demo-signing configuration.

Keep the original implementation until each native route has passed contract and live-data parity checks. See `MIGRATION_ROUTES.md` for the route inventory.

## Daily operations additions

FIX Parser → Order journey now supports manual inbound/market logs, session/day-scoped ID chains, explicit mappings for rewritten IDs, clock-offset configuration, new/replace/cancel response metrics and detailed local text export. A synthetic two-file sample is included. See [User guide](other/docs/USER_GUIDE.md).

The Command Center includes operator-confirmed market phases and FIX/reference/routing checks for EGX, ADX, DFM, Nasdaq (9), Saudi, Kuwait, Qatar and Oman (10). Apply the new `portal.MarketReadiness` section of `PortalSchema.sql` to existing Portal databases. This panel is manual, has 30-minute staleness indicators, and does not imply a live exchange phase feed.


See [market schedules](other/docs/MARKET_SCHEDULES.md) for automatic phase estimates, published sources, editor permissions and holiday/special-session setup.


[Super administrator and AD users](other/docs/IDENTITY_ADMINISTRATION.md): initial secure setup, named user creation/approval, roles, disable/remove, password rotation and directory configuration.


[On-premises Windows/IIS sign-in](other/docs/WINDOWS_IIS_SETUP.md): deployment configuration, DOMAIN\username enrollment, SID approval and separate super-admin login.


[LDAPS sign-in and certificate setup](other/docs/LDAPS_SETUP.md): company root CA location, HTTPS local launcher, AD login and immutable SID approval.


LDAPS certificates can be kept in an external folder using `Authentication__Ldap__CertificateFolder`. The API service account needs read access. See [certificate folder setup](other/docs/LDAPS_SETUP.md).

## Service connectivity monitoring

[Service Monitoring setup](other/docs/SERVICE_MONITORING.md) covers approved `/metrics` endpoints, categories, per-service schedules, immediate first-zero alerts, shared acknowledgement and browser/sound reminders. Configure the private backend host allowlist and persistent state path before adding real services in **Manage Services**.

[JSON storage and recovery](other/docs/JSON_STORAGE.md) covers private data paths, automatic rotating backups, integrity-checked restores, Windows ACLs and daily off-host backup operations.


### Current sign-in and persistent state

Use the single **Sign in with Active Directory** form. The emergency administrator is `admin`; a fresh local Development launcher can use `admin123` and stays loopback-only. Existing passwords are preserved. Production/OpenShift requires the strong passphrase supplied through Secrets; no weak production backdoor is installed.

Local launchers load saved SQL/AD settings and persist state under the private per-user DMA-Portal data folder. OpenShift uses `/data/native` for native configuration and `/data` for compatibility JSON/configuration plus encrypted, TTL-bound report cache. See `other/docs/OPENSHIFT_DEPLOYMENT.md` for one-time SQL-to-JSON import, permissions, backup and recovery.

### Separate frontend/backend UAT handoff

Use [the split OpenShift guide](other/docs/OPENSHIFT_SPLIT_UAT.md) for two deployments/services. Build the frontend with `frontend/Dockerfile`, the backend API with `backend/Dockerfile`, and reporting with `Dockerfile.compat`. `node other/scripts/stage-split-deployment.cjs` creates separate clean frontend/backend source handoffs from a committed checkout.
