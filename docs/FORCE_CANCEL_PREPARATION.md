# Force-cancel preparation

Open **Force-cancel preparation** from the sidebar (`/force-cancel`). This page
uses existing DMA Orders screen permission and order scope; it creates no new
authentication bypass and exposes no cancellation endpoint.

1. Select an existing B2B broker and DMA-enabled market from the SQL lookups.
2. Select **To market (3)**, **To client (4)** or **Both (3, 4)**.
3. Find eligible orders, inspect their details and copy/download the JSON array.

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

## Internal API integration still required

Copying/downloading/preparing **does not cancel orders**. No outbound API call,
SQL order update, API URL, authentication secret or send button is implemented.
The user has not yet provided an API contract. Connecting it requires the internal
URL, HTTP method, authentication scheme/environment-variable names, response and
error format, and batch limits. Credentials must stay server-side. Before adding
delivery, define server-side permission checks, fresh eligibility validation,
review/confirmation, per-order result handling and timeout/retry semantics so an
uncertain response cannot cause blind duplicate cancellation requests.

## Verification

Unit/HTTP tests cover exact actions and array shape, duplicate/unsafe IDs, required
filters, parameterized SQL, execution aggregation, matching identifier types,
eligibility, explicit cap failure, screen/authentication checks, masking/raw-FIX
restriction and Saudi scope. Fixture browser checks cover 64 orders across two
pages, every destination, clipboard/download, stale filters, empty results and no
mutation requests. Production SQL and cancellation APIs were not contacted.
