-- Native ASP.NET Orders variant (Migration:NativeOrders=true).
-- Read-only representative one-day range. End is EXCLUSIVE.
-- Replace database/date parameters for your deployment; preserve user scope.
USE [Arch_dma];
GO
DECLARE @FromUtc datetime2='2026-11-12T00:00:00';
DECLARE @ToUtc datetime2='2026-11-13T00:00:00';
DECLARE @FetchLimit int=100, @Offset int=0, @ShowClientNames int=0;

    SELECT
      COUNT_BIG(*) OVER () AS totalCount,
      SUM(CONVERT(bigint, ISNULL(o.Quantity, 0))) OVER () AS totalOrderedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executedQuantity, 0))) OVER () AS totalExecutedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executionCount, 0))) OVER () AS totalExecutionCount,
      SUM(CONVERT(bigint, CASE WHEN o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity THEN 1 ELSE 0 END)) OVER () AS totalCompletedOrders,
      o.OrderID AS orderId,
      s.MarketID AS marketId,
      CASE s.MarketID WHEN 1 THEN 'EGX' WHEN 2 THEN 'GDR' WHEN 3 THEN 'ADX' WHEN 4 THEN 'DFM' WHEN 7 THEN 'KWT' WHEN 9 THEN 'NASDAQ' WHEN 10 THEN 'OMAN' WHEN 11 THEN 'QSE' WHEN 14 THEN 'KSA' WHEN 18 THEN 'Nile' ELSE CONVERT(varchar(20),s.MarketID) END AS market,
      s.SecurityID AS securityId,
      oss.NameE AS orderType,
      h.Name AS hubName,
      b.Code AS b2bBroker,etBroker.internationalBrokerId,etBroker.internationalBrokerName,etBroker.adviserName,
      CASE WHEN @ShowClientNames=1 THEN etClient.clientName END AS clientName,
      CASE WHEN @ShowClientNames=1 THEN etClientKey.clientId END AS clientId,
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
    OUTER APPLY(SELECT CASE WHEN COUNT(*)=1 THEN MAX(mapping.AccountsBrokerID) END AS internationalBrokerId,
      CASE WHEN COUNT(*)=1 THEN MAX(ib.name) END AS internationalBrokerName,
      CASE WHEN COUNT(*)=1 THEN MAX(adv.name) END AS adviserName
      FROM (SELECT DISTINCT B2BBrokerID,AccountsBrokerID,AccountsAdviserID FROM [BS].dbo.ETB2bbrokers WHERE Code COLLATE DATABASE_DEFAULT=b.Code COLLATE DATABASE_DEFAULT) mapping
      OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END name FROM [BS].dbo.ETAccountsBrokers WHERE AccountsBrokerID=mapping.AccountsBrokerID) ib
      OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END name FROM [BS].dbo.ETAccountsAdvisers WHERE AccountsAdviserID=mapping.AccountsAdviserID) adv) etBroker
    OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ac.AccountID)=1 THEN MIN(ac.AccountID) END clientId FROM [DMA].DMA.AccountCodes ac
      WHERE ac.Value COLLATE DATABASE_DEFAULT=o.RequestAccountCode COLLATE DATABASE_DEFAULT AND (ac.MarketID=s.MarketID OR ac.MarketID IS NULL)) etClientKey
    OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ec.NameE)=1 THEN MIN(ec.NameE) END clientName FROM [BS].dbo.ETclients ec WHERE ec.ClientID=etClientKey.clientId) etClient
    WHERE o.OrderDateTime>=@FromUtc AND o.OrderDateTime<@ToUtc AND s.MarketID<>14
    ORDER BY o.OrderID DESC
    OFFSET @Offset ROWS FETCH NEXT @FetchLimit ROWS ONLY
    OPTION (RECOMPILE)
