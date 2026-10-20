# Routing configuration pages

Open Inbound Router → Routing Rules or B2B Brokers. Both pages retain the router screen permission. Lists are read from the selected router database, with broker-code filtering and a 1,000-record cap. The search field filters the loaded results.

Broker choices use `DMA.B2BBrokers`. New-rule source details use `[EGY-BROKDBN3].[brok-H].dbo.VW_BS_KSASpecialRouting`: `Code`, `B2BHubID`, `_MarketIdentifierTypeID`, and `_IDSourceID`. Conflicting source rows block creation rather than choosing an arbitrary `TOP (1)`. All market IDs are read from `DMA.Markets`; known portal market names are displayed, and unknown IDs retain a `Market N` label. Code matching uses `DMA.MarketCodes` and all matching source market-identifier types, preserving the Saudi exclusion condition from the supplied query.

For target system DMA (2), preview and save generate only instruction 1 per distinct eligible code. Other target systems retain instructions 2 and 3. Security/account codes remain −1. It performs no insert. Saving re-reads and compares the source with the preview, then uses a serializable transaction to add missing exact rules and the broker registration. Conflicting targets or broker registration abort the transaction. This differs from the supplied test script: a successful Save commits; preview never executes its INSERT/ROLLBACK batch.

Each existing rule and router broker registration has an Edit dialog. Saving matches the original record’s complete field values under an update lock, requires exactly one match, and rejects stale, ambiguous or duplicate edits. Router database names are allowlisted and values are SQL parameters. Database constraints remain authoritative.

## Enabling saves

Routing writes are enabled by default for administrator testing. On the Windows Node compatibility service, `ROUTING_WRITES_ENABLED=true` explicitly enables saves; `ROUTING_WRITES_ENABLED=false` disables them. Existing explicit false settings remain effective. The SQL service identity must have write permissions on the router tables. The UI requires an administrator; the server additionally checks both router and Access Control permissions. Read-only reporting identities can continue to browse and preview. The existing SQL driver uses the service account’s Windows identity; this change does not provision database grants or create credentials. Successful writes emit actor/router/action/time metadata to the service log; retain those logs through the deployment’s logging system.

The special-routing linked server and all three router databases must be reachable from that service. Linux demo mode does not fabricate broker mappings or identifier values: unavailable SQL is shown as an error. No production data or permissions are changed by installing these pages. Live SQL schema, driver transactions, linked-server permissions and write behavior require validation on the company Windows/SQL environment before relying on production save behavior.

## Local Brokers maintenance

Local Brokers uses the same write switch and administrator/Access Control checks, together with its own screen permission. The SQL identity additionally needs INSERT/UPDATE/DELETE access to `DMA.LocalBrokerMarkets`; lookup tables remain read-only.

An administrator can add a B2B-specific assignment for an enabled market, change its local broker or B2B broker, and delete a B2B-specific assignment after reviewing it. Broker dropdowns read all brokers directly from `DMA.LocalBrokers` and `DMA.B2BBrokers`, including brokers that have no assignments yet. One B2B assignment per market is enforced by the mutation transaction; an existing assignment should be edited rather than duplicated.

Setting `DefaultForDMA=true` clears other defaults **in the same market** before setting the chosen row, under a serializable transaction. Any failure rolls back both steps. Unsetting a default or deleting a default assignment does not automatically select a replacement. Other markets are unchanged. Rules with a null/zero B2B broker ID are protected from update/reassignment/deletion; their default flag may still be changed. Backend checks read the actual row and compare the original fields before applying an edit, so a forged client record cannot bypass deletion protection.

Successful changes invalidate the lookup cache and refresh the screen. Technical routing/code-type columns are available by expanding a row. Market summaries flag multiple current defaults for review; viewing the screen never changes existing defaults automatically. Live SQL table identity/default constraints and permissions have not been tested from this cloud environment.
