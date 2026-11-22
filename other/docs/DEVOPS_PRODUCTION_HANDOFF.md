# EFG ET Portal production handoff

Release baseline: use the exact Git commit approved by Security and DevOps. Production is a Windows/IIS deployment because the selected sign-in mode is LDAPS and SQL uses Windows integrated authentication.

## Required architecture

- IIS serves the published ASP.NET application and built SPA from one HTTPS origin.
- The private Node compatibility service listens only on `127.0.0.1`; it is never exposed through IIS or the firewall. Production startup rejects a non-loopback `Legacy:BaseUrl`.
- The IIS app pool and Node service run as the approved domain service account. That identity receives only the SQL permissions listed in `other/docs/sql/PORTAL_REPORTING_VIEWS.sql` and the Portal persistence permissions.
- Users authenticate against AD over LDAPS 636. Their passwords are transient and are never used for SQL.
- The independent local super-admin remains available through the same HTTPS origin. Its state is stored in `portal.AccountRegistry`.

## Files for deployment

- `other/deploy/web.Ldaps.config` — IIS production template.
- `other/docs/sql/PORTAL_REPORTING_VIEWS.sql` — reporting view deployment.
- `other/docs/sql/PORTAL_VIEW_REGISTRY.md` — stable screen/view contract.
- `backend/DmaPortal.Api/Sql/CreatePortalDatabase.sql` — Portal persistence schema.
- `other/docs/LDAPS_SETUP.md` — CA and live bind procedure.

Do not deploy repository source, tests, local launchers, development certificates, `.env` files, logs, coverage, sample data, `frontend/client/node_modules`, or `backend/server/node_modules`. Deploy only `dotnet publish` output, the built frontend inside `wwwroot`, the production Node service bundle/dependencies required by the compatibility process, and approved configuration outside the web root.

## Protected configuration

Configure these through the service manager or approved secret store, never source control:

- `ConnectionStrings__Portal`
- `SQL_SERVER` and approved database names
- `SESSION_SIGNING_SECRET`, `GATEWAY_SIGNING_SECRET`, `Legacy__GatewaySecret` — independent random values of at least 32 characters
- `Authentication__SuperAdmin__InitialPassword` for first bootstrap only
- private API credentials for Rejected Orders, FIX Messages and Force Cancel

Required non-secret settings include:

```text
ASPNETCORE_ENVIRONMENT=Production
NODE_ENV=production
Authentication__Mode=Ldap
Authentication__DemoEnabled=false
Authentication__Ldap__Server=<approved DC FQDN>
Authentication__Ldap__Domain=<NetBIOS domain>
Authentication__Ldap__BaseDn=<approved search base>
Authentication__Windows__AllowedDomains__0=<same NetBIOS domain>
Authentication__Ldap__CertificateFolder=C:\DMA\certificates\ad
SQL_UPDATES_ENABLED=false
ROUTING_WRITES_ENABLED=false
ORDERS_DATA_SOURCE=sqlserver
TRADE_ANALYSIS_DATA_SOURCE=sqlserver
STREAM_ANALYSIS_DATA_SOURCE=sqlserver
ATDL_DATA_SOURCE=sqlserver
SQL_AUTH_MODE=windows
SQL_TRUSTED_CONNECTION=true
SQL_REPORTING_VIEWS_ENABLED=true
```

The CA folder must be outside the site and writable only by administrators. The service account needs read/list access. Use a company-issued HTTPS certificate for the portal hostname.

## Deployment sequence

1. Create the Portal database schema and reporting views in a non-production environment.
2. Run `other/docs/sql/PORTAL_REPORTING_VIEWS_VERIFY.sql` and compare representative counts with the current queries.
3. Grant the service account read-only access to reporting views and required reference objects. Grant Portal database writes only for application state/audit tables.
4. Publish the frontend and ASP.NET API. Install the private Node service bound to loopback.
5. Run `npm.cmd run preflight:production` under the service configuration.
6. Run the ASP.NET `--check-local-setup` command as the service account.
7. Test LDAPS TLS and bind with a dedicated non-privileged test user, then approve its immutable SID through super-admin.
8. Sign in as super-admin, rotate the bootstrap password, and remove `Authentication__SuperAdmin__InitialPassword` from configuration. Restart and confirm super-admin login still works.
9. Test `/health/live`, `/health/ready`, Orders Today/Historical, ATDL, Broker Analysis, monitoring, export, and rejection/FIX APIs.
10. Confirm SQL maintenance buttons are absent and write endpoints return 403.

## Release gates

- HTTPS is mandatory and HTTP redirects to HTTPS.
- Only the portal HTTPS port is reachable from clients. SQL, LDAPS, Node compatibility and management ports follow internal firewall policy.
- Readiness succeeds while running as the real service account.
- Demo authentication and local development launchers are disabled.
- No default password is present. `admin/admin` is not a production credential.
- Security confirms CA trust, revocation access, headers, log destination, retention and service-account permissions.

Rollback uses the previous immutable application artifact. Reporting views are additive; keep them during application rollback unless the DB team approves removal.
