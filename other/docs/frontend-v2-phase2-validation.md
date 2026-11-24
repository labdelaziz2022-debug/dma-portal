# Frontend V2 phase 2 validation

> Historical validation of the retired preview. See the [current rollout](frontend-v2-default-rollout.md).

## Status

Phase 2 is an implementation candidate for the controlled V2 preview. It adds the Force Cancel and Card Monitor incident workflows to the V2 shell while the existing pages remain the behavior owners. It is not a production cutover and must pass the validation checklist below before promotion.

Production access to the preview routes is enabled only when `VITE_ENABLE_FRONTEND_V2=true` and remains restricted to authenticated super administrators by the existing V2 gate. Development keeps the route tree available for local validation, and the lazy V2 chunks may still be present in a production build even when route access is disabled.

## Preview routes

| Workflow | Preview route | Production reference |
|---|---|---|
| DMA Orders | `/preview/orders` | `/orders` |
| Force Cancel | `/preview/force-cancel` | `/force-cancel` |
| Card Monitor | `/preview/monitoring` | `/monitoring` |
| Monitoring detail | `/preview/monitoring/:cardId` | `/monitoring/:cardId` |

Navigation, global search, the alert bell, rejection-to-Orders links, monitoring-card links, and back links translate migrated destinations into the preview route tree. Unmigrated destinations continue to use their existing production routes.

## Implemented scope

### Force Cancel

- Uses the established `ForceCancelPage` and its existing API adapters, validation, response handling, and permission boundaries.
- Presents Batch, Single, and Selected modes in a denser V2 workspace without adding another mutation implementation.
- Keeps Active orders and All cancellable orders as explicit batch scopes.
- Keeps Single and Selected modes tied to the exact requested order IDs rather than silently changing them to the active-only batch scope.
- Gives the eligible-order preview the primary workspace area and keeps payload review and delivery status visible.
- Retains result details for succeeded, failed, and needs-review outcomes.

### Monitoring and rejected orders

- Uses the established monitoring providers and page behavior; the V2 adapter does not create a second query or timer.
- Displays the Rejected Orders API result as a first-class inline card with a table, rather than requiring a separate details action.
- Keeps rejection results newest first and exposes the established broker, Bloomberg/security, side, reason, time, age, quantity, price, account/client, detail, and Orders-navigation behavior where authorized.
- Uses a vertical, full-width card layout so tables have more room at laptop widths.
- Keeps monitoring search, severity/state filters, active filter chips, card controls, thresholds, acknowledgement, mute, and detail workflows.
- Keeps card detail and rejection drill-down navigation inside `/preview/monitoring` and `/preview/orders`.

## Preserved operational safeguards

The V2 pages are presentation adapters. The following safeguards remain owned by the existing behavior and server contracts and must not be duplicated or bypassed:

- Protected broker `40333` exclusion and server-enforced Saudi restrictions.
- Exact reviewed order IDs for Single and Selected Force Cancel modes.
- Complete eligible-set validation and safe failure when a preview would be partial.
- Fresh server-side revalidation immediately before dispatch.
- Endpoint revision checks, explicit review, replay prevention, concurrent-submission protection, and no automatic POST retry.
- Copy and download actions that never dispatch a cancellation.
- Backend-controlled POST availability and read-only/write-disabled behavior.
- Per-order/action delivery results and explicit uncertain-outcome handling.
- Existing authentication, screen permissions, desk scope, audit behavior, and sensitive-value restrictions.

## Polling ownership

- Rejected Orders API retains the shared three-second refresh used by the inline card, alert bell, visual/audio alarm, desktop notification, and rejection detail consumers.
- Monitoring cards and events retain their existing coordinated refresh behavior.
- V2 route adapters consume the existing providers; they do not mount another query provider or polling loop.
- Route changes must not increase the number of in-flight requests for a shared resource.
- Manual refresh must reuse or invalidate the owned query rather than run a parallel timer.
- The last valid result stays available during background refresh and a stale response must not replace a newer result.

## Validation checklist

Recorded on 12 November 2026: both frontend build modes and TypeScript passed; ESLint passed with 14 existing Fast Refresh warnings; all 83 legacy suites passed; Playwright passed 13 scenarios with 9 viewport-specific skips in 27.5 seconds; client and server dependency audits each reported zero vulnerabilities. Browser data was mocked, using system Chromium at desktop, 1024×768 laptop, and Pixel 7 widths. No cancellation was dispatched. The .NET build could not run because the SDK is absent from this runner.

