# API migration inventory

Native implementations are explicit below. Other routes use the retained compatibility backend.

| Method | Route | Current implementation |
|---|---|---|
| GET | `/api/screens/access-control/role-matrix` | Compatibility |
| PUT | `/api/screens/access-control/role-matrix` | Compatibility |
| GET | `/api/screens/access-control/client-list-groups` | Compatibility |
| POST | `/api/screens/access-control/client-list-groups` | Compatibility |
| PUT | `/api/screens/access-control/client-list-groups/:id` | Compatibility |
| DELETE | `/api/screens/access-control/client-list-groups/:id` | Compatibility |
| GET | `/api/screens/account-codes/reference` | Compatibility |
| POST | `/api/screens/account-codes/coverage` | Compatibility |
| GET | `/api/screens/account-codes/duplicate-alert` | Compatibility |
| POST | `/api/screens/account-codes/search` | Compatibility |
| POST | `/api/screens/account-codes/export` | Compatibility |
| GET | `/api/screens/analysis/base` | Compatibility |
| GET | `/api/screens/analysis` | Compatibility |
| GET | `/api/screens/analysis/nin-report` | Compatibility |
| GET | `/api/screens/analysis/top-securities-nin` | Compatibility |
| GET | `/api/auth/users` | Native |
| POST | `/api/auth/dev-login` | Native |
| GET | `/api/auth/me` | Native |
| GET | `/api/screens/b2broker/reference` | Compatibility |
| GET | `/api/screens/b2broker/search` | Compatibility |
| GET | `/api/screens/b2broker/:id` | Compatibility |
| GET | `/api/screens/local-brokers` | Compatibility |
| GET | `/api/screens/monitoring/cards` | Compatibility |
| GET | `/api/screens/monitoring/events` | Compatibility |
| POST | `/api/screens/monitoring/refresh` | Compatibility |
| POST | `/api/screens/monitoring/cards/:id/refresh` | Compatibility |
| GET | `/api/screens/monitoring/cards/:id` | Compatibility |
| GET | `/api/screens/monitoring/cards/:id/details` | Compatibility |
| POST | `/api/screens/monitoring/cards/:id/acknowledge` | Compatibility |
| POST | `/api/screens/monitoring/cards/:id/mute` | Compatibility |
| GET | `/api/screens/access-control/monitoring/cards` | Compatibility |
| GET | `/api/screens/access-control/monitoring/catalog` | Compatibility |
| POST | `/api/screens/access-control/monitoring/import` | Compatibility |
| PUT | `/api/screens/access-control/monitoring/cards/:id` | Compatibility |
| DELETE | `/api/screens/access-control/monitoring/cards/:id` | Compatibility |
| GET | `/api/screens/access-control/monitoring/cards/:id/whitelist-values` | Compatibility |
| GET | `/api/screens/orders` | Native opt-in; compatibility default |
| GET | `/api/screens/orders/scope` | Compatibility |
| GET | `/api/screens/orders/:orderId/executions` | Compatibility |
| GET | `/api/screens/orders/export.csv` | Native opt-in; compatibility default |
| GET | `/api/screens/overview` | Compatibility |
| GET | `/api/screens/performance` | Compatibility |
| GET | `/api/screens/performance/messages` | Compatibility |
| GET | `/api/screens/performance/raw` | Compatibility |
| GET | `/api/screens/performance/messages/export.csv` | Compatibility |
| GET | `/api/screens/performance/reference` | Compatibility |
| GET | `/api/screens/router/reference` | Compatibility |
| GET | `/api/screens/router/messages` | Compatibility |
| GET | `/api/screens/router/mappings` | Compatibility |
| GET | `/api/screens/securities/reference` | Compatibility |
| GET | `/api/screens/securities` | Compatibility |
| GET | `/api/screens/tasks/reminders` | Compatibility |
| POST | `/api/screens/tasks/reminders/:id/acknowledge` | Compatibility |
| GET | `/api/screens/tasks/reference` | Compatibility |
| GET | `/api/screens/tasks` | Compatibility |
| POST | `/api/screens/tasks` | Compatibility |
| PUT | `/api/screens/tasks/:id` | Compatibility |
| DELETE | `/api/screens/tasks/:id` | Compatibility |
| GET | `/api/screens/user-settings` | Native |
| PUT | `/api/screens/user-settings` | Native |

Additional native routes: `/api/auth/config`, `/health/live`, `/health/ready`.

## Market readiness additions

| Method | Route | Implementation |
|---|---|---|
| GET | `/api/screens/market-readiness` | Native: shared manual phase/checklist |
| PUT | `/api/screens/market-readiness/:marketId` | Native: Admin/ET confirmation with revision/audit |

- Native GET/PUT `/api/screens/market-schedules`: published defaults, SQL overrides, audited edits, Overview authorization and Admin/ET or named editor permission.

Native account routes: `/api/auth/admin-login`, `/api/auth/admin-logout`, `/api/auth/admin-password`, `/api/admin/users` (+ edit/approve/delete), and `/api/screens/tasks/reference`. Company JWT authentication now resolves the approved account registry and ignores incoming privilege claims. Managed compatibility requests carry short-lived signed identities, preserving each actual user and scope.

Windows mode adds explicit same-origin POST `/api/auth/windows-login` through the IIS Windows scheme and POST `/api/auth/logout` for revocable local/Windows sessions. Data routes never accept raw Windows headers as a portal identity.

Node GET `/api/screens/access-control/database/connection` is bridged with the signed real user identity, requires super-admin authorization, refuses mock mode, and returns SQL-reported Windows identity from a read-only probe. Development-only Authentication Mode=Local supports desktop SQL testing without demo logins.

LDAPS mode adds native POST `/api/auth/ldap-login`, with HTTPS/same-origin guards, LDAP v3 SSL bind on port 636, bounded AD SID lookup and existing account approval/session controls. AD passwords are not forwarded to Node or stored.
