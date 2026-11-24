# Daily ATDL reference JSON cache

The private Node compatibility backend can cache existing DMA reference data on its application server. **No linked server on PostTrade and no new PostTrade tables are required for this cache.** The refresh still needs a working, approved read connection to the reference source; a JSON file cannot acquire new rates or codes from an unreachable database.

## Configuration and operation

- Enabled automatically with the existing SQL Orders or Trade Analysis profile. Explicit `ATDL_REFERENCE_CACHE_ENABLED=false` disables it; `true` enables it explicitly. Demo-only profiles do not start it by default.
- File: `data/atdl-reference-cache.json` relative to the backend process working directory, or an absolute `ATDL_REFERENCE_CACHE_FILE`. Use a persistent private folder owned by the backend service account. Never put it under static/web directories. Common public/wwwroot/dist locations are rejected. Protect its folder with the server's filesystem ACLs; it contains reference information and must not be downloadable through the portal.
- Startup reuses a valid snapshot younger than 24 hours. Missing/older snapshots refresh immediately; a lightweight minute timer checks when the next refresh is due. Refresh interval is 24 hours after the last successful refresh, **not a fixed midnight schedule**.
- Failed SQL reads, invalid/empty results or failed atomic writes keep the last successful snapshot. Failed attempts retry after one hour. A missing cache is unavailable, not an invented empty reference set. Consumers receive stale/error state from `read()` and must display it.
- One process owns the cache file and scheduler; this is not a distributed cache. Shutdown waits for the pending refresh before closing SQL pools. Do not share the file between independent writers.
- Reference data uses the existing Windows-integrated `SQL_SERVER`/Orders database connection. Currency rates use `SQL_CURRENCY_RATES_VIEW`, with the same existing default as Trade Analysis. If that connection also has no linked server, configure a local two-/three-part view it can read, or provision approved connectivity. This change does not create linked servers, store SQL passwords or connect the ATDL server to DMA.

Example configuration (no credentials):

```dotenv
ATDL_REFERENCE_CACHE_ENABLED=true
ATDL_REFERENCE_CACHE_FILE=C:\PortalData\atdl-reference-cache.json
# If needed: a LOCAL view reachable on the configured reference SQL server
# SQL_CURRENCY_RATES_VIEW=dbo.ApprovedCurrencyRates
```

## Contents and financial limits

Versioned JSON includes `fetchedAtUtc`, `rateBasis: "latest"`, currency/DollarRate pairs and canonical securityId/marketId/ISIN/Bloomberg entries. It contains no order records, NINs, AccessCodes, TradingCodes, database credentials or connection strings. Cache files and default atomic temporary files are git-ignored.

- Rates must have unique three-letter currencies and positive finite values. Invalid/ambiguous rates reject the entire refresh.
- ISIN (DMA type 4) and Bloomberg (DMA type 10) come from the existing security-code view. All distinct market/security mappings are retained; no arbitrary MAX/TOP 1 selection is made. Missing or ambiguous mappings must remain explicit when ATDL data is enriched.
- This captures **latest rates**, like the current report. The timestamp is the time fetched, not proof of the rate's effective date. It does not supply trade-date historical FX. A historical FX source/retention policy remains a separate decision.
- PTI identifier-type values and market codes must still be mapped to the canonical DMA identity. Do not assume PTI and DMA enumerations are identical, or join ISIN alone across multiple listings.
- A later ATDL report can use `getAtdlReferenceCache().read()` to obtain a defensive snapshot plus stale/error state. It must preserve permissions, distinguish incomplete conversion coverage and never treat missing USD as zero. Existing reports and their SQL rate queries were not switched to this cache.

## Delivery scope and verification

Implemented: reference SQL loader, validated versioned JSON snapshot, daily background refresh, safe restart/failure behavior and startup/shutdown integration. The subsequent [ATDL analysis implementation](ATDL_TRADE_ANALYSIS.md) now uses this cache for execution enrichment, filtering, summaries and exports. Production access and deployment still require host validation; unresolved PTI market codes remain restricted for non-Saudi sessions.

Tests cover daily timing, restart reuse, concurrent refreshes, stale/failure retention, retry throttling, failed writes, defensive copies, invalid/duplicate rates, ambiguous security listings, corrupt files and reporting SQL source selection. No live SQL or production filesystem validation was performed.
