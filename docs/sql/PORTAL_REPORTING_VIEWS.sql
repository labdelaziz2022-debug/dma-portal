/*
  EFG ET Portal reporting views — DB team review/deployment pack
  Generated from the production repositories on 2026-11-09.

  Assumptions used by the current portal:
    live DMA database = DMA
    archive database  = Arch_dma (deploy the DMA fact views there as well)
    stream databases  = DMAstream / Arch_dmastream
    post-trade DB      = PostTrade
    ET identity DB     = BS

  Views contain stable joins only. Dates, user scope, Saudi/IB12 restrictions,
  masking, sorting, paging, row limits and mutation locks remain in the API.
  Run each database section separately after review in a lower environment.
*/

USE [DMA];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO

CREATE OR ALTER VIEW reporting.vw_EnabledDmaMarket AS
SELECT m.MarketID,
       MAX(CASE WHEN mc.MarketCodeTypeID=1 THEN mc.Value END) AS MarketCode
FROM DMA.Markets m
LEFT JOIN DMA.MarketCodes mc ON mc.MarketID=m.MarketID
WHERE m.IsDMAEnabled=1
GROUP BY m.MarketID;
GO

CREATE OR ALTER VIEW reporting.vw_DmaSecurityDetail AS
SELECT s.SecurityID,s.MarketID,s.CurrencyID,
 MAX(CASE WHEN sc.SecurityCodeTypeID=2 THEN sc.Value END) AS SEDOL,
 MAX(CASE WHEN sc.SecurityCodeTypeID=4 THEN sc.Value END) AS ISIN,
 MAX(CASE WHEN sc.SecurityCodeTypeID=5 THEN sc.Value END) AS ReutersID,
 MAX(CASE WHEN sc.SecurityCodeTypeID=8 THEN sc.Value END) AS ExchangeSymbol,
 MAX(CASE WHEN sc.SecurityCodeTypeID=10 THEN sc.Value END) AS BloombergCode
FROM DMA.Securities s
JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1
LEFT JOIN DMA.SecurityCodes sc ON sc.SecurityID=s.SecurityID
GROUP BY s.SecurityID,s.MarketID,s.CurrencyID;
GO

CREATE OR ALTER VIEW reporting.vw_DmaExecutionDetail AS
SELECT e.ExecutionID,e.OrderID,e.OperationNumber,e.OperationDate AS OperationTime,e.LastShares,e.Price,
 SUM(CONVERT(bigint,ISNULL(e.LastShares,0))) OVER(PARTITION BY e.OrderID ORDER BY e.OperationDate,e.ExecutionID ROWS UNBOUNDED PRECEDING) AS CumulativeQuantity,
 ROW_NUMBER() OVER(PARTITION BY e.OrderID ORDER BY e.OperationDate,e.ExecutionID) AS FillNumber
FROM DMA.Executions e;
GO

CREATE OR ALTER VIEW reporting.vw_DmaOrderDetail AS
SELECT o.OrderID,o.OrderDateTime,o.B2BBrokerID,b.Code AS B2BBrokerCode,b.B2BHubID,h.Name AS HubName,
 o.SecurityID,s.MarketID,o.LocalBrokerID,localBroker.Code AS LocalBrokerCode,
 o.RequestAccountCode,o.OrderSideID,side.NameE AS OrderSide,o.OrderStatusID,
 CASE WHEN o.Quantity>0 AND ISNULL(executions.ExecutedQuantity,0)>=o.Quantity THEN N'Completed' ELSE os.NameE END AS OrderStatus,
 o.FIXStatusID,fs.NameE AS FIXStatus,o.Quantity,o.Price,
 ISNULL(executions.ExecutedQuantity,0) AS ExecutedQuantity,ISNULL(executions.ExecutionCount,0) AS ExecutionCount,
 o.OrderExpireTermID,expiry.NameE AS OrderExpiryTerm,o.ExpireDate,o.ExecutionTermID,term.NameE AS ExecutionTerm,
 o.CurrencyID,o.RejectReason,o.NewOrderFIXMessage,s.BloombergCode,s.ReutersID,s.SEDOL,s.ISIN,s.ExchangeSymbol
