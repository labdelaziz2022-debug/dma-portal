# Orders sorting and Bloomberg card display — 9 October 2026

Orders column sorting now runs across all matching orders before pagination in SQL Server and mock mode. Changing the sort returns to page 1; refresh and export carry the selected sort. SQL sort columns use a fixed allowlist and OrderID as a stable tie breaker.

Monitoring queries returning SecurityID without a Bloomberg column now resolve BloombergCode from DMA.dma.SecurityCodes, SecurityCodeTypeID 10, using batched parameterized lookups. Rejection summaries only label actual Bloomberg fields as Bloomberg codes; missing values show “Bloomberg code unavailable.” Queries returning an existing Bloomberg column retain their values. Confirm code type 10 against your reference database, as used by the existing Orders implementation.

The existing threshold fix is retained and verified: threshold means actionable row count, with alerts permitted at or above the threshold when new rows arrive. The first query establishes a silent baseline. See THRESHOLD_FIX.md for examples and patch steps.

Apply source and rebuilt dist files, preserving your installation's .env and backend/server/data. Restart backend and frontend. For a source installation install dependencies in server and client, then run npm run build from the project root. No database schema changes are required for these fixes.

Validation: both production builds pass; 12 regression suites pass including cross-page HTTP sorting, safe SQL sort selection, parameterized Bloomberg lookup and threshold boundaries. Lint reports zero errors and ten existing Fast Refresh warnings. Live SQL Server, browser sound and OpenShift deployment were not tested. ARCHITECTURE_REVIEW.md covers the existing deployment assessment; this patch does not migrate the backend or make the application OpenShift-ready.
