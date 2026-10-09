import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import { normalizeBrokerLabel } from '../mockData/b2brokers';
import { dollarRates, marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase, tradeAnalysisDatabase } from './sqlServer';

export type AnalysisSource = 'today' | 'historical';

export interface AnalysisSqlFilters {
  source: AnalysisSource;
  fromUtc: Date;
  toUtc: Date;
  rawCode?: string;
  marketId?: number;
  direction?: 'Buy' | 'Sell';
  securitySearch?: string;
  ibOrClientList?: string;
  fundManagerId?: number;
  excludeSaudiMarket?: boolean;
}

export interface SqlAnalysisRow {
  broker: string;
  rawB2BrokerCode: string;
  b2bBrokerId: number;
  accountsBrokerId: number;
  accountsAdviserId: number | null;
  bloomberg: string;
  securityId: number;
  direction: 'Buy' | 'Sell';
  marketName: string;
  marketId: number;
  currencyCode: string;
  dollarRate: number;
  totalAmountLocalCurrency: number;
  totalAmountUSD: number;
  quantity: number;
}

interface UnknownRow {
  [key: string]: unknown;
}

function numberValue(value: unknown): number {
  const converted = Number(value ?? 0);
  return Number.isFinite(converted) ? converted : 0;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function quotedDatabase(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`Invalid SQL Server database identifier '${name}'.`);
  }
  return `[${name}]`;
}

/**
 * Loads executed turnover from DMA (today) or Arch_dma (historical).
 * The archive contains transactional rows but not every current lookup, so
 * broker/security/side reference values are resolved from the live DMA DB on
 * the same read-only availability-group listener.
 */
export async function findTradeAnalysisRows(filters: AnalysisSqlFilters): Promise<SqlAnalysisRow[]> {
  const pool = await getSqlPool(tradeAnalysisDatabase(filters.source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const request = pool
    .request()
    .input('FromUtc', sql.VarChar(33), filters.fromUtc.toISOString())
    .input('ToUtc', sql.VarChar(33), filters.toUtc.toISOString());

  const predicates = [
    'e.OperationDate >= CONVERT(datetime2, @FromUtc, 127)',
    'e.OperationDate < CONVERT(datetime2, @ToUtc, 127)',
    'ISNULL(e.LastShares, 0) > 0'
  ];

  if (filters.rawCode) {
    request.input('RawCode', sql.NVarChar(256), filters.rawCode);
    predicates.push('b.Code = @RawCode');
  }
  if (filters.marketId !== undefined) {
    request.input('MarketID', sql.Int, filters.marketId);
    predicates.push('s.MarketID = @MarketID');
  }
  if (filters.direction) {
    request.input('Direction', sql.NVarChar(20), filters.direction);
    predicates.push('side.NameE = @Direction');
  }
  if (filters.securitySearch) {
    request.input('SecuritySearch', sql.NVarChar(256), `%${filters.securitySearch}%`);
    predicates.push('codes.bloomberg LIKE @SecuritySearch');
  }
  if (filters.excludeSaudiMarket) {
    predicates.push('s.MarketID <> 14');
  }

  const result = await request.query<UnknownRow>(`
    SELECT
      b.Code AS rawB2BrokerCode,
      b.B2BBrokerID AS b2bBrokerId,
      s.SecurityID AS securityId,
      s.MarketID AS marketId,
      side.NameE AS direction,
      ISNULL(codes.bloomberg, CONVERT(varchar(30), s.SecurityID)) AS bloomberg,
      SUM(CONVERT(bigint, e.LastShares)) AS quantity,
      SUM(CONVERT(decimal(38, 6), e.LastShares) * CONVERT(decimal(38, 10), e.Price)) AS totalAmountLocalCurrency
    FROM DMA.Executions e
    INNER JOIN DMA.Orders o ON o.OrderID = e.OrderID
    INNER JOIN ${liveReferenceDb}.DMA.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN ${liveReferenceDb}.DMA.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN ${liveReferenceDb}.DMA.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    INNER JOIN ${liveReferenceDb}.DMA._OrderSide side ON side._OrderSideID = o.OrderSideID
    OUTER APPLY (
      SELECT MAX(sc.Value) AS bloomberg
      FROM ${liveReferenceDb}.DMA.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
        AND sc.SecurityCodeTypeID = 10
    ) codes
    WHERE ${predicates.join('\n      AND ')}
    GROUP BY
      b.Code, b.B2BBrokerID, s.SecurityID, s.MarketID, side.NameE, codes.bloomberg
    OPTION (RECOMPILE)
  `);

  let rows = result.recordset.map((row): SqlAnalysisRow => {
    const marketId = numberValue(row.marketId);
    const market = markets.find((item) => item.marketId === marketId);
    const currencyCode = market?.currencyCode ?? 'USD';
    const dollarRate = dollarRates[currencyCode] ?? 1;
    const totalAmountLocalCurrency = numberValue(row.totalAmountLocalCurrency);
    const rawB2BrokerCode = textValue(row.rawB2BrokerCode, '—');
    return {
      broker: normalizeBrokerLabel(rawB2BrokerCode),
      rawB2BrokerCode,
      b2bBrokerId: numberValue(row.b2bBrokerId),
      // The production DMA.B2BBrokers table does not expose the historical
      // AccountsBroker mapping. Keep the live connection id as the stable
      // grouping key instead of fabricating an account-master relationship.
      accountsBrokerId: numberValue(row.b2bBrokerId),
      accountsAdviserId: null,
      bloomberg: textValue(row.bloomberg, textValue(row.securityId)),
      securityId: numberValue(row.securityId),
      direction: textValue(row.direction).toLowerCase() === 'sell' ? 'Sell' : 'Buy',
      marketName: market?.code ?? marketCodeOf(marketId),
      marketId,
      currencyCode,
      dollarRate,
      totalAmountLocalCurrency,
      totalAmountUSD: dollarRate > 0 ? totalAmountLocalCurrency / dollarRate : 0,
      quantity: numberValue(row.quantity)
    };
  });

  const listText = filters.ibOrClientList?.trim().toLowerCase();
  if (listText) {
    const listNumber = Number(listText);
    rows = rows.filter((row) =>
      Number.isFinite(listNumber)
        ? row.b2bBrokerId === listNumber
        : row.rawB2BrokerCode.toLowerCase().includes(listText) || row.broker.toLowerCase().includes(listText)
    );
  }
  if (filters.fundManagerId !== undefined) {
    // There is no AccountsAdviserID relationship in this production schema.
    // A requested fund-manager filter therefore returns no misleading rows.
    rows = [];
  }

  return rows.sort(
    (a, b) => b.totalAmountUSD - a.totalAmountUSD || a.broker.localeCompare(b.broker) || a.bloomberg.localeCompare(b.bloomberg)
  );
}

export function asTradeAnalysisDatabaseError(error: unknown): AppError {
  logOperationalError('Trade Analysis SQL Server query failed:', error);
  return new AppError(503, 'The live Trade Analysis database is temporarily unavailable.');
}
