# Custom API cards in Card Monitor

In **Access Control → APIs & integrations → Custom monitoring API cards**, select **Add API card**. Enter a title, the reporting API's GET endpoint, an optional `PORTAL_API_TOKEN_*` server environment-variable name and a refresh interval from 30 to 3,600 seconds. Enable and save the card. Edit a saved card to disable it or change its settings. Up to 30 cards are supported.

Enabled cards appear beside RejectedOrders in **Card Monitor**. Each displays a count, last successful check time, manual refresh and searchable, paginated details. Unavailable APIs show an error instead of a healthy zero. A numeric count has no detail rows.

Supported responses:

```json
7
```

```json
[{"market":"EGX","Bloomberg":"COMI EY","status":"Check required"}]
```

```json
{"data":[{"market":"EGX","count":7}]}
```

For array responses the count is the number of returned rows. Rows must contain scalar JSON fields (strings, finite numbers, booleans or null); nested objects are rejected. Limits: 5,000 rows, 50 fields per row, 5 MB HTTP response. No partial result is shown. Responses are rendered as text.

Custom cards are administrator-only because generic API data cannot inherit the existing DMA order/desk masking rules. RejectedOrders retains its existing scoped visibility. Only administrators with Access Control permission can manage endpoints; viewing custom cards additionally requires Card Monitor access. Endpoints and token references are omitted from the monitoring card list.

The existing read-API transport applies: allowlisted hosts when `PORTAL_API_ALLOWED_HOSTS` is configured, DNS/IP validation, verified TLS, no redirects, timeout and concurrency limits. Credentials remain in server environment variables. Custom cards perform GET requests only.

Settings use the existing private JSON store and backup handling, in `api-monitor-cards.json`; optionally override with `API_MONITOR_CARDS_STATE_FILE`. Concurrent edits use revision checks. No schema changes are required.

Polling runs while Card Monitor is open, with background-tab polling disabled. These cards do not enter the database-card scheduler, alert inbox or sound/desktop notification system. No endpoint is preconfigured and no external reporting API was called during tests.
