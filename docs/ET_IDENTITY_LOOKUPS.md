# Local BS identities, broker searches and automatic groups

## Read-only sources

The main reporting server is `EFGDMADB-DAG.UAE.EFG-Hermes.local`, the operator-confirmed working SQL address. The Windows Start launcher backs up
its saved local configuration before migrating the former `EFG-DMADB02` / `EFGDMADB-AG`
target, including the intermediate `UAE-DMADBN01` / `UAE-DMADBN02` node settings. BS remains on the same connection used by the working Orders query. The Node SQL launch profiles make the same migration. Other explicit custom
servers remain configurable. Existing standalone processes must be restarted; direct
server-only commands still use their configured `SQL_SERVER` environment setting.
No database records are inserted by this migration.

The four operator-created tables are read from `BS.dbo` on the portal's DMA reporting
SQL Server connection: `ETclients`, `ETB2bbrokers`, `ETAccountsBrokers` and
`ETAccountsAdvisers`. `SQL_CLIENTS_LOCAL_DATABASE` overrides the database name (default
`BS`), with SQL identifier validation in both backends. No source synchronization,
INSERT statements, schema changes or production database writes were executed by this
change. The supplied population statements remain an operator/DBA responsibility.
Existing portal settings remain in their existing JSON/configuration stores.

The Windows account running the portal needs SELECT access to these four local tables
as well as the existing DMA references. Grant that access before deployment. Suggested
index coverage for DBA review: ETclients(ClientID), ETB2bbrokers(Code), the adviser/broker
ID columns in their name tables, and DMA.AccountCodes(Value,MarketID,AccountID). No indexes
are created automatically. Live SQL compatibility and performance require host verification.

## End-client name resolution

Use **account code + market → DMA.AccountCodes.AccountID → ETclients.ClientID → NameE**.
A numeric-looking NIN is never treated directly as a ClientID. Market-specific and global
account-code matches must resolve to exactly one AccountID; conflicting identities remain
unnamed. Duplicate identical names are tolerated; conflicting NameE values for one ID
remain unnamed. Each SQL APPLY returns one aggregate row, preserving quantity/amount
cardinality and retaining records with missing names.

Names are additive; original codes, NINs and opaque profile keys remain intact. New personal
name fields follow the account-reveal permission, including exports and client profiles.
Names are current reference names, not historical names as of the trade date.

- Orders (live/archive, compatibility and optional native): end-client, international broker
  and adviser columns; name fields are available for selected-column export.
- Broker & Client Analysis (Today/History): client and execution-detail names, profile names,
  charts and CSV/Excel name columns. Existing NIN grouping/drill-down keys remain unchanged.
  **Adviser/IB mapping on this report is deliberately skipped**, per the operator: its view
  exposes grouped broker labels rather than original B2B codes. Grouped labels are not
  looked up as if they were raw codes.
- DMA Trade Analysis: contributing flow now separates account/client records, shows their
  current names and parent metadata, and offers a full matching client-flow CSV. Links to
  Orders carry the account-code filter along with broker, security, side, market and dates.
  Totals use the original executed quantities and currency rules. Expanded flow is capped at
  50,000 matching groups, with an explicit narrow-filter error rather than partial totals.
- Account-code reconciliation: verified names accompany the existing AccountID/ClientID
  records and exports. Duplicate-slot/CPA logic, client-state limitations and matching modes
  remain unchanged.
- Force Cancel and API rejection details: names are resolved only for already-authorized
  live orders. Cancellation payload IDs/actions, eligibility and POST revalidation are unchanged.
- ATDL: names require a verified ATDL_MARKET_MAP entry and both supplied AccessCode and
  TradingCode to resolve consistently to the same AccountID. Otherwise the name remains
  unresolved; neither field is guessed to be the end client. Name resolution runs through
  the portal's DMA connection, so PostTrade requires no BS linked server.

DMA's default turnover grouping uses the actual international-broker name when available,
consistently across Buy and Sell, and retains legacy labels for unmapped codes. Parent
metadata cannot widen the existing Saudi scope. Personal-name-sensitive server cache
keys include reveal permission; response-level masking remains in place elsewhere.

## Broker search and references

A shared directory supplies unambiguous broker-parent captions and names to desktop
lookups. Original codes remain the operational keys. Duplicate/conflicting code mappings
are not assigned arbitrary identities. Exact case matches take precedence over an
unambiguous case-insensitive fallback in the client lookup. The directory is limited to
50,000 codes and refreshed every five minutes while the portal is active.

- Orders, inbound routing and B2Broker Workspace add adviser/IB matching before SQL
  result limits and pagination. Exact/include/exclude code modes retain their original meaning.
- DMA Trade Analysis supports raw code, parent/adviser name, saved manual-group name and
  generated group IDs before the flow limit and aggregation.
- ATDL resolves parent-name matches to raw codes on the DMA connection, then binds a JSON
  code list in the PostTrade query. Exact existing codes take precedence; no linked-server
  lookup is added to the ATDL SQL server.
- Local broker/routing-record filters and monitoring rejection-value search match directory
  names across their complete loaded datasets. FIX Parser includes parent-name search for
  actual tags 115/128; the tag-115 selector itself still filters tag 115 only.
- Force Cancel's broker finder accepts code/IB/adviser text to locate selectable brokers.
  Selecting All still means all available brokers in the selected hub, not only text matches;
  the label states that scope. A name search alone never changes the cancellation payload.

The directory exposes only institutional broker references to authenticated users with a
relevant screen permission. It does not expose ETclients or end-client names globally.

## Automatic groups

Access Control → Broker groups includes read-only automatic groups beside manual groups:

- `auto:ib:<AccountsBrokerID>`: international-broker name, all mapped child B2B codes;
  the existing sell-side/IB grouping category.
- `auto:ibfm:<AccountsBrokerID>:<AccountsAdviserID>`: international-broker + adviser names,
  only that exact ID pair's child codes; the existing buy-side/IB+FM grouping category.

These are counterparty grouping categories, not Buy/Sell order-side restrictions. Identical
names or an adviser used by multiple IBs do not merge distinct IDs. Group IDs remain stable
when names change. Code membership is deduplicated and sorted. Missing/conflicting parent
identities are not invented. Generated group filters bind the actual IDs; unknown groups
never silently become All. Names/membership follow updated BS data after the reference
cache expires (five minutes). Manual groups retain their existing behavior and storage;
automatic groups do not overwrite or delete them.

Verification uses SQL request/record fixtures, privacy/group regression tests, native/demo
HTTP checks and browser workflows. Production SQL was not accessed or modified.
