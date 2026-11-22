# Portal feature inventory and preservation checklist

Reviewed 2026-10-21 against the current codebase, before this usability pass. This is an inventory of supported behavior, not a claim that production SQL or AD was exercised.

## Stack and execution

- React 18 / TypeScript, Vite 5, React Router 6 and TanStack Query. Route pages are lazy-loaded; ExcelJS handles spreadsheet exports.
- ASP.NET Core 10 is the public API, authentication boundary, static-file host and native preferences/selected Orders implementation. Unmigrated screen requests use the signed compatibility bridge to Express / TypeScript.
- SQL Server repositories use bound parameters and configured databases/views. Windows deployments support integrated SQL access and IIS/Windows or LDAPS identity; company sign-in uses JWT/PKCE. Screen roles, desk entitlements, account approval and NIN disclosure are separate controls.
- `npm run dev` launches native API :4000, compatibility service :4001 and Vite :5173 with a temporary shared signing key. `npm run dev:sql` selects configured SQL access. Never commit private environment files.
- `npm run build` builds native API + client; `npm run build --prefix backend/server` separately builds compatibility service. The Docker image contains native API + static UI; the compatibility service must be provisioned separately for bridged features.
- Compatibility JSON state uses queued atomic saves, previous-version and daily backups, checksum-verified offline restore and an optional private `PORTAL_DATA_DIR`. Existing native SQL/in-memory stores are preserved. See [storage operations](JSON_STORAGE.md).

## Screens and important flows

| Area | Existing features and flows to preserve |
| --- | --- |
| Home | Market phases/readiness, live operational status, schedules, dashboard links and freshness indicators. |
| DMA Orders | Source/date/time/market/broker/frontend/client/status filtering, dataset-wide quantities and sorting, paging, configurable export columns, NIN masking/reveal, order journey and evidence pinning. |
| Force-cancel preparation | Active orders whose executed quantity differs from quantity, filtered by B2B broker and enabled market; all-matching JSON arrays for market/frontend/client/both actions, full-dataset sorting, paging and identifier privacy. Copy/download plus administrator-configured, reviewed API POST with fresh eligibility checks, replay protection and per-order response/body downloads. See [guide](FORCE_CANCEL_PREPARATION.md). |
| DMA Trade Analysis | Historical ranges, currency conversion using configured/default SQL rate view, broker/market/security summaries and exports; avoid mixing currencies. |
| Broker & Client Analysis | Today-only default with a separate Historical screen and configurable historical source; buy/sell/net quantities, full-match concentration/activity insights and most-active-client drill-down; independent smooth client-profile drawer; Client/security/broker/detail tabs, complete-match KPIs, client profile drill-down, automatic full NIN for authorized users (masked for other users), all-results Excel/CSV and selected columns. View records may already be aggregated; record count is not trade count. |
| ATDL Trade Analysis | PostTrade execution details, broker/security/market/account/daily views, permission-based automatic account visibility, cached ISIN/Bloomberg and latest-FX enrichment, scoped filters/full-match KPIs, concentration/coverage/order-intensity insights, safe account-pair drill-down, verified-source buy/sell quantity support, exception visibility and selectable CSV/Excel exports. See [implementation](ATDL_TRADE_ANALYSIS.md). |
| Performance | Time/market/broker filters, latency distributions and Average latency breakdown; preserve measured timestamps and unavailable values. |
| Card Monitor | Per-card schedules, monitoring switches, automatic refresh, compact/full layouts, equal-size four-column desktop tiles, configurable columns/order, thresholds, rejections, acknowledgement, mute and notification deep links. Complete alert data remains prominent. |
| Service Monitoring / Manage Services | Category-aware service dashboard, approved Prometheus endpoints, per-service schedules, immediate first-zero critical incidents, reconnecting/unavailable states, shared acknowledgement, recovery history and opt-in browser/sound reminders. Administrator configuration and dry-run endpoint tests. See [guide](SERVICE_MONITORING.md). |
| FIX Parser | Local file parsing, message filtering, searchable Tag 115, LastShares across all filtered messages, pagination, order chains, two-leg latency and exports. |
| Inbound Router | Router selection, mappings, configuration details, related rules/B2B registrations, parameterized edits and exports. |
| Routing Rules | Preview/add, broker-derived identifier types, market selection/search, row editing, confirmed multi-delete, target-system rules and Saudi exclusion. DMA target 2 adds HandleInstruction 1; other targets add 2 and 3. Preserve existing database transactions and supported hub families. |
| B2B Brokers | Router registrations, identifier types, validated insert/update/delete and registration inspection. |
| B2Broker Workspace | Broker search/profile, connections, matching configuration, routing and limits. Administrator CRUD for connection overrides, market settings/behaviours, limits and broker FIX assignments; update the broker's market identifier code type. Confirmed writes, stale-edit protection and shared template preservation. See [maintenance](B2BROKER_MAINTENANCE.md). |
| Local Brokers | One default per market, replacement default in the same market, per-rule mapping insert/reassignment/delete; protect rows without B2B mappings as defined by the existing rules. |
| DMA Securities | Standalone DMA master data, identifier/market/currency/state/trading-control filters, paging, all identifier details and evidence pinning. |
| Clients & Account Codes | Batch lookup, reverse Client ID lookup, market/type disambiguation, duplicates, missing-code reporting and CSV. |
| Team Tasks | Ownership, priority, status, reminders and task-related follow-ups. |
| Investigation | Pinned evidence, notes, search and navigation back to source records. |
| Access Control | Approved users, immutable identity binding, role/screen permissions, revocation, schedules/settings and super-admin controls. |
| Shared workspace | Role-aware navigation, global search, saved views, investigation shortcut, freshness/retry, filter summaries, table controls and confirmation for database writes. Team Tasks operations, acknowledgements and personal saved views are exempt from the shared confirmation screen; server permissions/validation still apply. |

