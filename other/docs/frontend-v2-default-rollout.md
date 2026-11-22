# V2 default rollout

Every portal screen now uses the V2 shell and shared visual system at its normal URL for users with the existing screen permission. This includes Home, Orders and journey, Force Cancel, Monitoring and detail, all analysis reports, FIX Parser, routing and its subpages, broker/security/account reference screens, tasks, investigation, service screens, and all Access Control sections. Links, filter query strings and rejection drilldowns stay on the normal URLs.

No special URL or super-admin account is needed for normal screens. Administrative sections retain their existing restrictions. The separate `/preview` routes keep their existing controlled access.

`VITE_FRONTEND_V2_DEFAULT` defaults to enabled when unset. Set it to `false` and rebuild the client to restore the earlier layouts. `VITE_ENABLE_FRONTEND_V2` controls only the separate preview routes.

Deploy by pulling the latest main branch, rebuilding the portal and restarting the existing host. A GitHub push does not update an already running local or Azure deployment automatically.

Shared typography, controls, primary/secondary action styles, filter grids, tabs, result panels, table headers, internal scrolling and responsive layouts are owned by `frontend/client/src/v2/workspace.css`. Existing page modules continue to own data, trading rules and workflows. Reusing these modules preserves backend contracts rather than duplicating them.

The V2 header's Workspace tools menu includes display density, saved views and investigation. Demo role switching remains in the user menu. Configuration review dialogs mount inside the V2 scope. Reference-load errors on Router, Brokers and Securities show a retry action instead of an indefinite skeleton.

Validation uses an isolated local demo API plus populated synthetic reference fixtures. The browser matrix visits 29 screen/subpage URLs at desktop and mobile widths, waits for initial data requests, checks page failures and document overflow, and exercises analysis tabs and reference recovery. It does not establish production SQL, LDAP, external monitoring connectivity or production-volume latency.

The previous page modules and CSS remain in the repository for behavioral compatibility and rollback. This rollout applies V2 presentation throughout the portal; further feature-module extraction can proceed independently.

## Validation recorded on November 13, 2026

- Production client build and TypeScript checks passed.
- Client lint passed with 14 existing Fast Refresh warnings.
- All 83 regression suites passed, including authentication, permissions, Force Cancel and monitoring checks.
- Chromium browser validation: 85 passed and 11 project-specific skips across desktop and mobile; 29 screen/subpage URLs covered.
- Screenshot review corrected an Access Control navigation layout clash; browser checks now constrain its height. Searchable-select spacing and reference-error recovery are also checked.
- Desktop and mobile screenshots are saved under `other/docs/screenshots/v2-all-*`, alongside refreshed Force Cancel and Monitoring captures.

These checks used demo data and synthetic reference fixtures. Live SQL/service-account access, LDAP and production data volumes were not available. The runner has no .NET SDK, so native .NET validation remains a deployment-environment check.