FROM DMA.Orders o
JOIN reporting.vw_DmaSecurityDetail s ON s.SecurityID=o.SecurityID
JOIN DMA.B2BBrokers b ON b.B2BBrokerID=o.B2BBrokerID
LEFT JOIN DMA.B2BHubs h ON h.B2BHubID=b.B2BHubID
JOIN DMA._OrderStatus os ON os._OrderStatusID=o.OrderStatusID
JOIN DMA._FIXStatus fs ON fs._FIXStatusID=o.FIXStatusID
JOIN DMA._OrderSide side ON side._OrderSideID=o.OrderSideID
LEFT JOIN DMA._OrderExpireTerms expiry ON expiry._OrderExpireTermID=o.OrderExpireTermID
LEFT JOIN DMA._ExecutionTerms term ON term._ExecutionTermID=o.ExecutionTermID
OUTER APPLY(SELECT TOP(1) lb.Code FROM DMA.LocalBrokers lb
 LEFT JOIN DMA.LocalBrokerMarkets lbm ON lbm.LocalBrokerID=lb.LocalBrokerID AND lbm.MarketID=s.MarketID
 WHERE lb.LocalBrokerID=o.LocalBrokerID
 ORDER BY CASE WHEN lbm.B2BBrokerID=o.B2BBrokerID THEN 0 WHEN lbm.B2BBrokerID IS NULL THEN 1 ELSE 2 END,
          lbm.DefaultForDMA DESC,lbm.LocalBrokerMarketID) localBroker
OUTER APPLY(SELECT SUM(CONVERT(bigint,ISNULL(e.LastShares,0))) AS ExecutedQuantity,COUNT_BIG(*) AS ExecutionCount
 FROM DMA.Executions e WHERE e.OrderID=o.OrderID) executions;
GO

CREATE OR ALTER VIEW reporting.vw_ForceCancelEligibleOrder AS
SELECT d.*
FROM reporting.vw_DmaOrderDetail d
WHERE d.B2BBrokerID<>40333 AND d.OrderStatus=N'Active' AND d.ExecutedQuantity<>d.Quantity
  AND d.SEDOL IS NOT NULL AND d.ISIN IS NOT NULL AND d.ExchangeSymbol IS NOT NULL AND d.BloombergCode IS NOT NULL;
GO

CREATE OR ALTER VIEW reporting.vw_DmaTradeExecutionFact AS
SELECT o.OrderID,o.OrderDateTime,o.RequestAccountCode,o.B2BBrokerID,b.Code AS B2BBrokerCode,
 s.SecurityID,s.MarketID,o.OrderSideID,side.NameE AS Direction,c.ISOCode AS CurrencyCode,
 s.BloombergCode,eq.CummulativeQuantity,eq.CummulativeAmount
FROM DMA.ExecutedQuantities eq
JOIN DMA.Orders o ON o.OrderID=eq.OrderID
JOIN reporting.vw_DmaSecurityDetail s ON s.SecurityID=o.SecurityID
JOIN DMA.B2BBrokers b ON b.B2BBrokerID=o.B2BBrokerID
JOIN DMA._OrderSide side ON side._OrderSideID=o.OrderSideID
JOIN DMA.Currencies c ON c.CurrencyID=o.CurrencyID;
GO

CREATE OR ALTER VIEW reporting.vw_AccountCodeDetail AS
SELECT ac.AccountCodeID,ac.AccountID,ac.MarketID,ac.AccountCodeTypeID,t.Name AS AccountCodeType,ac.Value
FROM DMA.AccountCodes ac
LEFT JOIN DMA._AccountCodeTypes t ON t.AccountCodeTypeID=ac.AccountCodeTypeID;
GO

CREATE OR ALTER VIEW reporting.vw_AccountCodeDuplicateGroup AS
SELECT ac.AccountID AS ClientID,ac.MarketID,ac.AccountCodeTypeID,t.Name AS AccountCodeType,
 COUNT_BIG(*) AS DuplicateCount,COUNT_BIG(DISTINCT ac.Value) AS DistinctValueCount,
 MIN(ac.Value) AS SampleValue,MAX(ac.AccountCodeID) AS LastAccountCodeID
