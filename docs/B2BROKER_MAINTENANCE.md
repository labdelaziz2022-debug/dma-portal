# B2B Broker Workspace maintenance

Administrators can maintain an individual existing DMA broker from `/b2broker`.
Screen access to both B2Broker Workspace and Access Control is required, along
with the existing live SQL connection and `ROUTING_WRITES_ENABLED` switch.
Non-administrators retain the existing read-only workspace. There is no demo
write fallback and no change to authentication or screen permissions.

| Workspace tab | New action | Stored record |
| --- | --- | --- |
| Overview | Edit market identifier code type | `DMA.B2BBrokers.MarketCodeTypeID` for the selected broker only |
| FIX templates | Add/edit/delete template assignments | `DMA.B2BBrokerFIXTemplates` |
| Configuration | Add/edit/delete explicit connection overrides | `DMA.B2BBrokerConfigurations` |
| Configuration | Add/edit/delete enabled market settings | `DMA.B2BBrokerMarketConfigurations` |
| Behavior & matching | Add/edit/delete market behaviour assignments | `DMA.B2BBrokerMarketCustomBehaviors` |
| Market limits | Add/edit/delete market limits | `DMA.B2BBrokerMarketLimits` |

FIX maintenance assigns **existing** message templates and template types. It
never edits or deletes shared template definitions, logical values or tag meanings.
Existing readable/raw template views remain available. The user's “hub market
code” clarification refers to the broker's market identifier code type, not a
hub-to-market mapping. It supports update only: inserting/deleting a broker's
required field is not a separate record operation. Broker creation/deletion,
matching-criteria edits and shared hub changes are outside this change.

Market behaviour and market setting rows represent presence/enabled assignments,
as in the existing SQL/read views, rather than invented free-text values. Deleting
a connection override restores the existing effective system default; it does not
alter the shared key or default value. Deleting a limit removes its configured row;
the portal does not invent a replacement or reinterpret the trading engine's fallback.

Each manager opens a labelled modal with searchable assignment rows, an Add button
and row actions. All inserts, updates and deletes pass through the existing change
review dialog. Cancel sends no write request. Delete review includes the existing
values and broker ID; update review shows changes. Only successful saves close the
inline edit form and refresh the workspace. Search stays available for empty results.

## Database safeguards

Identifiers/table/column names come from a fixed server allowlist; all submitted
values are bound parameters. Reference IDs are verified within the transaction;
new/updated market selections must be DMA-enabled. Amounts and quantities stay as
decimal strings through the UI/API to avoid JavaScript rounding; the database's
actual numeric precision/scale are checked before assignment. Negative values,
exponents, overflow/scale violations, unknown fields and duplicate key combinations
are rejected. The current value column's maximum length is checked for overrides.

Writes lock the broker and the selected assignment set under a serializable SQL
transaction. A SHA-256 revision of the selected row detects stale edits; missing or
ambiguous matches fail with 409. Affected-row count must be exactly one, otherwise
the transaction rolls back. Shared reference/template tables are read-only. Operational
audit events include trusted actor, broker ID, section, operation and UTC time;
configuration values are not written to logs. Existing read endpoints retain their
contracts, and the native signed gateway automatically forwards the new routes.

The source remains the existing Windows-authenticated DMA SQL connection. These
are live trading configuration records, not portal JSON preferences. No production
SQL writes or schema migrations were performed during implementation. Host-specific
constraints, triggers, grants and trading-engine behaviour still need checking in
the target environment before operational use.

## Verification

Regression coverage includes all five section insert/update/delete paths, broker
code-type update, parameter binding, broker scoping, immutable shared FIX data,
duplicate/stale-row rejection, numeric validation, rollback, confirmation actions,
authentication/admin/screen checks, live-SQL gating and the read-only switch.
Fixture Chromium checks exercise all assignment CRUD flows, cancellation before
network writes, broker code-type editing, persistent empty-state search and modal
interaction. No production record is used by these checks.
