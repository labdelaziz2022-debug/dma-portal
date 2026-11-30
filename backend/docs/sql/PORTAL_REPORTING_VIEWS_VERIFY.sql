/* Run after PORTAL_REPORTING_VIEWS.sql. Read-only verification for the DB team. */
SET NOCOUNT ON;

USE [DMA];
GO
SELECT v.name AS ViewName FROM sys.views v JOIN sys.schemas s ON s.schema_id=v.schema_id
WHERE s.name=N'dbo' AND v.name LIKE N'ET[_]vw[_]%' ORDER BY v.name;
-- Run this block with the portal service identity to check the enabled DMA view shapes.
SELECT TOP (0) MarketID FROM dbo.ET_vw_EnabledDmaMarket;
SELECT TOP (0) LocalBrokerMarketID,MarketID,MarketCode,LocalBrokerID,LocalBrokerCode,
 LocalBrokerSuspended,B2BBrokerID,B2BBrokerCode,DefaultForDMA,SecurityCodeTypeID,SymbolCodeTypeID,
 MarketCodeTypeID,AccountCodeTypeID,DestinationHubID,FIXProtocolVersionID
FROM dbo.ET_vw_LocalBrokerMarketMapping;
SELECT TOP (0) SecurityID,MarketID FROM dbo.ET_vw_DmaSecurityDetail;
SELECT TOP (0) OrderID,ExecutionID,OperationNumber,OperationTime,LastShares,Price,CumulativeQuantity,FillNumber
FROM dbo.ET_vw_DmaExecutionDetail;
SELECT TOP (0) AccountCodeID,AccountID,MarketID,AccountCodeTypeID,AccountCodeType,Value
FROM dbo.ET_vw_AccountCodeDetail;
SELECT TOP (0) ClientID,MarketID,AccountCodeTypeID,AccountCodeType,DuplicateCount,DistinctValueCount,
 SampleValue,LastAccountCodeID FROM dbo.ET_vw_AccountCodeDuplicateGroup;
SELECT TOP (0) B2BBrokerID,Code,IsSuspended,B2BHubID,HubName,HubCode,MarketCodeType,FIXProtocolVersion,
 ReplyWithCurrencyISOCode FROM dbo.ET_vw_B2BBrokerProfile;
SELECT TOP (0) B2BBrokerID,B2BBrokerConfigurationKeyID,Value FROM dbo.ET_vw_B2BBrokerConfiguration;
SELECT TOP (0) B2BBrokerID,MarketID,B2BBrokerMarketCustomBehaviorKeyID FROM dbo.ET_vw_B2BBrokerBehavior;
SELECT TOP (0) B2BBrokerID,MarketID,MaxQuantityPerTrade,MaxAmountPerTrade,UseMinorCurrency FROM dbo.ET_vw_B2BBrokerLimit;
SELECT TOP (0) B2BBrokerID,MarketID,B2BBrokerMarketConfigurationKeyID FROM dbo.ET_vw_B2BBrokerMarketConfiguration;
SELECT TOP (0) B2BBrokerID,FIXMessageTemplateTypeID,FIXMessageTemplateID FROM dbo.ET_vw_B2BBrokerFixAssignment;
GO

IF OBJECT_ID(N'dbo.ET_vw_DmaOrderDetail',N'V') IS NULL THROW 51000,'Missing DMA Orders reporting view',1;
IF OBJECT_ID(N'dbo.ET_vw_DmaExecutionDetail',N'V') IS NULL THROW 51000,'Missing execution reporting view',1;
IF OBJECT_ID(N'dbo.ET_vw_ForceCancelEligibleOrder',N'V') IS NULL THROW 51000,'Missing Force Cancel reporting view',1;
IF OBJECT_ID(N'dbo.ET_vw_DmaTradeExecutionFact',N'V') IS NULL THROW 51000,'Missing trade reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,B2BBrokerCode,MarketID,OrderStatus,FIXStatus,ExecutedQuantity,BloombergCode,ISIN
FROM dbo.ET_vw_DmaOrderDetail;
SELECT COUNT_BIG(*) AS ViewOrders FROM dbo.ET_vw_DmaOrderDetail;
SELECT COUNT_BIG(*) AS EnabledBaseOrders FROM DMA.Orders o JOIN DMA.Securities s ON s.SecurityID=o.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1;
GO

USE [Arch_dma];
GO
SELECT TOP (0) OrderID, ExecutionID, OperationNumber, OperationTime, LastShares, Price, CumulativeQuantity, FillNumber
FROM dbo.ET_vw_DmaExecutionDetail;
IF OBJECT_ID(N'dbo.ET_vw_DmaOrderDetail',N'V') IS NULL THROW 51000,'Missing archive Orders reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,OrderStatus,FIXStatus FROM dbo.ET_vw_DmaOrderDetail;
GO

USE [PostTrade];
GO
IF OBJECT_ID(N'dbo.ET_vw_AtdlExecutionDetail',N'V') IS NULL THROW 51000,'Missing ATDL reporting view',1;
SELECT TOP(0) OrderID,OrderDateTime,B2BBrokerCode,LastShares,Price,LocalAmount FROM dbo.ET_vw_AtdlExecutionDetail;
GO

USE [DMAstream];
GO
IF OBJECT_ID(N'dbo.ET_vw_DmaMessagePerformanceFact',N'V') IS NULL THROW 51000,'Missing stream performance view',1;
SELECT TOP (0) [Timestamp], ReceivedClOrdID, MessageCorrelationID, ReceivedMessageType, OrderID, ServiceName,
 ProcessingTime, ServiceSequenece, ReceivedMsgDirection, GeneratedExecutionType
FROM dbo.ET_vw_DmaMessagePerformanceFact;
GO
