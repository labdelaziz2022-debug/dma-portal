# Force-cancel preparation

Open **Force-cancel preparation** from the sidebar (`/force-cancel`). This page
uses existing DMA Orders screen permission and order scope. Configuring or posting
to the internal API additionally requires administrator/super-administrator status
and Access Control screen permission. Existing authentication remains enforced.

1. Choose **Batch orders** (hub → eligible brokers → markets) or **Single order** and enter one exact Order ID.
2. Select **To market (3)**, **To client (4)** or **Both (3, 4)**.
3. Find eligible orders, inspect their details and copy/download the JSON array.
4. Configure the endpoint only in **Access Control → APIs & integrations → Force-cancel API**. Return to Force Cancel and choose **Review and POST to API**.
   Confirm the saved configuration revision, scope, order IDs, actions and full count.
5. Inspect the HTTP status, per-order action results and raw response body.
   Use **Download response** to retain the exact body.

The source is the existing live Windows-authenticated DMA orders connection.
Eligibility follows the supplied query: order status name `Active`, selected
broker/market, and `ISNULL(SUM(LastShares),0) <> Quantity`. No order-date predicate
is added. This includes active overfilled orders because the supplied condition
is inequality, not “remaining quantity > 0.” SEDOL/type 2, ISIN/type 4, exchange
symbol/type 8 and Bloomberg/type 10 must all exist, matching the supplied inner joins.

Executions are aggregated once per order before security-code lookup. Multiple
identifiers therefore do not multiply execution quantities or payload entries.
Where multiple identifiers exist for a code type, the displayed value is the
lexical maximum, consistent with the existing Orders lookup convention. Results
default to market ascending, then Order ID descending.

Accounts follow the existing identifier disclosure entitlement. Users without
that entitlement receive masked account values and no raw original FIX message.
Non-Saudi sessions exclude market 14, consistent with live Orders SQL scoping.
Query values are bound SQL parameters; routes enforce session/screen permission
before repository access. There is no demo-data fallback.

## Payload contract and completeness

```json
[
  {
    "orderID": 23023020,
    "actions": [3, 4],
    "repeatPerformedActions": true
  }
]
```

One object is emitted for each unique matching order. Market-only uses `[3]`;
client-only uses `[4]`; both uses `[3,4]`. The payload contains no account/FIX data.
Order IDs must be safe JavaScript integers so a numeric API ID cannot be rounded.
Ambiguous/unsafe IDs cause failure rather than a partial payload.

The table pages by 50, but the JSON uses **all matching orders**. Sorting runs
across the entire returned dataset before paging. Copy and JSON download produce
the same complete array. More than 5,000 matches fails explicitly; the UI never
labels a truncated batch as complete. Larger batches need a defined API batch
workflow. Empty results keep all filters visible and disable copy/download.

Changing the draft broker or market clears the payload and disables exports until
the new scope is fetched. Fetch errors, refreshes and incomplete responses also
disable payload use. There is no automatic background refresh; this is a labelled
snapshot, not a guarantee of current trading state. Refresh before operational use.

## Manual API configuration and POST

Administrators enter the exact endpoint URL only in Access Control → APIs & integrations and save it through the
configuration review dialog. The outbound method is **POST** and the body is the
array above, with `Content-Type: application/json`. The frontend sends only scope,
mode, order IDs, the saved endpoint revision and a unique submission ID to the
portal; it cannot supply a different outbound URL or arbitrary action numbers.
The server generates the array itself, including `repeatPerformedActions: true`.

Authentication options are no authentication or a bearer credential named by a
`FORCE_CANCEL_TOKEN_*` environment variable. Enter the variable **name** in the
portal; keep the actual value in the compatibility server's protected environment.
Bearer authentication requires HTTPS. Portal cookies, session/gateway tokens,
Windows credentials and arbitrary headers are never forwarded. Integrated Windows
authentication and custom API-key header schemes are not implemented.