Measured fixes: the rejection snapshot cache fell from 10 seconds to 3 seconds; loaded mobile Monitoring overflow fell from 53 pixels to 0. The browser verifies the refresh request count and retains one provider across client-side navigation. These are fixture measurements, not production SQL latency measurements.

Screenshots: [Force Cancel desktop](screenshots/force-cancel-v2-desktop.png), [Force Cancel mobile](screenshots/force-cancel-v2-mobile.png), [Monitoring desktop](screenshots/monitoring-v2-desktop.png), [Monitoring mobile](screenshots/monitoring-v2-mobile.png).

### Automated contracts

- [x] Production build with `VITE_ENABLE_FRONTEND_V2=true` passes.
- [x] Production build with the V2 flag disabled passes.
- [x] TypeScript type check passes.
- [x] ESLint passes with no new errors or warnings.
- [x] Dependency audit reports no known production or development vulnerabilities.
- [x] Complete legacy regression suite passes.
- [x] Existing Force Cancel protection, exact-selection, cascade, delivery, revision, replay, and HTTP tests pass.
- [x] Existing monitoring polling, threshold, restart, notification, compact-card, and rejection-routing tests pass.

### Browser workflows

- [x] `/preview/force-cancel?orderIds=101,102` submits an exact preview request containing only IDs `101,102`.
- [x] Batch Active and All requests retain distinct scope parameters.
- [x] Preview, filtering, copy, and download do not call the Force Cancel send endpoint.
- [x] A disabled backend POST state leaves the delivery action disabled.
- [x] The Rejected Orders API table appears inline without opening a dialog.
- [x] Rejected Orders API performs one shared refresh after three seconds and does not duplicate requests after route transitions.
- [x] Rejection rows appear newest first.
- [x] A rejection-to-Orders action carries the exact broker, security, and side into `/preview/orders`.
- [x] Monitoring detail opens under `/preview/monitoring/:cardId`, preserves event context, and returns to the preview inbox.
- [ ] Loading, refreshing, empty, partial, unavailable, stale, and error states remain distinguishable.
- [x] Desktop, laptop, and narrow viewports have no document-level horizontal overflow; result tables may scroll inside their own containers.
- [ ] Keyboard order, focus visibility, dialog naming/close behavior, table semantics, and reduced-motion behavior pass.

### Deployment smoke checks

- [ ] Validate LDAP/Windows/local super-admin sign-in with the deployed authentication configuration.
- [ ] Validate service-account SQL access without exposing its credentials to the browser or logs.
- [ ] Validate live Force Cancel endpoint configuration, revision reporting, and disabled/enabled state with a non-production destination first.
- [ ] Validate live Rejected Orders API authentication, three-second refresh, alarm preferences, acknowledgement, and recovery from a temporary failure.
- [ ] Validate monitoring card SQL/API sources, schedules, thresholds, detail queries, and acknowledgement modes.
- [ ] Run a 30-minute monitoring session and confirm bounded request count, listeners, timers, DOM nodes, and memory.

## Known preview limitations

- These routes still compose existing page modules and global providers. Phase 2 changes presentation and route continuity; it does not yet remove the legacy behavior modules or global CSS.
- The preview remains feature-flagged and super-admin-only. Role-by-role user acceptance is required before the preview gate changes.
- Unmigrated screens intentionally return to the production route tree.
- Native notification delivery, audio playback, and clipboard behavior depend on browser and operating-system permissions and require an interactive deployment smoke test.
- The cloud test environment does not provide the company SQL Server, LDAP/Windows identity services, service account, Force Cancel destination, or production monitoring APIs. Their connectivity, permissions, latency, and failover behavior cannot be established by mocked browser tests.
- Representative production-volume behavior, including rejection bursts and long monitoring sessions, remains an environment-dependent promotion gate.
- No destructive Force Cancel POST should be exercised by automated browser tests. Delivery behavior remains covered by backend/server/API contract tests and a separately approved non-production smoke procedure.

## Promotion rule

Phase 2 may be proposed for user acceptance only after every applicable automated and browser item is recorded as passed with the test conditions. Production routing must remain unchanged until the full parity contract, role/permission matrix, deployment smoke checks, rollback procedure, and business approval are complete.
