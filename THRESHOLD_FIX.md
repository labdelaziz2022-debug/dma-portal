# Card threshold fix — 9 October 2026

Thresholds now control both notifications and red flashing, as requested.

- Threshold is the minimum actionable result-row count, not minutes or just the number of newly added rows.
- Below threshold: no new alert is emitted, no red flashing, no desktop notification or sound. The table still shows its rows and the card says Below threshold.
- At/above threshold: newly detected rows trigger alerts. The first query after import still establishes a silent baseline.
- Star rules respect the threshold. Once it is met, Star rules still override mute and retain their special sound/style.
- Raising a threshold suppresses existing pending alerts immediately after the browser fetches the saved configuration/events; lowering it can reveal those unacknowledged alerts again. Suppression does not delete or acknowledge history.
- Zero permits alerts for nonempty actionable results; an empty result never triggers an alert.
- Values must be whole numbers from 0 to 1,000,000. Actionable rows exclude muted combinations except Star matches and rows excluded by notification filters.

For example, threshold 3 stays quiet at 1 or 2 actionable rows and permits new-row alerts from 3 rows onward. If the query is capped below the threshold, increase the card's maximum rows or choose a reachable threshold.

## Apply to an existing local installation

Stop the client/server terminals. Copy these files from this ZIP over the same files in your project:

- backend/server/src/lib/monitoringService.ts
- frontend/client/src/api/types.ts
- frontend/client/src/context/MonitoringAlertsContext.tsx
- frontend/client/src/components/MonitoringAdminPanel.tsx
- frontend/client/src/pages/MonitoringPage.tsx

Keep your existing backend/server/data and .env files. No dependency install or database change is needed for this patch. Restart `npm.cmd run dev` separately in server and client, then refresh the browser. Save your threshold through Access Control → Cards & alerts → Save card.

If using compiled files, run `npm.cmd run build` from the project root first, then use your existing startup commands. Updated builds are also included in the full package.

Verification: both builds and all 11 regression suites pass. Backend coverage includes threshold boundaries, live edits, falling counts, Star behavior and zero. A rendered React-provider check verifies suppressed alerts disappear from pending counts and reappear when eligible. Lint has zero errors and the existing ten frontend Fast Refresh warnings. Live SQL and browser audio were not exercised for this update. Nothing was deployed.
