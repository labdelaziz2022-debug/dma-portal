# Frontend V2 phase 1 validation

> Historical validation of the retired preview. See the [current rollout](frontend-v2-default-rollout.md).

## Scope

Phase 1 introduces a controlled replacement shell and DMA Orders preview at `/preview/orders`. It runs inside the existing React/Vite application, uses the existing authentication, API, permissions, query, export, selection, execution, FIX and Force Cancel behavior, and leaves `/orders` available as the production reference.

The preview is compiled for local development or when `VITE_ENABLE_FRONTEND_V2=true`, and it is restricted to authenticated super administrators. It is not a production cutover.

## Browser test conditions

- Date: 11 November 2026.
- Browser: system Chromium, headless, production Vite preview.
- Data: deterministic synthetic response with 100 visible Orders and 3,842 matching Orders; all requests used the real frontend API adapters with Playwright route responses.
- Viewports: 1440 × 900 desktop, 1280 × 720 laptop and 412 × 915 narrow/mobile.
- Network/database: local mocked HTTP responses. These timings do not measure SQL Server, company network, LDAP or Windows authentication latency.

## Layout measurements

| Measure | Current `/orders` | V2 `/preview/orders` | Change |
|---|---:|---:|---:|
| Desktop table top, filters at default state | 965 px | 560 px | 405 px earlier (42%) |
| Desktop first data-row height | 142 px | 62 px | 80 px smaller (56%) |
| Open primary-filter height | 315 px | 212 px | 103 px smaller (33%) |
| Desktop table top with filters open | 965 px | 780 px | 185 px earlier (19%) |
| Laptop table top | Not re-baselined separately | 557 px in a 720 px viewport | Results visible without first scrolling |
| Mobile table top | Not re-baselined separately | 648 px in a 915 px viewport | Results visible without first scrolling |
| Document-level horizontal overflow | 0 px | 0 px at all tested widths | Passed |
| Full-screen detail workspace | 1440 × 900 | 1406 × 866 at desktop; 1246 × 686 at laptop | Passed |

The V2 table itself scrolls horizontally for its complete high-density column set. The page does not overflow horizontally.

Observed mocked time from navigation to the first visible result was 1,087 ms for the legacy desktop route and 1,360 ms for the first V2 desktop load in the final capture. V2 laptop and mobile runs were 1,055 ms and 1,232 ms after assets were cached. These are local browser smoke timings, not a production performance claim.

## Build measurements

- V2 shell: 9.08 kB JavaScript / 3.15 kB gzip; 10.79 kB CSS / 3.03 kB gzip.
- V2 Orders adapter: 0.27 kB JavaScript / 0.21 kB gzip; 12.77 kB CSS / 2.76 kB gzip.
- Existing Orders behavior chunk: 59.61 kB JavaScript / 14.75 kB gzip.
- Shared application entry: 354.85 kB JavaScript / 109.58 kB gzip.
- Global legacy CSS: 284.16 kB / 50.60 kB gzip.
- Font assets: Inter Variable Latin 48.25 kB and JetBrains Mono Variable Latin 40.40 kB. Duplicate static Inter weights were removed.
- Existing on-demand ExcelJS chunk: 929.38 kB / 256.38 kB gzip. Vite still reports it above the uncompressed 500 kB warning threshold.

The V2 route stays within its route budget. Global legacy CSS remains above the target and is a migration task rather than a Phase 1 pass.

## Validation results

- Production build with the V2 preview enabled: passed.
- TypeScript type check: passed.
- ESLint: passed with zero errors and 14 existing Fast Refresh organization warnings.
- npm dependency audit: passed with zero production or development vulnerabilities.
- Complete legacy regression run: 83 suites passed.
- Playwright: 8 passed across desktop and mobile; 4 viewport-specific contract workflows were intentionally skipped in the other project.
- B2B broker filtering: Today and Historical requests passed, including archive date boundaries.
- V2 B2B broker filtering: request propagation and active-filter recovery passed.
- Searchable B2B broker select: readable value padding, keyboard opening, accessible naming and shell-level popup layering passed.
- Controlled preview gate: a non-super-admin was redirected to `/orders`.
- Orders cache isolation: list, scope and execution query keys differ by authenticated user.
- Browser checks: no page errors, no document overflow, full-screen order detail opened at desktop and laptop widths.

## Screenshots

### Existing Orders baseline

![Existing Orders baseline](screenshots/orders-legacy-desktop.png)

### V2 table-first desktop

![V2 Orders desktop](screenshots/orders-v2-desktop.png)

### V2 filters open

![V2 Orders filters](screenshots/orders-v2-filters-desktop.png)

### V2 laptop

![V2 Orders laptop](screenshots/orders-v2-laptop.png)

### V2 narrow viewport

![V2 Orders mobile](screenshots/orders-v2-mobile.png)

## Promotion blockers and unverified environment checks

- V2 currently adapts the proven Orders page; it does not yet replace the legacy Orders behavior module. Other sidebar routes intentionally return to the legacy shell.
- The current client navigation uses a static default role matrix while the compatibility server can change its role matrix at runtime. The server remains authoritative, but dynamic client navigation parity must be completed before cutover.
- Global legacy CSS and the shared entry chunk still need reduction as routes migrate.
- Lighthouse currently audits the unauthenticated legacy entry route. The authenticated V2 preview needs a seeded-auth audit harness before cutover.
- The cloud environment had no company database, LDAPS, Windows integrated authentication, service account or production monitoring endpoints. Their live connectivity and performance were not verified here.
- SQL result latency, three-second rejection polling under a long live session, and representative production-scale memory behavior require the deployment environment and production-like datasets.

Phase 2 should migrate Force Cancel, Rejections and Monitoring into the V2 shell while retaining the same controlled preview gate and parity checklist.
