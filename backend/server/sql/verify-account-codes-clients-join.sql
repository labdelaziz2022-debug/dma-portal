/*
  Verification script for the Account Codes "Clients" join change.

  Context: backend/server/src/db/accountCodesRepository.ts used to reach client data through a
  LINKED SERVER four-part name: [EGY-BROKDBN3].[Brok-H].[dbo].[Clients]
  It now uses a plain same-server, cross-database three-part name instead:
  bs.[dbo].[Clients]   (override the database name with the SQL_CLIENTS_LOCAL_DATABASE
  env var if "bs" isn't right in every environment)

  I could not run this myself — this sandbox has no live connection to your SQL Server, only
  file access to your project folder. Run each numbered block below in SSMS against the same
  backend/server/instance the app connects to, and read the notes after each one.
*/

------------------------------------------------------------------------------------------
-- 1) Does the table exist where the app now expects it, and is it reachable without a
--    linked-server round trip?
------------------------------------------------------------------------------------------
SELECT TOP (5) *
FROM bs.dbo.Clients;
-- Expect: rows come back instantly, no "linked server" or "OLE DB provider" errors.
-- If this errors with "Invalid object name" or "Cannot open database", the database name/schema
-- is wrong for this environment — check SQL_CLIENTS_LOCAL_DATABASE.


------------------------------------------------------------------------------------------
-- 2) Collation check — the most likely way this change breaks at runtime.
--    Different databases on the SAME instance can still have different default collations
--    (created at different times, restored from different sources, etc). If dma's collation
--    differs from bs's, a string comparison across the join throws:
--      "Cannot resolve the collation conflict between ... in the equal to operation."
------------------------------------------------------------------------------------------
SELECT
  DATABASEPROPERTYEX('dma', 'Collation') AS dma_collation,   -- adjust 'dma' if that's a schema, not a database, in your setup
  DATABASEPROPERTYEX('bs', 'Collation')  AS bs_collation;
-- If these two values differ, the COLLATE DATABASE_DEFAULT hints already added to the
-- client-name comparisons in accountCodesRepository.ts are required, not optional — without them,
-- searching Account Codes "by client" with a name (not an ID) would fail on every request.

-- Direct proof the join itself works end to end (adjust AccountID/ClientID types if needed):
SELECT TOP (10)
  code.AccountCodeID,
  code.AccountID,
  client.ClientID,
  client.NameE,
  client.Suspended,
  client.IsActivated
FROM dma.AccountCodes code
LEFT JOIN bs.[dbo].[Clients] client ON client.ClientID = code.AccountID;
-- Expect: NameE/Suspended/IsActivated populated for rows where a matching client exists,
-- NULLs only where AccountID truly has no matching client.


------------------------------------------------------------------------------------------
-- 3) Performance comparison — same-server join vs. the old linked-server call.
--    Run with actual execution plan on (Ctrl+M in SSMS) for both, and compare.
------------------------------------------------------------------------------------------
SET STATISTICS TIME, IO ON;

-- New path (same-server join):
SELECT COUNT(*)
FROM dma.AccountCodes code
INNER JOIN bs.[dbo].[Clients] client ON client.ClientID = code.AccountID
WHERE client.NameE COLLATE DATABASE_DEFAULT LIKE '%test%';

-- Old path, ONLY if the EGY-BROKDBN3 linked server is still configured and you want a baseline:
-- SELECT COUNT(*)
-- FROM dma.AccountCodes code
-- INNER JOIN [EGY-BROKDBN3].[Brok-H].[dbo].[Clients] client ON client.ClientID = code.AccountID
-- WHERE client.NameE LIKE '%test%';

SET STATISTICS TIME, IO OFF;
-- Expect: the new path's "CPU time"/"elapsed time" in the Messages tab, and its logical reads,
-- to be equal to or lower than the linked-server version. A linked-server join to a remote
-- provider usually can't push predicates down efficiently, so same-server should win or tie —
-- if it's dramatically slower, check that Clients.ClientID has an index/is the clustered key on
-- the bs side, since that's what this join and code.AccountID rely on for a seek.


------------------------------------------------------------------------------------------
-- 4) Run this AFTER applying account-codes-performance-indexes.sql, then re-run the actual
--    Account Codes search from the app once and pull its plan from
--    sys.dm_exec_query_stats / Activity Monitor, or re-run block 3 here, to confirm the new
--    indexes are being picked up (look for "Index Seek" instead of "Index Scan"/"Table Scan"
--    on dma.AccountCodes and bs.dbo.Clients in the actual execution plan).
------------------------------------------------------------------------------------------