FROM DMA.AccountCodes ac
JOIN DMA._AccountCodeTypes t ON t.AccountCodeTypeID=ac.AccountCodeTypeID
JOIN DMA.Markets m ON m.MarketID=ac.MarketID AND m.IsDMAEnabled=1
WHERE LOWER(REPLACE(REPLACE(t.Name,' ',''),'_','')) IN ('marketcode','cpa')
GROUP BY ac.AccountID,ac.MarketID,ac.AccountCodeTypeID,t.Name,
 CASE WHEN LOWER(REPLACE(REPLACE(t.Name,' ',''),'_',''))='marketcode' THEN '' ELSE ac.Value END
HAVING COUNT_BIG(*)>1;
GO

CREATE OR ALTER VIEW reporting.vw_LocalBrokerMarketMapping AS
SELECT lbm.LocalBrokerMarketID,lbm.MarketID,marketCode.MarketCode,lb.LocalBrokerID,lb.Code AS LocalBrokerCode,
 lb.Suspended AS LocalBrokerSuspended,lbm.B2BBrokerID,b.Code AS B2BBrokerCode,lbm.DefaultForDMA,
 lb.SecurityCodeTypeID,lb.SymbolCodeTypeID,lb.MarketCodeTypeID,lb.AccountCodeTypeID,
 lb.DestinationHubID,lb.FIXProtocolVersionID
FROM DMA.LocalBrokerMarkets lbm
JOIN DMA.Markets m ON m.MarketID=lbm.MarketID AND m.IsDMAEnabled=1
JOIN DMA.LocalBrokers lb ON lb.LocalBrokerID=lbm.LocalBrokerID
LEFT JOIN DMA.B2BBrokers b ON b.B2BBrokerID=lbm.B2BBrokerID
OUTER APPLY(SELECT MAX(mc.Value) AS MarketCode FROM DMA.MarketCodes mc
 WHERE mc.MarketID=lbm.MarketID AND mc.MarketCodeTypeID=1) marketCode;
GO

CREATE OR ALTER VIEW reporting.vw_B2BBrokerProfile AS
SELECT b.B2BBrokerID,b.Code,b.B2BHubID,h.Name AS HubName,h.Code AS HubCode,b.IsSuspended,
 b.MarketCodeTypeID,mct.Name AS MarketCodeType,b.FIXProtocolVersionID,pv.Name AS FIXProtocolVersion,
 b.ReplyWithCurrencyISOCode
FROM DMA.B2BBrokers b
LEFT JOIN DMA.B2BHubs h ON h.B2BHubID=b.B2BHubID
LEFT JOIN DMA._MarketCodeTypes mct ON mct.MarketCodeTypeID=b.MarketCodeTypeID
LEFT JOIN DMA._ProtocolVersions pv ON pv.FIXProtocolVersionID=b.FIXProtocolVersionID;
GO
CREATE OR ALTER VIEW reporting.vw_B2BBrokerConfiguration AS
SELECT B2BBrokerID,B2BBrokerConfigurationKeyID,Value FROM DMA.B2BBrokerConfigurations;
GO
CREATE OR ALTER VIEW reporting.vw_B2BBrokerMarketConfiguration AS
SELECT B2BBrokerID,MarketID,B2BBrokerMarketConfigurationKeyID FROM DMA.B2BBrokerMarketConfigurations;
GO
CREATE OR ALTER VIEW reporting.vw_B2BBrokerBehavior AS
SELECT B2BBrokerID,MarketID,B2BBrokerMarketCustomBehaviorKeyID FROM DMA.B2BBrokerMarketCustomBehaviors;
GO
CREATE OR ALTER VIEW reporting.vw_B2BBrokerLimit AS
SELECT B2BBrokerID,MarketID,MaxQuantityPerTrade,MaxAmountPerTrade,UseMinorCurrency FROM DMA.B2BBrokerMarketLimits;
GO
CREATE OR ALTER VIEW reporting.vw_B2BBrokerFixAssignment AS
SELECT B2BBrokerID,FIXMessageTemplateTypeID,FIXMessageTemplateID FROM DMA.B2BBrokerFIXTemplates;
GO

/* Historical Orders. Run in Arch_dma; reference labels remain in live DMA. */
USE [Arch_dma];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_DmaExecutionDetail AS
SELECT e.ExecutionID,e.OrderID,e.OperationNumber,e.OperationDate AS OperationTime,e.LastShares,e.Price,
 SUM(CONVERT(bigint,ISNULL(e.LastShares,0))) OVER(PARTITION BY e.OrderID ORDER BY e.OperationDate,e.ExecutionID ROWS UNBOUNDED PRECEDING) AS CumulativeQuantity,
 ROW_NUMBER() OVER(PARTITION BY e.OrderID ORDER BY e.OperationDate,e.ExecutionID) AS FillNumber