URL configuration is persisted in private `force-cancel-api.json` under
`PORTAL_DATA_DIR` (or the existing data default), with an optional
`FORCE_CANCEL_STATE_FILE` override. Existing JSON atomic writes/backups apply.
The saved administrator-reviewed endpoint is the only approved destination;
`FORCE_CANCEL_ALLOWED_HOSTS` can additionally restrict it to exact comma-separated
hostnames. Query strings, fragments, URL credentials, loopback, link-local,
multicast and metadata addresses are rejected. DNS answers are checked on every
POST and one validated IP is pinned while TLS verifies the original hostname.
Redirects and environment proxies are not followed. Install an approved corporate
CA for Node when needed; TLS verification is never disabled.

Set `FORCE_CANCEL_POST_ENABLED=false` to disable delivery while keeping preview,
copy and download. Posting is enabled by default but cannot happen until an
administrator saves a URL, loads eligible orders and explicitly confirms a POST.
No production URL or credential is shipped in source code.

## Eligibility, submission records and uncertainty

Immediately before posting, the server re-runs the scoped SQL eligibility query.
Its complete order-ID set must exactly match the reviewed preview. Changes reject
with 409 instead of silently sending fewer or additional orders. The API itself
still decides the action result; trading state can change after this check.

Before network dispatch, private JSON records the submission ID, trusted actor,
request hash, timestamp and dispatch state. Failure to persist this record prevents
posting. The latest 2,000 records block reuse of an ID across process restarts. Only
one POST is in progress per process. The final HTTP status/outcome is recorded when
possible; a final recording failure retains the dispatch record and warns the UI.
Request arrays, bearer values and raw response bodies are not stored in the ledger
or operational logs. Response bodies remain in the current browser view until
navigation/reload; download them if they need retaining.

Neither the HTTP client nor the UI mutation retries a POST. DNS is bounded to five
seconds and the HTTP request to 30 seconds, with a maximum response body of 2 MB.
A DNS/credential preflight failure is reported as not sent. A timeout, interrupted
connection or incomplete response after dispatch is **unknown**, not proof of
failure: the API may have processed the orders. Check its state before retrying.
One UI preview can be submitted only once; a new manual submission requires a
fresh order preview and another confirmation. Intentional repeats with a fresh ID
are possible because the requested action contract sets repeat to true.

These records prevent accidental same-ID replays in the retained window; they are
not a distributed exactly-once guarantee or an upstream idempotency contract.
Use one compatibility-server owner of the private JSON files. Restoring old ledger
backups can remove newer submission records, so verify API state after a restore.
No automatic recovery/resubmission of dispatching records occurs at startup.

## Response interpretation

The portal preserves the API's actual HTTP status, status message and complete
UTF-8 body, including non-2xx responses. Redirects are displayed rather than followed.
An HTTP 200 response does **not** establish per-order success.

For the supplied response contract, the table presents every submitted order/action
with its returned `failureReason` and `notificationMessage`. Zero is success and
nonzero is rejected; raw codes remain visible without inventing further enum descriptions. Missing actions and
duplicate/ambiguous order results are marked explicitly; unmatched response entries
and non-array/non-JSON bodies produce warnings. The full body stays available to
inspect/download. HTML is displayed only as text, never executed. Search and sorting
cover all action results before 100-row pagination.

## Verification

Unit/HTTP tests cover exact actions and array shape, duplicate/unsafe IDs, required
filters, parameterized SQL, execution aggregation, matching identifier types,
eligibility, explicit cap failure, screen/authentication checks, masking/raw-FIX
restriction and Saudi scope. Fixture browser checks cover 64 orders across two
pages, every destination, clipboard/download, stale filters and empty results.
Delivery tests cover saved-target enforcement, role checks, fresh eligibility,
replay/restart/concurrency guards, disk-failure safety, pinned DNS/TLS and bounded
unknown outcomes. Browser fixtures cover manual URL save/cancel, explicit POST
confirmation, partial action results, HTTP 200 with reason 3, raw response download
and no automatic retries. All outbound tests use mocks. Production SQL and cancellation APIs were not contacted.


