# Force Cancel — premium mockup

**Design proposal with synthetic orders. No SQL access, API calls or real cancellation.**

[Interactive mockup](force-cancel-premium.html) · [Implemented rules and setup](../FORCE_CANCEL_PREPARATION.md)

Download the HTML using GitHub’s **Download raw file** button and open it in a desktop browser. Open Sans is embedded; no installation or server is needed.

## Batch view

Compact hub → broker → market filters. All means the actual selected scope. Protected broker 40333 never appears in the options or results. A right-side request summary keeps destination, count, copy/download and review together. JSON stays collapsed. Endpoint configuration opens only under Access Control.

![Batch cancellation mockup](previews/force-cancel-batch.png)

## Single-order view

One exact ID, the same eligibility rules, and one order in the payload. Empty, invalid, unavailable and protected orders never enable submission. The review dialog displays the IDs and destination; **Simulate response** produces only a synthetic example, not an HTTP request.

![Single-order cancellation mockup](previews/force-cancel-single.png)

## Implemented now versus proposed layout

The real portal now has the server-side broker exclusion, exact-order lookup/submission, Access-Control-only API settings, a read-only status indicator and shorter introductory copy. Existing response/error/replay safeguards remain. The premium two-column layout above is a separate mockup for review, not a claim that the screenshots show the deployed screen. Home is unchanged.

Validation: desktop 1600px/1280px, cascading options, single-order/blocked-order cases, review and response simulation, URL inputs visible only in the Access Control mockup, no API calls and no browser runtime errors.
