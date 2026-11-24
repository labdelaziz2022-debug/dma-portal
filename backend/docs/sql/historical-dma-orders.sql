-- Exact compatibility-server Orders list query, generated from findOrders.
-- Representative one-day range; replace dates/database names for your deployment.
-- End is EXCLUSIVE. Filters/sort are dynamically parameterized in the portal.
-- This sample applies the non-Saudi market wall; do not widen a user's scope.
-- All SELECTs are read-only. No schema or permission changes.
USE [Arch_dma];
GO
DECLARE @FetchLimit int = 100;
DECLARE @Offset int = 0;
DECLARE @FromUtc varchar(33) = '2026-11-12T00:00:00.000Z';
DECLARE @ToUtc varchar(33) = '2026-11-13T00:00:00.000Z';

SELECT
      COUNT_BIG(*) OVER () AS totalCount,
      SUM(CONVERT(bigint, ISNULL(o.Quantity, 0))) OVER () AS totalOrderedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executedQuantity, 0))) OVER () AS totalExecutedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executionCount, 0))) OVER () AS totalExecutionCount,
      SUM(CONVERT(bigint, CASE WHEN o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity THEN 1 ELSE 0 END)) OVER () AS totalCompletedOrders,
      o.OrderID AS orderId,
      s.MarketID AS marketId,
      s.SecurityID AS securityId,
      oss.NameE AS orderType,
      h.Name AS hubName,
      b.Code AS b2bBroker,etClient.clientName AS clientName,etClientKey.clientId,etBroker.internationalBrokerId,etBroker.internationalBrokerName,etBroker.adviserName,
      localBroker.Code AS localBrokerCode,
      o.RequestAccountCode AS account,
      o.Quantity AS quantity,
      o.Price AS price,
      ISNULL(executions.executedQuantity, 0) AS executedQuantity,
      ISNULL(executions.executionCount, 0) AS executionCount,
      CASE
        WHEN o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity
          THEN 'Completed'
        ELSE os.NameE
      END AS orderStatus,
      f.NameE AS fixStatus,
      expiryTerm.NameE AS orderExpiryTerm,
      o.ExpireDate AS expiryDate,
      executionTerm.NameE AS executionTerm,
      o.OrderDateTime AS orderTime,
      codes.bloombergCode AS bloombergCode,
      codes.reutersId AS reutersId,
      codes.sedol AS sedol,
      codes.isin AS isin,
      codes.exchangeSymbol AS exchangeSymbol,
      o.RejectReason AS rejectReason
    FROM dma.Orders o
    INNER JOIN [DMA].dma.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN [DMA].dma.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN [DMA].dma.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    LEFT JOIN [DMA].dma.B2BHubs h ON h.B2BHubID = b.B2BHubID
    INNER JOIN [DMA].dma._OrderStatus os ON os._OrderStatusID = o.OrderStatusID
    INNER JOIN [DMA].dma._FIXStatus f ON f._FIXStatusID = o.FIXStatusID
    INNER JOIN [DMA].dma._OrderSide oss ON oss._OrderSideID = o.OrderSideID
    LEFT JOIN [DMA].dma._OrderExpireTerms expiryTerm
      ON expiryTerm._OrderExpireTermID = o.OrderExpireTermID
    LEFT JOIN [DMA].dma._ExecutionTerms executionTerm
      ON executionTerm._ExecutionTermID = o.ExecutionTermID
    OUTER APPLY (
      SELECT TOP (1) lb.Code
      FROM [DMA].dma.LocalBrokers lb
      LEFT JOIN [DMA].dma.LocalBrokerMarkets lbm
        ON lbm.LocalBrokerID = lb.LocalBrokerID
        AND lbm.MarketID = s.MarketID
      WHERE lb.LocalBrokerID = o.LocalBrokerID
      ORDER BY
        CASE WHEN lbm.B2BBrokerID = o.B2BBrokerID THEN 0 WHEN lbm.B2BBrokerID IS NULL THEN 1 ELSE 2 END,
        lbm.DefaultForDMA DESC,
        lbm.LocalBrokerMarketID
    ) localBroker
    OUTER APPLY (
      SELECT
        SUM(CONVERT(bigint, ISNULL(e.LastShares, 0))) AS executedQuantity,
        COUNT_BIG(*) AS executionCount
      FROM dma.Executions e
      WHERE e.OrderID = o.OrderID
    ) executions
    OUTER APPLY (
      SELECT
        MAX(CASE WHEN sc.SecurityCodeTypeID = 2 THEN sc.Value END) AS sedol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 4 THEN sc.Value END) AS isin,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 5 THEN sc.Value END) AS reutersId,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 8 THEN sc.Value END) AS exchangeSymbol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 10 THEN sc.Value END) AS bloombergCode
      FROM [DMA].dma.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
    ) codes
    OUTER APPLY (SELECT
 CASE WHEN COUNT(*)=1 THEN MAX(mapping.AccountsBrokerID) END AS internationalBrokerId,
 CASE WHEN COUNT(*)=1 THEN MAX(mapping.AccountsAdviserID) END AS adviserId,
 CASE WHEN COUNT(*)=1 THEN MAX(ib.name) END AS internationalBrokerName,
 CASE WHEN COUNT(*)=1 THEN MAX(adviser.name) END AS adviserName
 FROM (SELECT DISTINCT B2BBrokerID,AccountsBrokerID,AccountsAdviserID FROM [BS].dbo.ETB2bbrokers WHERE Code COLLATE DATABASE_DEFAULT = b.Code COLLATE DATABASE_DEFAULT) mapping
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END AS name FROM [BS].dbo.ETAccountsBrokers WHERE AccountsBrokerID=mapping.AccountsBrokerID) ib
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END AS name FROM [BS].dbo.ETAccountsAdvisers WHERE AccountsAdviserID=mapping.AccountsAdviserID) adviser) etBroker
    OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ac.AccountID)=1 THEN MIN(ac.AccountID) END AS clientId
 FROM [DMA].DMA.AccountCodes ac WHERE ac.Value COLLATE DATABASE_DEFAULT=o.RequestAccountCode COLLATE DATABASE_DEFAULT AND (ac.MarketID=s.MarketID OR ac.MarketID IS NULL)) etClientKey
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ec.NameE)=1 THEN MIN(ec.NameE) END AS clientName FROM [BS].dbo.ETclients ec WHERE ec.ClientID=etClientKey.clientId) etClient
    WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
      AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
      AND s.MarketID <> 14
    ORDER BY o.OrderID DESC
    OFFSET @Offset ROWS FETCH NEXT @FetchLimit ROWS ONLY
    OPTION (RECOMPILE)