## Dataset boundaries

- Orders, analysis and newly corrected Securities sorting run before pagination in the backend. Global search deliberately returns a short result preview linking to the full screen.
- Routing and configuration screens expose loaded records; the existing routing result cap is retained and labelled. Narrow by broker/server criteria rather than silently treating a capped result as complete.
- Shared DataTable column filters operate on the rows provided by each screen. The toolbar distinguishes loaded rows from server sorting; it does not claim every table has a dataset-wide server filter.
- Generic exports explicitly say **Export loaded results**. Dedicated Orders and analysis exports retain their complete filtered-dataset behavior and selected-column options. No existing API route or export scope was removed.

## Verification reference

See [architecture/security review](PORTAL_ARCHITECTURE_SECURITY_REVIEW.md) for checks, fixed issues, dependency findings and remaining host validation. Regression suites cover trading rules, access boundaries, sorting and exports; fixture browser checks cover interactions without production writes.

- Access Control → APIs & integrations: administrator-managed OrderFIXMessages,
  RejectedOrders/count, the existing cancellation endpoint and service metrics settings.
- Current-day order expansion: lazy, SQL-authorized API FIX metadata and permission-aware
  expandable raw/parsed messages; executions and historical workflows remain available.
- Card Monitor → API monitoring: independent RejectedOrders count/detail card, 30-second
  foreground refresh, scoped details and separate API-reported vs verified counts.
  See [integration setup and limitations](PORTAL_API_INTEGRATIONS.md).

- Local BS identity references: end-client names through AccountCodes.AccountID;
  shared broker-parent lookup/search; read-only automatic IB and IB+adviser groups beside
  manual groups. Broker & Client view adviser mapping is skipped until raw codes exist.
  See [ET identity rules and deployment prerequisites](ET_IDENTITY_LOOKUPS.md).

- Applied desktop design: grouped navigation and scoped controls preserve Home; DMA
  flow lenses aggregate all returned matching records before paging/export, with
  source-safe adviser/account identities and explicit data quality. Session
  restoration gates initial screen queries. See [implementation details](ET_PORTAL_DESIGN_IMPLEMENTATION.md).
