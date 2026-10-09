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
      b.Code AS b2bBroker,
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
    INNER JOIN {{REFERENCE_DATABASE}}.dma.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN {{REFERENCE_DATABASE}}.dma.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN {{REFERENCE_DATABASE}}.dma.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    LEFT JOIN {{REFERENCE_DATABASE}}.dma.B2BHubs h ON h.B2BHubID = b.B2BHubID
    INNER JOIN {{REFERENCE_DATABASE}}.dma._OrderStatus os ON os._OrderStatusID = o.OrderStatusID
    INNER JOIN {{REFERENCE_DATABASE}}.dma._FIXStatus f ON f._FIXStatusID = o.FIXStatusID
    INNER JOIN {{REFERENCE_DATABASE}}.dma._OrderSide oss ON oss._OrderSideID = o.OrderSideID
    LEFT JOIN {{REFERENCE_DATABASE}}.dma._OrderExpireTerms expiryTerm
      ON expiryTerm._OrderExpireTermID = o.OrderExpireTermID
    LEFT JOIN {{REFERENCE_DATABASE}}.dma._ExecutionTerms executionTerm
      ON executionTerm._ExecutionTermID = o.ExecutionTermID
    OUTER APPLY (
      SELECT TOP (1) lb.Code
      FROM {{REFERENCE_DATABASE}}.dma.LocalBrokers lb
      LEFT JOIN {{REFERENCE_DATABASE}}.dma.LocalBrokerMarkets lbm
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
      FROM {{REFERENCE_DATABASE}}.dma.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
    ) codes
    WHERE {{PREDICATES}}
    ORDER BY {{SORT}}
    OFFSET @Offset ROWS FETCH NEXT @FetchLimit ROWS ONLY
