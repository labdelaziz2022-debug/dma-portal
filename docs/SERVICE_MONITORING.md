# Service monitoring and categories

Implemented screens: **Service Monitoring** (`/service-monitoring`) and administrator-only **Manage Services** (`/service-management`). Existing SQL cards and alerts remain separate. Deploy the updated compatibility backend and built frontend together; the native gateway continues forwarding these authenticated routes.

## One-time backend configuration

The compatibility backend owns HTTP polling and persistent state. It needs network/DNS/TLS access to the monitored hosts. No service URLs or example records are preloaded.

```dotenv
# Exact approved hostnames, comma separated; no wildcard domains.
SERVICE_MONITOR_ALLOWED_HOSTS=fds.internal,blp.internal,ror.internal
# Recommended private persistent directory with appropriate service-account ACLs.
SERVICE_MONITOR_STATE_FILE=C:\PortalData\service-monitor.json
# Optional: inject dedicated bearer tokens through your normal secret mechanism.
# SERVICE_MONITOR_TOKEN_FDS=<secret injected by deployment>
```

The default file is `data/service-monitor.json` relative to the backend working directory. Keep it outside static/public/wwwroot/dist directories and outside ephemeral container storage. Default state files/temporary files are git-ignored. One backend process owns polling/state; do not deploy independent writers to a shared file. There is no production deployment target/access configured in this workspace.

## Manage services in the portal

Administrators can add, edit, pause and delete services with revision/conflict protection. Changes run directly without confirmation popups. Server-side authorization, validation, revisions and audit controls remain enforced. Service Monitoring is read-only; administration and shared acknowledgement are in Manage Services.

Configure name, category, HTTP(S) endpoint URL, format, optional metric name, optional JSON label selectors, check interval (5–3600 seconds), reminder interval (15–3600 seconds), selected days, IANA timezone (default Africa/Cairo), active hours or 24-hour monitoring, browser notifications and sound.

- Type a category to create it, or choose an existing category. Reassigning a service changes its category. Empty categories disappear automatically; there is no separate category database to maintain.
- **Test endpoint** validates the endpoint and a unique matching sample, returning its value/status without saving or creating an incident. At most two tests run concurrently.
- Where bearer authentication is needed, enter only the dedicated `SERVICE_MONITOR_TOKEN_*` environment-variable reference. Never enter a token/password into the URL or label selectors. Bearer credentials require HTTPS.
- Metrics with multiple labelled series require selectors that identify exactly one sample. No implicit averaging or arbitrary series selection occurs.
- `ConnectionStatus` is normally appropriate for live connectivity. `ConnectedDuringSession` may mean connected at some earlier time; confirm metric semantics with the service owner. The metric name remains configurable.

## Status and alert rules

| Result | Display / behavior |
| --- | --- |
| `1` | Green connected. Clears the active incident. |
| `0.5` | Yellow reconnecting warning. Opens a warning incident. |
| `0` | Red disconnected; opens a critical incident on the **first observed zero**. No grace delay or consecutive-check requirement. |
| Timeout, HTTP failure, invalid/missing/ambiguous sample | Monitoring unavailable, distinct from confirmed disconnection. Never displayed as connected. |
| Outside selected monitoring hours/days | Inactive; checks/incident notifications suppressed. |
| Disabled service | Paused; no checks. |

Detection latency is the configured backend check interval plus request time and the dashboard's 5-second synchronization interval. “Immediate” means no additional delay once a disconnected sample is observed, not instantaneous push detection between polls. Endpoint requests and DNS are separately bounded by 5 seconds; HTTP responses are limited to 2 MB. Up to four background checks run concurrently, preferring oldest/unpolled services. Slow/unavailable services cannot create overlapping per-service requests. Overdue cached values are visibly marked unavailable. In-flight results are discarded after config edits/deletion. State-write failures immediately mark affected checks unavailable and show a portal warning; retries back off for at least 15 seconds instead of flooding logs or retaining a misleading green state.