FROM DMA.Executions e;
GO
CREATE OR ALTER VIEW reporting.vw_DmaOrderDetail AS
SELECT o.OrderID,o.OrderDateTime,o.B2BBrokerID,b.Code AS B2BBrokerCode,b.B2BHubID,h.Name AS HubName,
 o.SecurityID,s.MarketID,o.LocalBrokerID,lb.Code AS LocalBrokerCode,o.RequestAccountCode,
 o.OrderSideID,side.NameE AS OrderSide,o.OrderStatusID,
 CASE WHEN o.Quantity>0 AND ISNULL(x.ExecutedQuantity,0)>=o.Quantity THEN N'Completed' ELSE os.NameE END AS OrderStatus,
 o.FIXStatusID,fs.NameE AS FIXStatus,o.Quantity,o.Price,ISNULL(x.ExecutedQuantity,0) AS ExecutedQuantity,
 ISNULL(x.ExecutionCount,0) AS ExecutionCount,o.OrderExpireTermID,expiry.NameE AS OrderExpiryTerm,
 o.ExpireDate,o.ExecutionTermID,term.NameE AS ExecutionTerm,o.CurrencyID,o.RejectReason,o.NewOrderFIXMessage,
 s.BloombergCode,s.ReutersID,s.SEDOL,s.ISIN,s.ExchangeSymbol
FROM DMA.Orders o
JOIN [DMA].reporting.vw_DmaSecurityDetail s ON s.SecurityID=o.SecurityID
JOIN [DMA].DMA.B2BBrokers b ON b.B2BBrokerID=o.B2BBrokerID
LEFT JOIN [DMA].DMA.B2BHubs h ON h.B2BHubID=b.B2BHubID
JOIN [DMA].DMA._OrderStatus os ON os._OrderStatusID=o.OrderStatusID
JOIN [DMA].DMA._FIXStatus fs ON fs._FIXStatusID=o.FIXStatusID
JOIN [DMA].DMA._OrderSide side ON side._OrderSideID=o.OrderSideID
LEFT JOIN [DMA].DMA._OrderExpireTerms expiry ON expiry._OrderExpireTermID=o.OrderExpireTermID
LEFT JOIN [DMA].DMA._ExecutionTerms term ON term._ExecutionTermID=o.ExecutionTermID
LEFT JOIN [DMA].DMA.LocalBrokers lb ON lb.LocalBrokerID=o.LocalBrokerID
OUTER APPLY(SELECT SUM(CONVERT(bigint,ISNULL(e.LastShares,0))) AS ExecutedQuantity,COUNT_BIG(*) AS ExecutionCount
 FROM DMA.Executions e WHERE e.OrderID=o.OrderID) x;
GO

/* ET identity views. Run this section in BS. */
USE [BS];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_EtBrokerIdentity AS
SELECT DISTINCT eb.Code,eb.B2BBrokerID,eb.AccountsBrokerID,ib.NameE AS InternationalBrokerName,
 eb.AccountsAdviserID,adv.NameE AS AdviserName
FROM dbo.ETB2bbrokers eb
LEFT JOIN dbo.ETAccountsBrokers ib ON ib.AccountsBrokerID=eb.AccountsBrokerID
LEFT JOIN dbo.ETAccountsAdvisers adv ON adv.AccountsAdviserID=eb.AccountsAdviserID;
GO
CREATE OR ALTER VIEW reporting.vw_EtClientIdentity AS
SELECT ClientID,NameE AS ClientName FROM dbo.ETclients;
GO

/* ATDL. Run this section in PostTrade. */
USE [PostTrade];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_AtdlExecutionDetail AS
SELECT o.OrderID,o.OrderDateTime,o.B2BBrokerCode,o.Currency,o.AccessCode,o.TradingCode,o.MarketCode,
 o.SecurityCodeValue,o.SecurityCodeTypeID,o.OrderSideID,e.LastShares,e.Price,
 CONVERT(decimal(38,8),e.LastShares)*CONVERT(decimal(38,10),e.Price) AS LocalAmount
