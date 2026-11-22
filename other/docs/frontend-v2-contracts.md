# Frontend v2 preservation contracts

This document defines the compatibility boundary for replacing the EFG ET Portal frontend. The new interface may replace the visual system, shell, pages, state composition and frontend component architecture. It must preserve the API, authentication, authorization, disclosure, mutation and deployment behavior documented here.

The production entry point remains the ASP.NET Core API. The Node service remains a compatibility backend for routes that have not completed native migration. Browser code must call `/api/...` through the ASP.NET entry point and must never call the compatibility service directly.

## HTTP client contract

The existing typed modules under `frontend/client/src/api` are the initial migration boundary. A replacement client must preserve these behaviors:

- Use same-origin `/api` URLs by default. `VITE_API_BASE_URL` remains an optional deployment override.
- Send the current bearer token in `Authorization: Bearer ...`.
- Store current sessions in `sessionStorage` under `dma-portal.token`. Reading an older local-storage token remains supported during migration.
- On a `401`, clear the current token, emit `dma-portal.session-expired`, clear identity-dependent query state and return to authentication.
- Support caller abort signals and the configured request timeout. The current default is 180 seconds through `VITE_REQUEST_TIMEOUT_MS`.
- Omit empty, `null` and `undefined` query parameters and encode all remaining values with `URLSearchParams`.
- Parse API errors from `{ "error": "..." }`. Native errors may also contain `requestId`.
- Read raw CSV exports as text and parse `X-Warnings` as a pipe-separated warning list.
- Never log authorization tokens, passwords, SQL details, raw restricted account values or configured endpoint credentials.

The standard JSON envelope remains:

```ts
interface ApiResponse<T> {
  data: T[];
  lastUpdatedUtc: string;
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
  appliedScope: Record<string, unknown>;
  warnings: string[];
}
```

Some endpoints intentionally return specialized response shapes, including monitoring API reports, Force Cancel configuration/results, portal API configuration and user administration. The new frontend must use the existing TypeScript contracts or replace them with contract-tested equivalents before migrating those screens.

## Authentication contract

All currently configured authentication modes must remain supported:

- Development-only demo sessions.
- Company OIDC authorization code with PKCE and runtime public configuration. No browser client secret is permitted.
- Windows/IIS authentication.
- LDAPS credential login.
- Local super-administrator login and password rotation.

The frontend must preserve `/api/auth/config`, `/api/auth/me`, `/api/auth/logout`, `/api/auth/admin-login` and the enabled mode-specific login endpoints. These special request headers remain part of the transport validation boundary:

- `X-DMA-Ldap-Login: 1`
- `X-DMA-Windows-Login: 1`
- `X-DMA-Admin-Login: 1`

Production identity claims remain `sub`, `email`, `name`, `role`, repeated `desk` claims and optional `canRevealNin`. Valid roles are `admin`, `et_member` and `brokerage_support`. Super-administrator status is a separate server-owned property.

## Authorization and disclosure contract

Client navigation and hidden controls are convenience behavior only. The server remains authoritative and must evaluate permission before any database query or external API request.

The stable screen keys are:

- `overview`
- `orders`
- `analysis`
- `broker-client-analysis`
- `atdl-analysis`
- `performance`
- `monitoring`
- `service-monitoring`
- `service-management`
- `tasks`
- `investigation`
- `codes`
- `fix-parser`
- `router`
- `b2broker`
- `local-brokers`
- `securities`
- `business-logic`
- `access-control`

The replacement must preserve these server-enforced data boundaries:

- Saudi IB12 flow means International Broker 12 in KSA market 14. It is visible only to users with the `saudi` desk.
- NIN and account identifiers are masked by default. Full disclosure requires `canRevealNin` and retains the current PII-free audit behavior.
- `appliedScope` and warnings remain visible to the operator where they affect the meaning or completeness of results.
- Raw FIX values are controlled by `rawFixAvailable`. Restricted values must not be reconstructed, cached, persisted or included in exports.
- Compatibility identities require an explicit approved production mapping. There is no privileged fallback identity.
- Configured API URLs may be visible only where allowed. Endpoint credentials and token environment values remain server-side.

