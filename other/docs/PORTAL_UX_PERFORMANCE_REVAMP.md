# Portal UX and performance revamp

Review date: 9 November 2026. Test environment: local compatibility API with synthetic data, Vite development server, headless Chromium, 1440×900 for captures and 1366×768 for the laptop route audit. Timings are single-run development measurements and include module transformation, so they indicate direction rather than production latency.

## Findings and changes

- Orders hid its useful filters, closed them after submission, showed an additional filter row by default and rendered two empty states. The primary filter row now stays visible, **More filters** holds secondary fields, active values are removable chips, column filters start collapsed and the table owns the only empty state.
- Orders sorting remains server-driven and the UI states that it covers all matching results. Filter and sort changes reset to page one. React Query keys and abort signals continue to prevent an older response from replacing a newer search.
- Monitoring used small multi-column cards and hid rejection dimensions. Cards now stack in newest-first order by default, use the page width, show full tables, and expose broker, Bloomberg/security and buy/sell above the cards. Column preferences and threshold behavior remain intact.
- The Rejected Orders API dialog now filters broker, security and side independently, sorts newest first, parses FIX tag 54 when the API omits side and opens Orders with the exact broker/security/side combination. It deliberately omits the rejected order ID so later successful orders remain visible.
- Force Cancel keeps the protected broker, preview, revalidation and explicit submission flow. Its scope controls and review rail are denser and visible earlier.
- Shared typography, spacing, input, button, status, panel, table, empty and error states now use one final incident-workspace layer on every route.
- Monitoring card/event/API polling stops while the browser tab is hidden. Pending-event counts now use one event pass instead of filtering all events once per card.

## Measurements

| Check | Before | After |
|---|---:|---:|
| Orders full development navigation | 1,593 ms | 1,454 ms |
| Monitoring full development navigation | 2,201 ms | 2,100 ms |
| Force Cancel full development navigation | 1,317 ms | 1,442 ms |
| Orders page height with zero results | 1,454 px | 1,284 px |
| Force Cancel page height without SQL | 1,744 px | 1,666 px |
| Orders search request dispatch | Not captured | 121 ms |
| Hidden-tab monitoring polling | 3 queries continued | 0 queries scheduled |
| Laptop route overflow audit | Not captured | 22/22 routes passed |

The Force Cancel development navigation varied upward by 125 ms while its layout became shorter. Its failed live-reference request dominates this synthetic run; no API or query contract changed. Production SQL and network timings require measurement in the deployed company environment.

## Browser verification

- Every registered portal route was opened at 1366×768; none produced document or main-content horizontal overflow.
- Orders zero-result controls remained visible and editable. A new search produced one Orders request, carried the entered value and reset `page=1`.
- The Rejections-to-Orders flow was exercised with representative API rows. Broker `UX-908A4E7C`, Bloomberg `COMI EY` and Sell produced `/orders` filters for the same three dimensions and did not restrict the result to the rejected order ID.
- Desktop captures at 1440×900 are stored in `other/docs/screenshots/ux-revamp-2026-11-09`.

## Environment limits

The local API had no company SQL, Rejected Orders endpoint, LDAP or Force Cancel endpoint. Real query execution plans, realistic payload transfer, threshold edits against persisted cards and protected cancellation submission still require the Windows deployment environment. Native .NET tests could not run because this executor does not contain the .NET SDK; the frontend/client/server builds and all 80 compatibility regression suites passed.