The portal-wide red banner remains visible across screens while any service is disconnected. Unacknowledged critical alerts pulse unless reduced motion is preferred. Acknowledgement is shared, stamped by the authenticated actor and persisted; it stops reminders for that incident/state without making the service green. A new unhealthy state is a new incident and requires acknowledgement. Recovery records a status change and sends a recovery notification to opted-in open clients.

Sound/browser notification opt-in is stored per user in that browser. Service settings still control whether sound/notifications are enabled. Browser permission and, where required, a user interaction are necessary. Keep the portal open; this implementation does not deliver email/SMS/Slack or background push after the browser closes. Reminders are generated by open clients at the per-service interval; multiple open tabs/devices may each notify. Each sync limits desktop notifications to five and uses one combined sound. Visual alerts do not depend on notification permission. Notifications deep-link to the affected service.

## Dashboard and history

Search by name/category; filter by category and status; group cards by category. Counts reflect matching services. Cards show status/value, time in state, check timing, active hours, acknowledgement and recent changes. Search remains available on empty results. History shows the latest 100 matching entries from the 200 most recent events; the file retains up to 2,000 status transitions, including deleted-service history. This is transition history, not a high-resolution Prometheus time-series database. Incident acknowledgements survive backend restarts; stale restored statuses are not presented as current healthy checks.

## Endpoint and permission boundaries

- API authentication and screen permission checks precede service operations; management/test additionally requires administrator/super-admin status. Viewers receive status/history/configuration needed for display, not URLs, metric selectors or credential references.
- Hosts require explicit backend approval. Loopback, link-local, metadata, unspecified and multicast IP ranges are blocked, including mapped IPv6 forms. DNS answers are checked, then one IP is pinned for the request while retaining the original TLS hostname verification.
- No redirects, client-cookie forwarding, inherited proxy configuration or arbitrary credential/header forwarding. TLS validation stays enabled. Credentials are read only from dedicated references, never returned to clients or included in history/log messages. Unavailable errors are bounded generic messages.
- Changing approved hosts takes effect on subsequent network requests. Existing config can still be inspected after removing a host from approval. No wildcard or app-editable arbitrary-host bypass is provided.
- State uses the project's atomic JSON writer and serialized updates. Invalid nonempty files fail closed; restore/repair from a valid backup rather than overwriting live state. Protect the folder and back it up.

## Validation

Backend tests cover Prometheus selection, categories, URL/DNS/TLS guards, secret handling, dry-run tests, permissions, optimistic revisions, immediate first-check outage, reconnection/recovery, shared acknowledgement, stale checks, restart persistence, overnight schedules, bounded/fair polling and stale in-flight result rejection. Browser fixtures exercise actual API routes with synthetic readings, categories, reviewed CRUD, cards, filters, history, recovery, deep links and responsive layouts. Live corporate service endpoints, certificates, production filesystem permissions and deployment still require host validation.


## Session JSON APIs

In **Manage Services**, choose **Session JSON API** as the endpoint format. Existing services continue to use Prometheus unless changed. Supply the endpoint URL and leave the credential reference blank for an API without authentication. Its exact host must still be approved in `SERVICE_MONITOR_ALLOWED_HOSTS`; OpenShift egress must permit the destination.

The response must be a JSON array. Only rows with boolean `isSessionTime: true` participate in connection alerts:

| Session time | State | Result |
| --- | --- | --- |
| false | any | Outside session; no connection alert |
| true | 0 | Disconnected alert |
| true | 0.5 | Reconnecting alert |
| true | 1 | Connected |

With selectors `{}`, all sessions participate. The worst active state determines the service status: 0 before 0.5 before 1. If every selected session is outside session time, no incident remains active. `isUsingSchedule` does not override `isSessionTime`. Optional exact selectors may use `key`, `sender`, and `target`, for example `{"key":"Market","sender":"208","target":"ADX"}`. Use separate managed services when independent per-session incidents are wanted.