## Eligible-order filters and hub scope

The reference endpoint now returns hubs, brokers and markets derived from the same
eligible order joins and predicates as the preview: Active, executed quantity different
from order quantity, DMA-enabled market and all four required identifier types. Hubs
come from live `DMA.B2BHubs.Name` via `DMA.B2BBrokers.B2BHubID`; no Reuters/Bloomberg IDs
or broker relationships are invented. Filter counts contain no client accounts or FIX data.

The screen cascades **hub → brokers with eligible orders → their markets**. Changing an
upstream selection clears downstream choices and invalidates the displayed payload.
Each level supports an explicit Select all choice. Broker and market choices must still
be made explicitly; empty/missing required selections never mean All. All hubs includes
orders without an assigned hub; named hub choices match their exact configured ID.

GET `/force-cancel/orders` and POST `/force-cancel/send` accept `hubId` (optional for
backward compatibility, defaults to `all`), `brokerId` and `marketId`. Each is a validated
positive SQL int string or the explicit value `all`. SQL parameters remain bound, and
Saudi scope restrictions apply even to All requests. Existing single-broker/single-market
requests continue working. Reference availability is capped at 50,000 combinations with
an explicit error rather than partial options; previews remain limited to 5,000 orders.

POST review includes the selected hub/broker/market scope. The server reruns eligibility
with that exact scope and requires the entire reviewed order-ID set to match before
sending. All selection does not change admin permissions, action IDs, saved endpoint
validation, response handling, no-retry behavior or replay protection. Filters are a
snapshot; no production query/post is performed by tests or during development here.

## Protected broker and exact-order mode

`B2BBrokerID = 40333` is a non-configurable cancellation exclusion. Its orders are
excluded from reference counts/options, SQL previews and the fresh eligibility query
used before dispatch. Explicit selection of that broker is rejected. The All path
and single-order lookup use the same exclusion. This removes records only from the
cancellation workflow; it does not delete trading records or hide them in DMA Orders.

Single-order mode binds an exact positive safe-integer Order ID as a SQL parameter.
It does not bypass Active/not-fully-executed status, identifiers, enabled markets,
entitlements or the protected-broker condition. A single-mode submission must carry
exactly that order ID and is revalidated against SQL immediately before delivery.
Empty/invalid IDs do not become an All request. Changing mode or ID invalidates the
old preview. Copy, download and reviewed submission use the same one-order array.

Force Cancel reads only `/force-cancel/delivery-status` (configured flag, revision,
posting-enabled flag). It contains no endpoint URL or credential reference. URL/token
reference editing and saving are available only through the Access Control UI;
existing server administration permissions remain enforced. Save invalidates the
read-only status cache; revision checks reject stale previews. The operational screen
retains response bodies, uncertainty handling and replay guards.

The separate [premium mockup](design/FORCE_CANCEL_PREMIUM.md) is a design proposal.
Its complete two-panel visual redesign is not deployed by the functional changes.
Verification: 69 regression suites, frontend/client/server builds and lint (zero errors, 12
existing warnings), protected-broker/single-order HTTP tests, actual UI fixture checks
and design-only browser interaction tests. No production API cancellation was sent.


### Cancellation response outcome rule

For each submitted order/action, numeric `failureReason = 0` means succeeded; any finite nonzero code means rejected. `notificationMessage` is shown unchanged for investigation and never overrides the code. For example, failureReason 3 with “OrderStatus is cancelled” is rejected, not successful. Missing/null/malformed codes, missing action results, duplicate order entries or invalid JSON remain “Needs review”. HTTP 200 alone does not establish per-order success.

An order succeeds only when every requested action succeeds. Any rejected action makes the order rejected; incomplete results otherwise need review. The supplied three-order/action-3 response with failureReason 0 and null messages yields three succeeded orders. Both market/client action selection and existing submission/replay safeguards remain unchanged.
