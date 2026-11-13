# V2 default rollout

The migrated Orders, Force Cancel, Monitoring and Monitoring Detail screens now use V2 at their normal URLs for every user who has the existing screen permission. Links, filter query strings and rejection drilldowns stay on the normal URLs. Other screens keep their current layout until their migration is complete.

No special URL or super-admin account is needed for the migrated production screens. The separate `/preview` routes keep their existing controlled access.

`VITE_FRONTEND_V2_DEFAULT` defaults to enabled when unset. Set it to `false` and rebuild the client to restore the earlier layouts. `VITE_ENABLE_FRONTEND_V2` controls only the separate preview routes.

Deploy by pulling the latest main branch, rebuilding the portal and restarting the existing host. A GitHub push does not update an already running local or Azure deployment automatically.

Validation: frontend production build, client lint (14 existing Fast Refresh warnings), V2 route contract and desktop/mobile Playwright. Existing server permissions and cancellation validation remain the behavior owners.