FROM pti.Orders o JOIN pti.Executions e ON e.OrderID=o.OrderID;
GO

/* DMA stream performance. */
USE [DMAstream];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_DmaMessagePerformanceFact AS
SELECT [Timestamp],ReceivedClOrdID,MessageCorrelationID,ReceivedMessageType,OrderID,ServiceName,
 ProcessingTime,ServiceSequenece,ReceivedMsgDirection,GeneratedExecutionType
FROM DMAStream.DMAServicesMessages;
GO

USE [Arch_dmastream];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_DmaMessagePerformanceFact AS
SELECT [Timestamp],ReceivedClOrdID,MessageCorrelationID,ReceivedMessageType,OrderID,ServiceName,
 ProcessingTime,ServiceSequenece,ReceivedMsgDirection,GeneratedExecutionType
FROM DMAStream.DMAServicesMessages;
GO

/* Router views: deploy the matching pair in each OrderRouter_RorIn,
   OrderRouter_BlpIn and OrderRouter_FdsIn database. */
USE [OrderRouter_RorIn];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_RouterMappings AS
SELECT B2BBrokerCode,MarketCode,CONVERT(varchar(50),SecurityCode) AS SecurityCode,
 HandleInstruction,TargetSystemID,CONVERT(varchar(50),AccountCode) AS AccountCode
FROM OrderRouter.RoutingConfigurations;
GO
CREATE OR ALTER VIEW reporting.vw_RouterBrokers AS
SELECT BrokerID,BrokerCode,MatchingMarketCodeTypeID,MatchingSecurityCodeTypeID
FROM OrderRouter.B2BBrokers;
GO

USE [OrderRouter_BlpIn];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_RouterMappings AS
SELECT B2BBrokerCode,MarketCode,CONVERT(varchar(50),SecurityCode) AS SecurityCode,HandleInstruction,
 TargetSystemID,CONVERT(varchar(50),AccountCode) AS AccountCode FROM OrderRouter.RoutingConfigurations;
GO
CREATE OR ALTER VIEW reporting.vw_RouterBrokers AS
SELECT BrokerID,BrokerCode,MatchingMarketCodeTypeID,MatchingSecurityCodeTypeID FROM OrderRouter.B2BBrokers;
GO

USE [OrderRouter_FdsIn];
GO
IF SCHEMA_ID(N'reporting') IS NULL EXEC(N'CREATE SCHEMA reporting AUTHORIZATION dbo');
GO
CREATE OR ALTER VIEW reporting.vw_RouterMappings AS
SELECT B2BBrokerCode,MarketCode,CONVERT(varchar(50),SecurityCode) AS SecurityCode,HandleInstruction,
 TargetSystemID,CONVERT(varchar(50),AccountCode) AS AccountCode FROM OrderRouter.RoutingConfigurations;
GO
CREATE OR ALTER VIEW reporting.vw_RouterBrokers AS
SELECT BrokerID,BrokerCode,MatchingMarketCodeTypeID,MatchingSecurityCodeTypeID FROM OrderRouter.B2BBrokers;
GO

/* Optional monitoring definition wrapper, when DMA.Monitoring.Cards exists. */
USE [DMA];
GO
IF OBJECT_ID(N'DMA.Monitoring.Cards',N'U') IS NOT NULL
 EXEC(N'CREATE OR ALTER VIEW reporting.vw_MonitoringCardDefinition AS SELECT Id,CardTitle,Threshold,StatusId,IsFrequentlySchedule,ScheduleFrequency,FrequantlyFromDateTime,FrequantlyToDateTime,ScheduleDateTime,ScheduleQuery,DetailedQuery FROM Monitoring.Cards');
GO

/* Run after replacing DOMAIN\PortalService with the approved service identity. */
-- GRANT SELECT ON SCHEMA::reporting TO [DOMAIN\PortalService];

/* Validation examples (run in the owning database):
   SELECT TOP(10) * FROM reporting.vw_DmaOrderDetail ORDER BY OrderDateTime DESC;
   SELECT TOP(10) * FROM reporting.vw_ForceCancelEligibleOrder ORDER BY OrderID DESC;
   SELECT TOP(10) * FROM reporting.vw_AtdlExecutionDetail ORDER BY OrderDateTime DESC;
*/
