# Portal usability, architecture and security review

Historical review record; dependency counts and hosting assumptions below are not a current release verdict. See [OpenShift security handoff](SECURITY_REVIEW_HANDOFF.md) for the current profile and required scan evidence.

Reviewed 2026-10-21. Scope: source inspection, focused changes, dependency audits, builds, regression/HTTP checks and fixture browser verification. This is not a penetration test or certification of production SQL, IIS, identity, TLS or infrastructure configuration. No database schema, trading rules, API route or authentication mechanism was replaced.

## Changes delivered

- Reusable labelled search with clear/Escape, retained input focus and contextual scope hints across Securities, broker/routing screens, Tasks, Investigation and compact monitoring. Empty results retain controls and offer recovery. Investigation distinguishes no matching evidence from an empty workspace.
- Shared tables retain headers/column filters on empty results, show sort scope, wrap long values with a safe expandable full-text view and stop row keyboard/click handlers swallowing nested controls. Existing selection, expansion and sort callbacks remain.
- Securities sorting now uses a backend allowlist before SQL OFFSET/FETCH, with stable SecurityID tie-breaking, validation and correct counts on empty later pages. Search still applies across matching securities; default ordering remains SecurityID ascending.
- Global search uses a native modal with keyboard focus containment/Escape, clear/close buttons, role-aware suggestions, a 250 ms debounce, date-aware Orders keys and identity/role/desk-scoped cache keys. Preview limits remain; the destination screen supplies full results.
- Scoped spacing, readable results, consistent search controls, visible keyboard focus, reduced-motion support, skip navigation and narrower-width layout improvements build on the existing visual system.
- Production compatibility deployments using gateway authentication now reject demo user enumeration/token issuance. Isolated explicit demo and local development behavior remain; the existing startup guard is unchanged.
- Native failure/readiness logs and SQL diagnostic scripts use bounded error categories instead of raw exceptions or database identity details. Native security/cache headers survive error-response clearing; responses add `Referrer-Policy: no-referrer`.
- Orders, FIX and account-code CSV text cells neutralize spreadsheet formula prefixes while retaining numeric negative values and CSV quote/newline handling. Other export protections remain.
- Compatible lockfile patches address critical `proxy-addr`, high `source-map-js` and the `tedious`/`sprintf-js` dependency path without forced framework majors.

Behavior changes were explained before implementation: dataset-wide Securities sorting, recovery controls, global-search request/cache behavior, bounded operational logging and blocking production gateway demo endpoints. All existing business writes still use their original repositories/transactions and confirmation rules.

## Architecture assessment

The staged native/compatibility architecture is a reasonable migration boundary; rewriting it during a UI pass would increase risk. The public native gateway validates identity and forwards signed context; compatibility routes enforce screen and desk permissions. Bound SQL values and allowlisted dynamic identifiers remain essential. Database writes use configured principals, so application authorization must be backed by least-privilege SQL grants.

The main maintainability costs are duplicated native/Node DTO and permission logic, several very large page components, and overlapping global CSS layers (`index.css`, `PortalReadability.css`, `WorkspaceModern.css` and page styles). Preserve contract tests while extracting these incrementally. No general rewrite was introduced here.

## Findings by severity

Severity reflects potential impact and required conditions, not a claim of a verified production exploit. Dependency counts include transitive and parent package entries, not distinct vulnerabilities.

### Critical

- **Fixed dependency advisory:** `proxy-addr` 2.0.7 → 2.0.8 (GHSA-jqcg-44mw-7w3h). Exploitability depends on proxy trust/IP-based decisions; patch applied regardless. No critical advisories remain in the npm audit snapshots.

### High

- **Fixed authentication boundary:** compatibility demo token issuance could remain available in a production gateway deployment. Production + configured gateway now rejects both `/api/auth/dev-login` and `/api/auth/users`. Regression tests verify production denial and retained development/isolated-demo flows. Keep the compatibility listener private; its existing loopback default is not a firewall policy.
- **Remaining, conditional deployment risk:** the container packages only native API/static assets; a separately hosted compatibility service is necessary for most SQL screens. Exposing it publicly or trusting identity headers without the bridge signature would undermine the intended boundary. Verify network isolation, bridge-secret separation/rotation and readiness in the actual environment. No public exposure was established by this review.
- **Remaining permission durability risk:** `backend/server/src/mockData/accessControl.ts` holds mutable role/screen permissions in memory. Administrative changes reset on restart and diverge across instances, potentially restoring broader defaults. Move these to durable versioned storage in a separate, migration-reviewed change; meanwhile revalidate permissions after restart and retain one authoritative service instance. Native account approval/revocation storage is separate and was not removed.
- **Remaining development dependencies:** client full audit has 1 high + 5 moderate package findings; server full audit has 9 high package findings in the ESLint/TypeScript lint dependency chain (`braces`, `micromatch`, `fast-glob`, `globby` and parents). Vite 5 advisories concern development backend/server/file access behavior; run it on loopback and never use it as the production host. Remediation requires coordinated major toolchain changes and compatibility testing; no forced major upgrades were made.
- **Fixed dependency advisory:** `source-map-js` 1.2.1 → 1.2.2 removes the high source-map processing advisory (GHSA-68fv-2mgg-jv7q).

