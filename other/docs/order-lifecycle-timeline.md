# Order lifecycle timeline

Open an order in DMA Orders and choose **Full journey**. The timeline combines its Orders record, execution fills and current-day OrderFIXMessages API evidence. Events retain their source, sort chronologically, display Cairo timestamps and show elapsed time since the first recorded event. Elapsed time is not a network-latency measurement.

Filters cover FIX, executions, rejections, cancellations and amendments. Search includes event descriptions, rejection text, execution identifiers and ClOrdIDs. Select an event to inspect complete values and decoded/raw FIX where permitted. Export timeline downloads the filtered events and supports column selection. Live orders have optional five-second updates; historical journeys remain manually refreshed.

The Orders state remains in the summary. A rejection reason from Orders is retained as untimed evidence because that query does not supply its rejection timestamp. Missing timestamps and restricted FIX remain explicit. Replayed messages are marked. FIX fill reports and Executions may describe the same fill; they remain source-labelled evidence and are not summed into order totals.

Journey links now carry the order date. Historical lookup requests exactly one day, replacing the previous 31-day request that exceeded the Orders API's seven-day limit. The date can be corrected on the page, and Back to orders preserves the selected range. Older API rejection links also select Historical and retain their date. These changes do not widen date limits, permissions or database access.

Historical FIX history is not supplied by the existing OrderFIXMessages contract. Force Cancel's delivery store retains submission hashes without per-order membership, so it cannot reliably provide order-level submission events. The timeline therefore shows cancellation requests/confirmations from available FIX evidence and explicitly identifies the audit gap. No inferred acceptance/cancellation timestamps, submission history or successful cancellations are created. No SQL writes or cancellation requests are introduced by this feature.

The timeline initially renders 100 matching events with Show next controls. FIX payloads retain the existing API's 5,000-message ceiling. Orders, fills and FIX requests use the existing adapters, cancellation signals, entitlements and current-day authorization checks. Timeline exports use the existing spreadsheet-injection-safe export utility.

Validation: client production build and typecheck, lint (14 existing Fast Refresh warnings), 87 regression suites, plus targeted desktop/mobile Chromium checks for chronology, event inspection, search recovery, CSV download, FIX-error recovery, date changes, archive range preservation and viewport overflow. Screenshots are in `other/docs/screenshots/order-lifecycle-*`. Browser tests use synthetic fixtures; live SQL, the configured FIX endpoint and production volume were unavailable.
