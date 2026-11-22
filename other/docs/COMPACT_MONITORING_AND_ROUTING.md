# Compact monitoring and routing maintenance

Compact monitoring uses four cards per row on desktop screens wider than 1100px. Each card shows up to six result rows, the current count and threshold, monitoring schedule, freshness and available alert actions. Open card details for all results.

Use **Edit columns** on an individual card to choose, rename and reorder its compact columns. Rejection cards initially show Age, Client code, Bloomberg/security code and Rejection when those source fields exist. Age is calculated from result timestamps or first-seen metadata. Expanded-view column settings remain separate. Column settings and card arrangement are saved per user in the current browser.

Use **Arrange cards** to drag a card by its handle, or use its earlier/later buttons. **Reset order** restores the existing activity ordering. A single **Filters** control contains both card and result filters; search is available directly in the toolbar.

Routing Rules has a top **Add routing rules** action. The add panel contains a searchable multi-market picker using all markets returned by the database. Source-based Saudi exclusion and DMA instruction 1 generation remain in effect.

Select routing rows individually or use **Select filtered rules**, then **Delete selected**. Only selected rows in the current filtered results are submitted; the maximum is 200 per batch. The shared change review runs before the request. Deletion requires administrator access, routing/access-control screen permissions and enabled writes. The server validates all six original rule fields, uses SQL parameters and checks for exactly one matching row under serializable locks. Any stale/ambiguous rule or failed deletion rolls back the whole batch. Broker registrations are retained. Database deployment identities require DELETE permission on the inbound routing configuration tables.

UI checks use intercepted APIs; no production writes were used for validation.