### Medium

- **Fixed log disclosure paths:** native API/readiness exception logging and SQL connection diagnostic scripts could expose host/database/query context. These paths now log bounded categories and correlation IDs where applicable. Broader host/runtime logging configuration still needs operational review; do not enable sensitive SQL tracing in production.
- **Fixed export risk:** untrusted formula-like strings could be interpreted by spreadsheet programs in several CSV exports. Shared helpers now quote/escape and prefix textual formula cells; tests cover whitespace prefixes, quotes, CR/LF and numeric negatives.
- **Remaining client production advisories:** 4 moderate package entries (`react-router`, `react-router-dom`, `exceljs`, `uuid`). Router advisories include redirect/backslash and SSR deserialization paths; this app uses client rendering and existing saved-link validation rejects backslashes and unsafe paths. ExcelJS currently calls UUID v4 in its conditional-formatting implementation, whereas the UUID advisory identifies v3/v5/v6 bounds. These reduce observed exposure but do not replace a supported dependency upgrade and re-audit.
- **Remaining reliability/scale constraint:** monitoring/tasks use process state and local persistence; scheduled checks run in-process. Multi-instance execution can duplicate checks or diverge data without distributed coordination and shared storage. `other/deploy/openshift.yaml` currently specifies one replica. Verify persistent storage/backup and graceful restart behavior before scaling.
- **Remaining performance constraint:** broad historical analysis can materialize many reporting rows and ExcelJS produces a large lazy export chunk (~939 kB minified). Existing date limits/caps remain; benchmark real view indexes, query plans, timeouts and export memory on production-size data. Do not invent totals or silently truncate results.
- **Remaining host controls:** verify HTTPS termination, trusted forwarded headers, Windows SQL driver/runtime, integrated identity grants, LDAPS trust/revocation, session/signing key persistence and secret injection. A UI test cannot establish these. SQL write flags and existing authorized behavior were preserved; scope the SQL principal to required objects/actions.

### Low

- **Fixed usability defects:** page-only Securities sorting, disappearing shared empty tables, ambiguous Investigation empty state, per-keystroke global requests and nested row keyboard interference.
- **Remaining maintainability debt:** large pages, duplicate native/compatibility contracts and cumulative CSS overrides. Prefer small component extraction and scoped style consolidation backed by existing tests.
- Lint retains 11 existing React hook/fast-refresh warnings; no lint errors. Build retains the lazy ExcelJS chunk-size warning.

## Dependency evidence

After compatible fixes:

| Check | Result |
| --- | --- |
| Client `npm audit` | 6 package entries: 1 high, 5 moderate; no critical |
| Client `npm audit --omit=dev` | 4 moderate; no high/critical |
| Server `npm audit` | 9 high, all development tooling; no critical |
| Server `npm audit --omit=dev` | 0 |
| .NET `dotnet list ... package --vulnerable --include-transitive` | No vulnerable packages reported by configured NuGet source |

Advisories change over time. Audit counts are not a guarantee of absence of vulnerabilities. No private configuration or secret values are included here.

## Validation

- Native API Release build and React/TypeScript production build pass; separate compatibility TypeScript build passes.
- All **42 Node regression suites** pass, including new empty-table/search/CSV/full-dataset SQL sorting checks and production gateway demo-boundary checks.
- Native test runner, native HTTP and compatibility bridge HTTP tests pass: identity/revocation, roles, settings isolation, tampering, sort injection, date guards, shared schedules, error headers and bridged behavior.
- Client/server lint passes with 11 pre-existing client warnings and no errors.
- Chromium fixture checks cover persisted compact card configuration, Orders full-match quantities/selected exports, local default replacement/mappings, confirmed routing bulk deletion, searchable markets, FIX Tag 115/all-page LastShares and analysis full exports/NIN masking. Shared usability checks verify empty-search recovery, clear/Escape/focus, server sort parameters, nested row keyboard actions, modal focus/Escape and debounced requests. All 17 screens render at 1440, 1100 and 780 pixels without document overflow or JavaScript errors using valid mock APIs; this does not prove all SQL screens work against the production schema.
- Docker packaging was attempted but the Microsoft base-image registry returned HTTP 403 before build steps ran. The image build remains unverified; application builds passed independently. No security workaround or alternate untrusted base image was introduced.
- Live SQL mutations, AD/LDAPS binds, IIS browser sign-in, production volume/performance and deployment were not run from this environment.

See [feature inventory](PORTAL_FEATURE_INVENTORY.md) for preserved screen and business-rule scope. Review/publish the branch through the normal repository process; this work does not deploy production changes.
