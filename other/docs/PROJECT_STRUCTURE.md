# DMA Portal — project structure

Technical guide · 9 October 2026 · ASP.NET Core migration

## Scope

DMA Portal has a React/TypeScript interface and an ASP.NET Core 10 API entry point. This is a staged migration: authentication, user settings and an opt-in Orders query/export engine are native .NET; remaining business endpoints use the retained Express backend. The current default compatibility mode also delegates Orders to that backend. Corporate SQL, SSO and OpenShift integration have not been validated or deployed.

## Components and data flow

```mermaid
flowchart TD
    UI["React interface"] --> API["ASP.NET Core API"]
    API --> Native["Native Orders and settings"]
    API --> Bridge["Compatibility bridge"]
    Native --> SQL["SQL Server"]
    Bridge --> Node["Express reporting and monitoring"]
    Node --> SQL
    Node --> State["Legacy JSON and process state"]
```

The browser calls the .NET entry point. Authentication and screen checks run before business operations. Native routes use Microsoft.Data.SqlClient; delegated routes receive a mapped legacy identity and use existing Node entitlement checks. The browser does not connect directly to SQL Server.

## Repository map

| Path | Responsibility |
|---|---|
| `frontend/client/` | React interface, TypeScript, Vite and browser dependencies |
| `frontend/client/src/pages/` | Orders, monitoring, reports, tasks, investigation and administration screens |
| `frontend/client/src/components/` | Shared tables, filters, navigation, alerts and workspace controls |
| `frontend/client/src/api/` | API contracts, request functions and OIDC sign-in integration |
| `frontend/client/src/routeConfig.tsx` | Sidebar screen names and navigation paths |
| `backend/DmaPortal.sln` | .NET solution |
| `backend/DmaPortal.Api/` | ASP.NET Core API |
| `backend/DmaPortal.Tests/` | Executable native validation test harness |
| `backend/server/src/routes/` | Express endpoints retained during migration |
| `backend/server/src/db/` | Legacy SQL repositories and connection management |
| `backend/server/src/lib/` | Monitoring scheduler, settings/tasks persistence, authentication and utilities |
| `backend/server/src/mockData/` | Synthetic development fixtures and seeded role configuration |
| `other/tests/` | Existing business and regression suites |
| `other/scripts/` | Local multi-service launcher and HTTP verification scripts |
| `other/deploy/openshift.yaml` | OpenShift deployment example with environment placeholders |
| `Dockerfile` | React + ASP.NET Core Linux image; Node is a separate compatibility service |
| `.github/workflows/ci.yml` | Builds, regression checks, lint and container build |
| `MIGRATION_ROUTES.md` | Endpoint-by-endpoint migration inventory |
| `README.md` | Setup, database, authentication and deployment configuration |
| `VALIDATION.md` | Local verification results and environment limitations |

## Native API files

| File in `backend/DmaPortal.Api/` | Purpose |
|---|---|
| `Program.cs` | Startup guards, authentication, authorization, routes, error handling, health checks and static hosting |
| `Contracts.cs` | User identity, claims, response envelope, settings defaults and application errors |
| `DemoAuthentication.cs` | Signed, time-limited development sessions |
| `OrdersService.cs` | Orders filters, allowlisted sorting, pagination, summaries and CSV export |
| `SqlDatabase.cs` | SQL connections, validated identifiers and parameterized query execution |
| `SettingsStore.cs` | Per-user preferences, validation, serialized SQL updates and audit records |
| `LegacyBridge.cs` | Delegation, legacy identity mapping, readiness and permission verification |
| `Sql/Orders.sql` | Reporting query template using the existing trading schema |
| `Sql/PortalSchema.sql` | Separate portal settings/audit schema for DBA installation |
| `appsettings.json` | Base configuration; credentials must be supplied externally |
| `appsettings.Development.json` | Local demo and native test defaults |

## Implementation boundaries

| Function | Current owner |
|---|---|
| API gateway, development authentication, JWT validation and health | ASP.NET Core |
| Company sign-in UI | React OIDC authorization code + PKCE; needs company configuration |
| Preferences, saved views, investigation items and refresh preferences | ASP.NET Core settings store |
| Orders grid/CSV | Native implementation available; compatibility is the default |
| Orders scope, executions and client-list scoped queries | Express compatibility |
| Cards, threshold rules, mute/Star rules, acknowledgement and scheduler | Express compatibility |
| Trade analysis, performance, router, clients/codes and broker/security lookups | Express compatibility |
| Tasks, role matrix and client-list administration | Express compatibility |
| FIX parsing and presentation | Browser interface; related lookups use APIs where required |

