# DMA Portal — user guide

Application Support and trading operations · 9 October 2026

## What the portal does

DMA Portal helps operators review orders, investigate rejections, monitor configured query results, check broker/client/security information and track team follow-ups. It is a support/reporting workspace. A clear card or an acknowledged alert is not proof that an order executed successfully: verify order status and execution evidence.

The current version has an ASP.NET Core entry point and retains a compatibility backend for several screens. Available data depends on the environment. Local demo data is synthetic; imported monitoring cards and live reporting require the configured company database. The repository does not contain your operational card or task history.

## Sign in and navigate

1. Open the portal URL supplied by Application Support/IT. For a developer's local demo, use `http://localhost:5173`.
2. In a configured company environment, select company sign-in and complete your identity-provider login. In development only, select a demo user.
3. Confirm the displayed identity and role before investigating an issue.
4. Use the sidebar to open an available screen. Missing screens can reflect role restrictions.
5. Sign out when finished in a company environment. If your session expires, sign in again and retry the request.

Default roles are Admin, ET Member and Brokerage Support. Admin can access all configured screens. ET Member does not have Clients & Account Codes, B2Broker Workspace or Access Control by default. Brokerage Support does not have DMA Orders, Clients & Account Codes or Access Control by default. Actual access also depends on desk entitlements and the administrator's role matrix. NIN visibility requires the appropriate entitlement.

## Screen reference

| Screen | Typical use |
|---|---|
| Command Center | Review operational summaries and jump to relevant work |
| DMA Orders | Find orders by combination of filters and review status/executions |
| Clients & Account Codes | Search client/account information and review code coverage |
| Team Tasks | Assign work, track status and schedule follow-ups |
| Investigation | Pin evidence and prepare a handover brief |
| DMA Trade Analysis | Review trading reports and available drill-downs |
| DMA Performance | Review latency/performance reporting |
| Card Monitor | Review configured monitoring cards and new alerts |
| FIX Parser | Inspect pasted/imported FIX messages and tags |
| Inbound Router | Investigate available inbound routing data |
| B2Broker Workspace | Review B2Broker details and related information |
| Local Brokers | Check available local broker mappings |
| DMA Securities | Search available security/reference details |
| Access Control | Admin-only role permissions and client-list configuration |

## Find an order

1. Open **DMA Orders** and choose the live or historical source available for your investigation.
2. Set a date/time range, then narrow by market, B2Broker, security, account, side, order ID, status or rejection reason as needed.
3. For a combination investigation, apply all relevant filters together. For example: B2Broker + security + Buy + market. Broader searches can return unrelated orders.
4. Use the available text and numeric matching modes. Check whether a field is using contains, a list, exclusion or a numeric comparison before interpreting an empty result.
5. Sort a supported column. Sorting applies to the filtered result before pagination; go through pages without assuming the first page contains every matching order.
6. Open an order's journey/details to inspect status and execution evidence. Pin it to Investigation when useful.
7. Export using the screen's export controls if permitted. Native CSV export is capped at 5,000 rows; narrow a larger result before exporting.

The native Orders API limits a requested date range to seven days. Other compatibility screens can use their own limits; follow the validation message instead of assuming every screen has the same range. An absent Bloomberg code means no mapped value was returned, not that the security is invalid.

## Review cards and investigate a rejection

1. Open **Card Monitor**. The dashboard heading is **Alert Inbox**.
2. Use **Show** to select All cards, Alerts only, Clear only, Muted or Query errors. Use search/severity controls and rejection filters to narrow the view.
3. Filter the available rejection fields such as broker, market, security and side. Preview rows are shown newest first using the available row timestamps.
4. Open the card details and inspect the full rejection text and affected rows.
5. Follow the available Orders investigation link for the rejection combination. Confirm that market, broker, security, side and date/source are correct in the Orders screen.
6. Look for subsequent accepted orders and executions for that combination. Review individual journeys before deciding whether the issue is resolved.
7. Pin evidence and record an owner/next action in a task where further follow-up is needed.

If the query does not return a field, the portal cannot infer that missing value. Check the card's source query with the administrator.

## Columns and full text

Select **Edit columns** on the monitoring view. Show/hide fields, change display names and widths, and move fields into your preferred order. Use **Reset columns** to restore defaults. Text is presented with wrapping/full-value display; widen a field for easier reading.

Column choices are saved in this browser for the current user/view. They do not rename SQL columns or change the source query, and they are not automatically copied to another device. If browser storage is unavailable, changes may last only for the session.

## Thresholds, alerts and acknowledgement

