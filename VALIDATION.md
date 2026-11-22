# Validation

Verified locally: .NET Release build (zero warnings/errors); React production build; native authentication/validation checks; native HTTP authentication, sorting across pages, user isolation and invalid-write rollback; compatibility HTTP cards/events, Orders scope/sorting, settings and permissions; all 12 existing regression suites; server build and lint. Client lint has existing Fast Refresh warnings.

Not verified against company infrastructure: SQL Server execution, corporate OIDC, Windows integrated SQL bridge, container build and OpenShift deployment. CI includes the container build.

This is a staged migration. Orders, authentication and settings have native ASP.NET Core implementations. The default compatibility mode delegates Orders and remaining business screens to the Node backend. Native Orders can be enabled after database and authorization validation. See README and MIGRATION_ROUTES.md.

## Unified FIX journey and readiness update — 9 October 2026

Verified: .NET solution Release build (zero warnings/errors); native validation harness; native HTTP readiness defaults, shared state, Admin/ET updates, forbidden Brokerage updates, invalid phase rejection and stale-revision conflicts; compatibility HTTP checks; all 13 regression suites including New/replace/cancel journey chains, missing timestamps, fill exclusion, ambiguous/reused IDs, explicit mappings and UTC offsets; React production build; frontend and Node server lint with zero errors (10 existing client warnings).

Readiness SQL transactions and exchange phase feeds were not exercised against company infrastructure. Readiness is manual and requires the new Portal schema table. Browser visual QA could not be completed because the browser binary download failed; builds and programmatic flow checks passed. Real inbound/market log samples have not yet been supplied, so production log format compatibility remains to be verified.


## Market schedules — 9 October 2026
Release API build and frontend TypeScript/Vite build passed. Native harness and HTTP tests passed: published defaults, invalid/overlapping intervals and dates, authentication, shared edits, Admin/ET permission, named editor policy, actor stamping and revision conflicts. All 14 JavaScript regression suites passed, including eight exchange schedules, boundary seconds, random windows, weekends, holiday ranges, special Saturday sessions and Cairo DST countdowns. Browser visual QA and live SQL transaction execution remain unverified in this environment. Apply the additive MarketSchedules schema before production deployment.


## Named users and one super administrator — 9 October 2026
Frontend and Node TypeScript builds passed; ASP.NET Release build passed without warnings. Native tests cover local password verification, lockout, idempotent bootstrap, password/session rotation, local sign-out, super-admin-only management, duplicate/stale writes, invalid role escalation, directory pending/approval, issuer+subject binding, mutable username changes, hostile incoming privilege claims, and disable/remove on subsequent requests. Native HTTP and private Node bridge tests exercise local admin sessions, account routes, existing screens, task reference names and managed reminder validation. Fifteen JavaScript regression suites pass, including gateway signing/expiry/audience/scope checks. Actual company OIDC/AD connectivity, SQL transaction execution, browser visual QA and the PowerShell launcher require deployment-environment verification; no production account or password has been activated.


## Windows/IIS integration — 10 October 2026
API Release build: zero warnings/errors. Frontend TypeScript/Vite build and all 16 JavaScript regression suites passed, including Windows-mode sign-in/session restoration/logout without OIDC initialization. Native tests passed for allowed-domain and AD SID validation, same-origin login checks, pending approval, stable SID after renaming, local-admin isolation, logout, disable and non-revival of revoked sessions. IIS deployment example parses as valid XML. Actual IIS Windows negotiation, domain policy/SPNs, Windows browsers and live SQL remain deployment-environment checks; no server configuration or production deployment was performed here.


## Local Windows SQL launch — 13 October 2026
Client and Node builds passed; ASP.NET Release build passed with zero warnings/errors. All 18 JavaScript suites passed, including Windows-only SQL configuration, encrypted integrated-auth defaults, super-admin database-probe authorization, mock-mode refusal and safe error handling. Local-auth HTTP tests passed: no OIDC requirement, no demo-user endpoints, authorized super-admin access. Existing native and gateway HTTP suites passed. The actual YOUR_SQL_SERVER connection, Windows identity and ODBC/certificate/network setup must be checked from the user's Windows machine; no live database connection or changes were made here.


## LDAPS sign-in — 13 October 2026
Release API build and frontend build passed. Native tests cover configured domain names, short/DOMAIN usernames, filter escaping, empty password refusal, HTTPS and same-origin enforcement, and existing SID-bound sessions/approval/revocation. All 19 JavaScript suites passed, including LDAPS session restore, credential-form navigation and sign-out. Native, local-only and gateway HTTP suites passed. The Windows HTTPS launcher syntax is checked. Actual company TLS trust, LDAP bind/search, user credentials, Windows launcher/browser integration and live SQL require checks on the user host; no AD credential or private key was received or used here.


## LDAPS certificate folder — 13 October 2026
Release build and native tests passed for application-scoped custom CA trust, DER/PEM input, empty folder, non-CA/private-key rejection, hostname matching, expiry, exact trust anchor and explicit server-auth EKU. Native HTTP regressions passed. The Windows LDAPS callback, corporate revocation URLs and service-account folder permissions require deployment-host verification. Configured folders are validated on startup and reloaded per sign-in; no machine-store imports or certificate-validation bypasses are performed.
