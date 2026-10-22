-- Review-only, read-only baseline. Run on the approved PostTrade connection.
-- This does not create objects or configure linked servers.
-- Reporting basis matches the supplied query: ORDER date, not execution date.
DECLARE @FromDate date = '2026-10-21';
DECLARE @ToDateExclusive date = DATEADD(day, 1, @FromDate);

SELECT
    CAST(o.OrderDateTime AS date) AS OrderDate,
    o.B2BBrokerCode,
    o.Currency,
    o.AccessCode,
    o.TradingCode,
    o.MarketCode,
    o.SecurityCodeValue AS SourceSecurityCode,
    o.SecurityCodeTypeID AS SourceSecurityCodeTypeID,
    COUNT_BIG(DISTINCT o.OrderID) AS ExecutedOrderCount,
    COUNT_BIG(*) AS ExecutionRowCount,
    SUM(e.LastShares) AS ExecutedQuantity,
    SUM(e.LastShares * e.Price) AS AmountLocal
FROM pti.Orders AS o
INNER JOIN pti.Executions AS e ON e.OrderID = o.OrderID
WHERE o.OrderDateTime >= @FromDate
  AND o.OrderDateTime < @ToDateExclusive
GROUP BY
    CAST(o.OrderDateTime AS date),
    o.B2BBrokerCode,
    o.Currency,
    o.AccessCode,
    o.TradingCode,
    o.MarketCode,
    o.SecurityCodeValue,
    o.SecurityCodeTypeID
ORDER BY OrderDate DESC, o.B2BBrokerCode DESC;

-- USD and Bloomberg enrichment intentionally await approved reference sources.
-- Confirm execution correction/bust semantics and numeric precision with the DBA
-- before treating this baseline as finalized financial reporting.
