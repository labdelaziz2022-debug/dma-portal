/*
  Account Codes screen — recommended indexes (DMA database)
  ===========================================================

  Why: the "codes" and "reverse client" searches in
  backend/server/src/db/accountCodesRepository.ts (searchAccountCodes) both join against
  dma.AccountCodes with no index that matches the join columns, so SQL Server falls
  back to scanning the whole table for every search — this is the single biggest
  reason the Account Codes screen feels slow, especially with a large pasted code
  list (up to 2,000 codes) or a "contains"/"starts with" search.

  This script is purely additive: it creates new nonclustered indexes and does not
  change any existing table, data, or the application's query logic. It's safe to
  run against production during a quiet period; large index builds can still take
  a while and briefly use extra I/O, so run it once, ideally off-peak, and monitor.
  Nothing here needs the app to be redeployed.

  Review row counts/fill factor for your environment before running. Adjust or drop
  the ONLINE = ON option if your SQL Server edition doesn't support online index
  builds (Standard edition pre-2016 does not).
*/

SET NOCOUNT ON;

-- 1) The core lookup: every code search joins on AccountCodes.Value (exact match is
--    the default and most common mode). This index makes an exact-match / starts-with
--    search a seek instead of a scan, and the INCLUDE columns let the match/slot
--    stats be computed from the index alone (no key lookup back to the base table).
IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = 'IX_AccountCodes_Value_Covering' AND object_id = OBJECT_ID('dma.AccountCodes')
)
BEGIN
  CREATE NONCLUSTERED INDEX IX_AccountCodes_Value_Covering
    ON dma.AccountCodes (Value)
    INCLUDE (AccountID, MarketID, AccountCodeTypeID, AccountCodeID)
    WITH (ONLINE = ON, FILLFACTOR = 90);
END

-- 2) The "reverse client search" tab (search by Client ID / name) joins
--    AccountCodes.AccountID -> Clients.ClientID. This index makes "give me every
--    code for this client" a seek instead of a scan.
IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = 'IX_AccountCodes_AccountID_Covering' AND object_id = OBJECT_ID('dma.AccountCodes')
)
BEGIN
  CREATE NONCLUSTERED INDEX IX_AccountCodes_AccountID_Covering
    ON dma.AccountCodes (AccountID)
    INCLUDE (Value, MarketID, AccountCodeTypeID, AccountCodeID)
    WITH (ONLINE = ON, FILLFACTOR = 90);
END

-- 3) Duplicate-slot detection groups by (Value, MarketID, AccountCodeTypeID) for
--    every match — this composite index lets that grouping use the index order
--    instead of an in-memory sort/hash over the whole matched set.
IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = 'IX_AccountCodes_Slot' AND object_id = OBJECT_ID('dma.AccountCodes')
)
BEGIN
  CREATE NONCLUSTERED INDEX IX_AccountCodes_Slot
    ON dma.AccountCodes (Value, MarketID, AccountCodeTypeID)
    INCLUDE (AccountID)
    WITH (ONLINE = ON, FILLFACTOR = 90);
END

-- 4) Every search filters "is this market DMA-enabled" via a join to dma.Markets.
--    A filtered index on the enabled markets keeps that check cheap even as the
--    Markets table grows (harmless even if Markets is already small).
IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = 'IX_Markets_DMAEnabled' AND object_id = OBJECT_ID('dma.Markets')
)
BEGIN
  CREATE NONCLUSTERED INDEX IX_Markets_DMAEnabled
    ON dma.Markets (MarketID)
    WHERE IsDMAEnabled = 1
    WITH (ONLINE = ON);
END

-- 5) Monitoring cards / Account Codes coverage both hit this pattern too
--    (dma.AccountCodes joined to dma.Markets on MarketID for "DMA-enabled" rows) —
--    covered already by (1)-(3) plus this index on the join column itself.
IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = 'IX_AccountCodes_MarketID' AND object_id = OBJECT_ID('dma.AccountCodes')
)
BEGIN
  CREATE NONCLUSTERED INDEX IX_AccountCodes_MarketID
    ON dma.AccountCodes (MarketID)
    INCLUDE (Value, AccountID, AccountCodeTypeID)
    WITH (ONLINE = ON, FILLFACTOR = 90);
END

/*
  Not covered here, on purpose:
  - "contains" / "ends with" searches (LIKE '%value%') cannot use a normal B-tree
    seek no matter what index exists — SQL Server has to scan. If contains-search
    performance still matters after this, the real fix is a full-text index on
    AccountCodes.Value, which is a bigger change (needs a full-text catalog) and
    should be scoped separately.
  - The "reverse client search" and "coverage" tabs also depend on the linked-server
    call to EGY-BROKDBN3.Brok-H.dbo.Clients. Indexes on this side of the link can't
    speed up a remote table — that would need to be indexed on the Brok-H side
    (ClientID is presumably already its primary key there, so this is likely fine,
    but NameE — used for "search by client name" — may not be indexed there).
  - This script does not touch the coverage-tab's OPENQUERY/linked-server batching
    logic in loadAccountCodeCoverage(), which is a separate, more complex piece of
    the slowness and was left alone here to avoid changing tested business logic
    without a way to verify it against production data.
*/