## Functional API areas

Feature parity includes every existing route family:

- Authentication, directory approval and user administration.
- Overview, market metrics, schedules and readiness.
- Orders, scope/reference data, executions, complete-set sorting/filtering, CSV, FIX messages and Force Cancel.
- DMA analysis, NIN reports, Broker and Client Analysis, history and ATDL.
- Performance summaries, messages, raw results, references and exports.
- Monitoring cards, events, detail results, refresh, thresholds, Star/mute behavior, acknowledgements, imports and whitelist candidates.
- Rejected Orders API and configurable API-backed monitoring cards.
- Router messages, mappings and configuration.
- B2Broker, Local Brokers and Securities.
- Account-code search, coverage, duplicates and exports.
- Tasks, reminders and team references.
- Service monitoring and service management.
- Role matrix, client-list/broker groups, database probes, portal APIs and saved per-user settings.

Endpoint names, query semantics, date limits, full-result sorting, pagination, warning behavior and export scope must remain stable unless a backend contract migration is separately approved and tested.

## Mutation and review contract

The reviewed payload is the payload that may be sent. The new frontend must preserve the current change-review behavior:

- Insert, update, delete and Force Cancel actions require a review dialog before network dispatch, except for the established exemptions below.
- The review shows the affected area, record and safe before/after values.
- Passwords, passphrases, secrets, tokens, credentials, connection strings, SQL/query text and certificates are redacted.
- Cancellation, navigation, session expiry or a token change prevents dispatch.
- Reviews are serialized so two mutation confirmations cannot overlap.
- Existing exemptions remain limited to authentication, user preference drafts, task workflow, searches/exports, refreshes, tests and acknowledgements that are already exempt in `changeReview.ts`.

Server safeguards remain mandatory even when the UI hides or disables a control:

- Force Cancel requires Orders and Access Control permissions plus administrator or super-administrator status.
- Force Cancel posting respects `FORCE_CANCEL_POST_ENABLED`, protected broker 40333, exact reviewed-order revalidation, endpoint revisions, attempt uniqueness, concurrency/replay protection and no automatic retry. Unknown delivery outcomes remain unknown until externally reconciled.
- Routing, Local Broker and B2Broker maintenance require their functional screen plus Access Control and administrator status.
- SQL maintenance respects `SQL_UPDATES_ENABLED`, route-specific write switches and the existing frontend build switch for maintenance UI.
- Exact `before`/`after` values and record revisions remain concurrency controls where currently used.
- Service management is administrator-only and revision guarded.
- Monitoring administration retains revision and validation rules.
- Task deletion remains limited to the creator or an administrator.
- User administration and directory binding remain super-administrator controlled and revision guarded.
- Market readiness and schedule edits retain actor, permission, validation and revision checks.

## State and polling contract

- User settings are user-scoped. Saved filters, layouts, columns, refresh settings, views and investigation items must never leak between users.
- Stable reference data may be cached; identity- or entitlement-scoped data must include those dimensions in its cache key.
- Searches must cancel or ignore stale requests so older results cannot replace newer results.
- Background refresh must preserve the current visible result until a valid replacement arrives.
- Monitoring scheduler state, card baselines, event history, acknowledgements and operational JSON persistence remain owned by the compatibility service until their native migration is complete.
- Rejected Orders retains its three-second refresh contract and acknowledgement behavior.

## Deployment contract

Local complete operation remains three processes:

- ASP.NET Core at `127.0.0.1:4000`.
- Node compatibility service at `127.0.0.1:4001`.
- The development frontend at port `5173`, proxying `/api` to ASP.NET Core.

LAN development exposes only the frontend port. The two API ports remain loopback-only.

The production container builds static frontend assets into ASP.NET `wwwroot`. Production remains same-origin unless a separately configured CORS deployment is used. The frontend must remain compatible with non-root, read-only-container deployment and `/health/live`, `/health/ready` and `/api/health` probes.