| State/action | Meaning |
|---|---|
| Clear | No current actionable result on the card |
| Below threshold | Actionable result exists but does not reach the configured alert threshold |
| New values — acknowledge | Pending qualifying new alert values need review |
| Acknowledged / baseline | Current result remains, but no qualifying pending alert is shown |
| Query error | The query did not complete; do not treat this as a healthy result |
| Acknowledge | Record review of the alert; it does not resolve an exchange/client issue |
| Mute once / Mute today | Suppress applicable alert behavior for the selected mute period |
| Unmute | Remove the selected mute state |

Thresholds use the actionable result count after mute/whitelist filtering. For threshold **5**, counts below 5 do not trigger qualifying notifications or flashing; 5 or more can qualify when new matching values are detected. Threshold **0** still requires a nonempty actionable result. Editing a threshold can suppress pending historical alerts without deleting acknowledgement history.

**Star** rules override mute only after the numeric threshold is met. A Star label does not bypass the threshold. Acknowledgement can be shared or individual according to card configuration. Sound/desktop notifications depend on the selected mode, browser permissions and host environment; Windows background notification behavior requires the supported compatibility host.

## Configure cards — authorized administrators

1. Open the card administration/settings controls and select a card. Load/import configured records when required; imports need the live monitoring catalog.
2. Set a whole-number threshold, refresh interval, active window, severity and alert mode.
3. Configure visibility, monitoring status and shared/individual acknowledgement as appropriate.
4. For a broker/security/side combination, add each condition and save the combination. Conditions inside one group use **AND**; alternative groups provide separate combinations.
5. Choose standard or Star notification style, and configure mute/whitelist rules as required.
6. Save, refresh the card and verify the returned rows and threshold state.

Changing a displayed column is separate from editing a card query or alert rule. Refreshing the browser alone does not repair a failing SQL query. Existing Cards/threshold functions still run through the compatibility backend during this migration.

## Investigation and saved work

Use **Pin to investigation** or the available **+** evidence controls on supported items. In **Investigation**, filter evidence by type, open source records, remove individual pins or select **Clear case**. **Copy client-ready brief** / **Copy investigation brief** copies a handover to the clipboard; review its contents before sharing it.

Saved evidence links and available saved views belong to your user settings. Company settings require the configured Portal SQL database. Local development settings without that database are lost when the API restarts. Operator notes and the handover checkboxes are local to the open page and are not saved with the pinned evidence. Copy your brief before leaving the page.

## Team Tasks

1. Open **Team Tasks** and select **+ Add task**.
2. Enter a clear task title, details, assignee, priority and ETA if needed.
3. Choose the initial status: To do, In progress, Blocked or Done.
4. Optionally select an hourly/daily follow-up, a one-time follow-up after a number of hours, or a specific date/time. Choose one user or all team members.
5. Select **Create task**. Use **Edit** / **Save changes** to update it later.
6. Use Mine, status tabs, due-today/overdue views, assignee and priority filters to track work. Mark completed work Done.

Specific follow-up date/time uses your PC time as shown by the control. Follow-ups are portal reminders, not automatic email messages. Deletion is available to the task creator or administrator. Task durability and reminder processing currently depend on the compatibility service.

## Other workspaces

Use Clients & Account Codes for available client/code searches; check market and broker scope before treating an empty result as a missing setup. Review masked NINs according to your permission. Trade Analysis and Performance reports should be interpreted using the displayed source, period and units. FIX Parser is an investigation aid: compare parsed tags and timestamps with the original gateway/exchange evidence. Broker, security and router screens provide related checks, subject to the configured data source.

## Troubleshooting

| Symptom | Action |
|---|---|
| Session expired / 401 | Sign in again; retry the operation |
| Access denied / 403 | Confirm identity, role and desk; request access from your administrator |
| No matching orders | Check date/source, all active filters, matching modes and entitlement |
| Card below threshold | Compare actionable row count with threshold; check mute/whitelist rules |
| Card query error | Record card ID and error/time; ask support to check SQL/query availability |
| Screen unavailable / 503 | Ask support to check the compatibility service, database and migration mode |
| Vite ECONNREFUSED to port 4000 in development | Start the root `npm run dev` launcher; inspect API startup errors |
| Columns reset on another device | Column layout is browser-local; configure it on that device |
| Saved work disappears after local restart | Development settings can be volatile without Portal SQL |
| No sound/desktop notification | Check alert mode, threshold, mute state and notification permissions |

For an escalation, include the screen/card/order ID, selected date range/source, filters, timestamp/timezone, exact error, expected result and a screenshot or relevant FIX evidence. Share client identifiers only through approved internal channels.

Technical setup: [Project structure](PROJECT_STRUCTURE.md) and [README](../README.md).
