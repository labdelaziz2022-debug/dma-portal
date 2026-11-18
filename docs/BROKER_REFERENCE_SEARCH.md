# B2Broker reference search

The visible search fields are: all identities, B2Broker ID, connection code / Tag 115, international broker name, international broker number and fund manager. Hub, connection state and market-code type remain available. Searches run automatically after a short typing pause.

Commas, semicolons and newlines separate alternatives inside a field. Separate fields combine with AND. Numeric fields use exact IDs; code/name fields use literal substring matching. Each field accepts up to 50 terms and 200 characters. SQL values remain bound parameters, including ID/code lists. Filtering occurs before the existing 500-connection display limit.

The primary connection query reads DMA brokers/hubs/code types/protocol versions. Parent identities are loaded separately from the configured ET broker directory and matched to returned connection codes. A parent-source failure permits ID/code searches with a visible warning. Explicit IB/fund-manager searches fail with an explanation when that source is unavailable, preserving the requested search scope. Parent identities are never guessed for duplicate mappings.

The directory uses the full results width with expandable IB/fund-manager groups. Selecting a connection opens its full-width profile; use Back to connections to return. Changing the main search returns to the directory. A failed query displays an error, distinct from an empty successful result.

A screenshot alone cannot identify an organization's underlying SQL error. The reference API now distinguishes missing views/tables/columns, read permissions and collation errors without exposing connection strings or raw SQL exception text. Live validation still requires the organization's SQL sources and credentials.