Production continues to require:

- Company authentication with demo login disabled.
- A SQL-backed Portal configuration database.
- Read-only Reporting and Archive database principals.
- A limited Portal database principal for approved settings and audit operations.
- ASP.NET response protections: API `no-store`, `nosniff`, frame denial, no-referrer and the restrictive permissions policy.
- One owner for the compatibility scheduler. Do not horizontally scale that service until scheduling and persistence have been migrated.

There is an existing deployment inconsistency that frontend work must not conceal: `LegacyBridge.ValidateProductionTarget` requires a loopback production compatibility target, while the OpenShift example and some documentation describe a remote internal HTTPS compatibility service. DevOps/backend owners must resolve that contract before deployment.

## Migration gates

The old frontend may be removed only when every applicable gate is checked and evidenced in the pull request or release record.

### Contract and feature parity

- [ ] Every existing route and sub-route has a mapped v2 screen or an explicitly approved retirement.
- [ ] Existing API modules have been retained or replaced by contract-tested adapters.
- [ ] Standard and specialized response shapes are validated at runtime where malformed data could trigger an operational action.
- [ ] Today and Historical date/query semantics match the existing server contracts.
- [ ] Full-result sorting/filtering occurs before pagination wherever the current API supports it.
- [ ] CSV/Excel selected, visible and full-result export scopes match their labels.
- [ ] Empty, loading, partial, stale and error states remain distinguishable.

### Identity and authorization

- [ ] Demo, OIDC, Windows, LDAPS and super-admin authentication flows pass their applicable tests.
- [ ] A 401 clears session-scoped state and cannot leave prior-user data visible.
- [ ] Every screen has server-side permission tests for allowed and denied roles.
- [ ] User-, role-, desk- and disclosure-scoped caches cannot cross identities.
- [ ] Saudi IB12 exclusion passes across Orders, reports, exports, monitoring shortcuts and Force Cancel.
- [ ] NIN/account masking, reveal authorization and PII-free auditing pass.
- [ ] Restricted raw FIX never appears in DOM text, cache, download or clipboard actions.

### Mutations and operational safety

- [ ] Every non-exempt mutation shows the review for the exact frozen payload.
- [ ] Review redaction tests cover all secret field classes.
- [ ] Navigation, cancellation, token change and expiry prevent dispatch.
- [ ] Revision, before/after and stale-write conflicts are recoverable in the UI.
- [ ] Force Cancel active/all, single and selected flows pass preview, exact revalidation, replay, unknown-outcome and protected-broker tests.
- [ ] SQL maintenance remains hidden and server-disabled unless all existing enablement flags are active.
- [ ] Destructive controls retain role, screen and server-write checks.

### Performance, accessibility and resilience

- [ ] Representative data volumes pass initial-load, filter, sort, pagination, refresh and export budgets.
- [ ] No duplicate query, overlapping polling or stale-response regression remains on busy screens.
- [ ] Large tables and lists remain responsive through virtualization or bounded rendering.
- [ ] Keyboard navigation, focus restoration, dialogs, accessible names, contrast and reduced-motion behavior pass.
- [ ] Laptop, desktop and narrow viewport browser tests pass.
- [ ] Slow, failed, truncated and partially unavailable dependencies have recoverable UI states.

### Build and deployment

- [ ] Frontend production build, type check and lint pass with no new errors.
- [ ] ASP.NET build/native tests, bridge tests and the full Node regression suite pass.
- [ ] Playwright, Lighthouse, CodeQL and the container build pass in GitHub Actions.
- [ ] Same-origin static hosting and optional configured API base both pass.
- [ ] Local three-process, LAN and production-style container startup are validated.
- [ ] Live IdP, SQL, service account, certificate trust, compatibility service and Force Cancel endpoint smoke tests are recorded by the deployment owners.
- [ ] DevOps has resolved the compatibility-target deployment inconsistency.
- [ ] A rollback artifact and cutover procedure exist before deleting old frontend code.