Native Orders is enabled with `Migration__NativeOrders=true`. During compatibility mode non-admin and client-list-scoped Orders remain delegated. Verify live query and authorization parity before changing this switch.

## Persistence

| Data | Storage |
|---|---|
| Trading/reference data | Existing SQL Server databases, read-only reporting access |
| Production per-user preferences | Separate portal SQL database; transactional settings updates and audit |
| Development preferences without Portal connection | Volatile memory; lost on API restart |
| Card configuration/runtime/events and tasks | Existing compatibility JSON storage |
| Legacy role matrix/client-list configuration | Process memory; resets on compatibility-service restart |
| Card/Orders column display layouts | Browser local storage, scoped by user and view |

Operational JSON files and credentials were excluded from the repository. Preserve existing operational state when configuring a real compatibility service. Do not assume JSON/process state supports multiple replicas.

## Local startup

Install .NET 10 SDK and Node 22, then run from the repository root:

```bash
npm ci --prefix frontend/client
npm ci --prefix backend/server
npm run dev
```

On Windows, use `npm.cmd` if PowerShell blocks `npm`. Open `http://localhost:5173`. The launcher starts Vite on 5173, ASP.NET Core on 4000 and Node on 4001, with a temporary shared signing key. Select a development user. Synthetic data is not live market data; monitoring imports and live queries still need SQL.

Running only the .NET API is useful for native testing, but unmigrated screens return 503 without the compatibility service.

## Configuration and operations

See [README](../README.md) for exact environment variables. Core settings include Reporting/Archive/Portal connection strings, OIDC authority/audience/client ID, allowed hosts, the fixed legacy service URL, shared bridge signing secret and explicit IdP-subject-to-legacy-profile mappings. Production demo login is disabled. Production also requires the Portal SQL connection.

Use `/health/live` for process liveness and `/health/ready` for readiness. The OpenShift example needs actual image, host, secrets, identity mappings, SQL connectivity and certificates. The compatibility SQL service remains on Windows while it uses Windows integrated authentication. The .NET container does not include that service.

## Verification and next migration steps

```bash
npm run build
npm run test:native
python3 other/scripts/test-native-http.py
npm run build --prefix backend/server
python3 other/scripts/test-bridge-http.py
npm run test:legacy
npm run lint
```

Python 3 is needed for HTTP tests. Native HTTP tests launch the Release API, so build first. Local checks cover synthetic/mocked data; real SQL, OIDC, container operation and OpenShift need environment integration tests.

Remaining migration work: port full Orders scope/executions and authorization persistence; port the monitoring worker and durable card/event storage; migrate reports and task reminders; replace transitional legacy identities; then remove the compatibility service. Keep contract and entitlement parity checks for each route.

For operators, see [User guide](USER_GUIDE.md).

## Order trace and market readiness additions

`frontend/client/src/lib/unifiedFixJourney.ts` performs scoped ID-chain correlation and four observed latency legs. `frontend/client/src/components/UnifiedFixJourney.tsx` provides log-leg/clock configuration, verified ID mapping, timeline inspection and local text export. The legacy FIX message explorer remains available. No uploaded FIX data is sent to the API.

`frontend/client/src/components/MarketReadinessPanel.tsx` supplies the Command Center phase/checklist panel. Native `MarketReadiness.cs` exposes GET `/api/screens/market-readiness` and PUT `/api/screens/market-readiness/{marketId}`. It checks overview permissions during compatibility mode, limits updates to Admin/ET Member, validates supported markets/phases/check states, uses revision conflicts to prevent stale overwrite, and writes audit entries. The additional SQL table is `portal.MarketReadiness`; it requires DBA application of the updated schema. These are manual observations until an exchange phase source is integrated.


See [market schedules](MARKET_SCHEDULES.md) for automatic phase estimates, published sources, editor permissions and holiday/special-session setup.


[Super administrator and AD users](IDENTITY_ADMINISTRATION.md): initial secure setup, named user creation/approval, roles, disable/remove, password rotation and directory configuration.


[On-premises Windows/IIS sign-in](WINDOWS_IIS_SETUP.md): deployment configuration, DOMAIN\username enrollment, SID approval and separate super-admin login.


[LDAPS sign-in and certificate setup](LDAPS_SETUP.md): company root CA location, HTTPS local launcher, AD login and immutable SID approval.