Missing matches, empty arrays, malformed flags, unsupported active states, transport failures or invalid JSON produce a **Monitoring unavailable** incident rather than a false healthy result. These are monitoring failures, separate from the connection-alert rule. Existing time windows, acknowledgement, sound/notification settings, request bounds and refresh controls still apply. Outside-session checks also respect the configured refresh interval.

New services default to **Auto-detect JSON / metrics**. JSON arrays are also detected for existing metric configurations, so returning the session array does not require changing a working endpoint URL. Explicit JSON mode remains available. Invalid session data and unmatched selectors now produce a specific Test endpoint error.

For OpenShift, set `serviceMonitorAllowedHosts` in the deployment inventory to the endpoint's exact hostname/IP and add its destination IP/CIDR and port to `egress`. Re-render and roll out the deployment. The portal does not bypass host approval, TLS validation or network policy. Leave the credential reference blank for this unauthenticated API.

## Approve an API directly in the portal

The super administrator can paste the Endpoint URL in Manage Services and choose **Approve this endpoint**, review it, then **Test endpoint** and **Save service**. No environment-variable edit or backend restart is required to add an endpoint after this feature is deployed. Approvals are exact normalized URLs: scheme, hostname, port and path. Another path or port is not automatically approved.

Portal approvals are stored atomically in the private service-monitor state file, with actor, time and revision. They survive restart. The collapsed **Approved API endpoints** list allows the super administrator to revoke an approval. Ordinary administrators may use an approved endpoint but cannot approve/revoke destinations. The server uses only stored approvals, never approval flags supplied with a test or save request.

Existing deployment host approvals continue to work. Revoking a portal approval removes that approval; it does not override a separately approved environment host. DNS pinning, blocked loopback/link-local/metadata addresses, TLS checks, redirect rejection, credential restrictions, response limits and deadlines remain enforced. OpenShift egress/firewall reachability still applies and cannot be changed by the portal. Revocation is rechecked before publishing an in-flight probe result.


## Individual session monitors and custom translations

Session arrays now produce one monitor per `(API, key, sender, target)`. Its visible name is **sender → target**, with the API name/key shown for context. The session-time flag, schedule flag, raw state, translated state/type names, raw type, sequence numbers and last-check age remain visible. An API is fetched once per interval; its sessions have independent incidents/history and stable IDs even when row order changes. Missing previously observed sessions appear unavailable rather than disappearing silently.

In Manage Services: **Test endpoint → State & type names and alerts → Import observed codes**. Edit each state name and choose its behavior (connected, disconnected, reconnecting, inactive or monitoring unavailable). Type codes have editable names and do not change health. Test again and save. For example, state `4` can be called “Logged on” with connected behavior **if that matches the service's definition**. The portal does not infer enum meanings. Unmapped active states show unavailable until configured. Defaults remain state 0 disconnected, 0.5 reconnecting, 1 connected. `isSessionTime: false` suppresses connection alerts regardless of raw state or translation.

State/type translations persist per API. Limits are 64 state translations, 64 type names, 500 selected sessions per API and 4,000 persisted session monitors overall; oversized or ambiguous results are rejected, not truncated. Selecting narrower key/sender/target filters avoids these limits.

All API editors, including the existing FIX/rejection/cancellation/card API integrations, are located in Manage Services. The former Access Control integration entry links to that screen. Service Monitoring and its global service banner provide viewing only; service acknowledgement requires administrator access to Manage Services. Browser sound/notification preferences remain personal controls.

Portal confirmation popups and the old unsaved-schedule confirmation were removed at the user's request. Inline editors, order details and data dialogs remain usable. Force Cancel still requires its existing eligible preview, exact reviewed membership, attempt/replay checks, permission checks and enabled submission gate; removing an extra browser popup does not remove these server controls.
