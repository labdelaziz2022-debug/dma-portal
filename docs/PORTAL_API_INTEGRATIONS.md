# Portal reporting APIs and central management

Open **Access Control → APIs & integrations**. This centralizes the configured
OrderFIXMessages, RejectedOrders, rejection-count and force-cancel endpoints, plus the
existing service-metrics manager. Existing Orders/Access Control/Manage Services screen
permissions still apply; only administrators can read or change integration settings.
Authentication and SQL reporting connections keep their existing configuration.

## Enter the actual Swagger operation

Supply the full operation URL, never `/swagger/index.html`. The new reporting APIs start
with empty URLs and disabled flags; no production endpoint or request contract was guessed.
Choose the GET/POST method shown by Swagger before enabling. Saving configuration requires
the existing review/confirmation dialog and does not call an upstream API.

For OrderFIXMessages, select where the numeric order ID is supplied:

- Query parameter: URL without a query string, with the exact parameter name (e.g. `OrderID`).
- URL path: exactly one `{orderId}` placeholder in the path.
- JSON body: POST, with the exact property name; the server sends `{ "<name>": 123 }`.

RejectedOrders expects the supplied JSON array schema (`dmaServiceMessageID`,
`rejectionFIXMessage`, `b2BBrokerCode`, `rejectionReason`, `accountCode`, `isinCode`,
`bloombergCode`, `ricCode`, `quantity`, `price`, `orderDateTime`). The count endpoint expects
a bare nonnegative JSON integer, e.g. `7`, not an object or a quoted string. POST list/count
requests have no parameters/body; this must match the actual Swagger operation. Arrays are
limited to 5,000 records and HTTP responses to 5 MB; incomplete data is not silently returned.

Optional bearer authentication uses a dedicated `PORTAL_API_TOKEN_*` environment-variable
**name**. Never paste a token into the form. Actual secrets stay on the server; HTTPS is
required for bearer credentials. Windows/browser cookies and portal credentials are never
forwarded. Additional authentication schemes require a confirmed contract before support
can be added.

## Orders and cards

Expanding an order retains the existing executions panel and adds FIX messages for the
current Cairo reporting day only. Historical and earlier live-day orders do not request the
API. The server independently verifies the current-day order in live SQL and the user's
Saudi/market scope before any upstream call. Messages are sorted chronologically, with
raw FIX and decoded tag names/values expandable. The live-filter debounce now skips
unchanged filters, so opening a row immediately after the list loads does not collapse
it; actual filter changes still close the old detail panel. Source timestamps are shown as supplied;
no undocumented source timezone is inferred. Raw FIX and client order IDs are withheld
without account-reveal permission. Order FIX requests share a five-second server cache;
SQL authorization is checked before every cache read.

Card Monitor has a separate **API monitoring** section with one RejectedOrders card. It
refreshes every 30 seconds while the screen is open. A details dialog searches all returned
records before 50-row pagination and keeps the search visible when no rows match. It does
not change SQL-card arrangement, notification rules, acknowledgements or the alert inbox.
The API card does not generate background/browser notifications or participate in database
card schedules; those existing behaviors remain attached to the database monitors.

Returned rejections are limited to today's verified, DMA-enabled orders. Order ID comes
from a unique numeric FIX tag 37; records without a verifiable ID are excluded. SQL checks
are batched using bound parameters. Account codes are masked and raw rejection FIX withheld
without reveal permission; known account values in reasons are masked too. Restricted
(non-Saudi) sessions do not fetch or expose the global count. For full scopes, the reported
count and verified returned-detail count remain separate. If the API reports 7 but returns
only 3 verified details, the UI shows that difference; missing details are not invented.
Count failures leave verified details available with a warning. Failures never show a
healthy zero in place of unavailable data.

## Private storage and outbound protection

Reporting settings use `portal-apis.json` under the private `PORTAL_DATA_DIR`, or the private
`PORTAL_API_STATE_FILE` override. The existing atomic JSON writes, revision checks and
rolling/daily backups apply. Force-cancel settings and service settings keep their existing
stores and permissions; central management does not copy or migrate them.

Optional `PORTAL_API_ALLOWED_HOSTS` restricts endpoints to exact hostnames. Even without
this extra restriction, only exact administrator-saved endpoints are called. URLs cannot
contain credentials, fragments or static query strings. Loopback, metadata, multicast and
link-local targets are blocked, including after DNS resolution. DNS is bounded to five
seconds; resolved addresses are validated and pinned, TLS hostname verification remains
on, and HTTP redirects/retries/proxy environment forwarding are absent. HTTP requests have
a 15-second deadline, four concurrent slots and at most 32 queued requests. Upstream error
bodies, FIX content and credentials are not written to logs or settings.

Live endpoint URLs, method/parameter/authentication details and production connectivity
still need to be supplied and verified by the operator. Development verification uses
fixture HTTP responses and SQL authorization stubs; no production API was called.
