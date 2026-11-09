/* Run after PORTAL_REPORTING_VIEWS.sql. Read-only verification for the DB team. */
SET NOCOUNT ON;

USE [DMA];
GO
SELECT v.name AS ViewName FROM sys.views v JOIN sys.schemas s ON s.schema_id=v.schema_id
WHERE s.name=N'reporting' ORDER BY v.name;
IF OBJECT_ID(N'reporting.vw_DmaOrderDetail',N'V') IS NULL THROW 51000,'Missing DMA Orders reporting view',1;
IF OBJECT_ID(N'reporting.vw_DmaExecutionDetail',N'V') IS NULL THROW 51000,'Missing execution reporting view',1;
IF OBJECT_ID(N'reporting.vw_ForceCancelEligibleOrder',N'V') IS NULL THROW 51000,'Missing Force Cancel reporting view',1;
IF OBJECT_ID(N'reporting.vw_DmaTradeExecutionFact',N'V') IS NULL THROW 51000,'Missing trade reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,B2BBrokerCode,MarketID,OrderStatus,FIXStatus,ExecutedQuantity,BloombergCode,ISIN
FROM reporting.vw_DmaOrderDetail;
SELECT COUNT_BIG(*) AS ViewOrders FROM reporting.vw_DmaOrderDetail;
SELECT COUNT_BIG(*) AS EnabledBaseOrders FROM DMA.Orders o JOIN DMA.Securities s ON s.SecurityID=o.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1;
GO

USE [Arch_dma];
GO
IF OBJECT_ID(N'reporting.vw_DmaOrderDetail',N'V') IS NULL THROW 51000,'Missing archive Orders reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,OrderStatus,FIXStatus FROM reporting.vw_DmaOrderDetail;
GO

USE [PostTrade];
GO
IF OBJECT_ID(N'reporting.vw_AtdlExecutionDetail',N'V') IS NULL THROW 51000,'Missing ATDL reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,B2BBrokerCode,LastShares,Price,LocalAmount FROM reporting.vw_AtdlExecutionDetail;
GO

USE [DMAstream];
GO
IF OBJECT_ID(N'reporting.vw_DmaMessagePerformanceFact',N'V') IS NULL THROW 51000,'Missing stream performance view',1;
SELECT TOP(0) [Timestamp],ReceivedClOrdID,MessageCorrelationID,ServiceName FROM reporting.vw_DmaMessagePerformanceFact;
GO
