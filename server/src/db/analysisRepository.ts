import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import { normalizeBrokerLabel } from '../mockData/b2brokers';
import { marketCodeOf, markets } from '../mockData/reference';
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

/** Only quoted identifiers may enter the SQL text; values remain bound parameters. */
export function currencyRatesView(): string {
  // Same live SQL source as the established Trade Analysis report. Overrides
  // support other deployments without making this existing source opt-in.
  const configured = process.env.SQL_CURRENCY_RATES_VIEW?.trim()
    || '[EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates';
  const parts = configured.split('.').map(part => part.startsWith('[') && part.endsWith(']') ? part.slice(1, -1) : part);
  if (parts.length < 2 || parts.length > 4 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new AppError(503, 'SQL_CURRENCY_RATES_VIEW must be a two-, three- or four-part SQL view name.');
  }
  return parts.map(part => `[${part}]`).join('.');
}

/**
 * Loads cumulative executed turnover and SQL-converted USD from DMA (today) or Arch_dma (historical).
 * The archive contains transactional rows but not every current lookup, so
 * broker/security/side reference values are resolved from the live DMA DB on
 * the same read-only availability-group listener.
 */
async function findTradeAnalysisChunk(filters: AnalysisSqlFilters): Promise<SqlAnalysisRow[]> {
  const ratesView = currencyRatesView();
  const pool = await getSqlPool(tradeAnalysisDatabase(filters.source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const request = pool
    .request()
    .input('FromUtc', sql.VarChar(33), filters.fromUtc.toISOString())
    .input('ToUtc', sql.VarChar(33), filters.toUtc.toISOString());

  const predicates = [
    'o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)',
    'o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)'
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
    WITH Rates AS (
      SELECT shortnamee, COUNT_BIG(*) AS rateCount, MIN(CONVERT(decimal(28,12),DollarRate)) AS DollarRate
      FROM ${ratesView} GROUP BY shortnamee
    )
    SELECT
      b.Code AS rawB2BrokerCode,
      b.B2BBrokerID AS b2bBrokerId,
      s.SecurityID AS securityId,
      s.MarketID AS marketId,
      side.NameE AS direction,
      codes.bloomberg AS bloomberg,
      c.ISOCode AS currencyCode,
      cr.DollarRate AS dollarRate,
      cr.rateCount AS rateCount,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeQuantity)) AS quantity,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeAmount)) AS totalAmountLocalCurrency,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeAmount) / NULLIF(cr.DollarRate, 0)) AS totalAmountUSD
    FROM DMA.ExecutedQuantities eq
    INNER JOIN DMA.Orders o ON o.OrderID = eq.OrderID
    INNER JOIN ${liveReferenceDb}.DMA.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN ${liveReferenceDb}.DMA.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN ${liveReferenceDb}.DMA.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    INNER JOIN ${liveReferenceDb}.DMA._OrderSide side ON side._OrderSideID = o.OrderSideID
    INNER JOIN ${liveReferenceDb}.DMA.Currencies c ON c.CurrencyID = o.CurrencyID
    LEFT JOIN Rates cr ON cr.shortnamee = c.ISOCode COLLATE Arabic_CI_AI
    OUTER APPLY (
      SELECT MAX(sc.Value) AS bloomberg
      FROM ${liveReferenceDb}.DMA.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
        AND sc.SecurityCodeTypeID = 10
    ) codes
    WHERE ${predicates.join('\n      AND ')}
    GROUP BY
      b.Code, b.B2BBrokerID, s.SecurityID, s.MarketID, side.NameE, codes.bloomberg, c.ISOCode, cr.DollarRate, cr.rateCount
    HAVING SUM(eq.CummulativeAmount) > 0
    OPTION (RECOMPILE)
  `);

  let rows = result.recordset.map((row): SqlAnalysisRow => {
    const marketId = numberValue(row.marketId);
    const market = markets.find((item) => item.marketId === marketId);
    const currencyCode = textValue(row.currencyCode);
    const dollarRate = numberValue(row.dollarRate);
    if (numberValue(row.rateCount) !== 1 || dollarRate <= 0 || row.totalAmountUSD == null || !Number.isFinite(Number(row.totalAmountUSD))) {
      throw new AppError(503, 'Trade Analysis SQL currency rates are missing, duplicated or invalid for the selected turnover.');
    }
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
      bloomberg: textValue(row.bloomberg),
      securityId: numberValue(row.securityId),
      direction: textValue(row.direction).toLowerCase() === 'sell' ? 'Sell' : 'Buy',
      marketName: market?.code ?? marketCodeOf(marketId),
      marketId,
      currencyCode,
      dollarRate,
      totalAmountLocalCurrency,
      totalAmountUSD: numberValue(row.totalAmountUSD),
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

export async function findTradeAnalysisRows(filters: AnalysisSqlFilters): Promise<SqlAnalysisRow[]> {
  // Bound archive work per query, then merge the same dimensions across batches.
  const grouped = new Map<string,SqlAnalysisRow>();
  const step = 7*86400000;
  for(let start=filters.fromUtc.getTime();start<filters.toUtc.getTime();start+=step) {
    const rows=await findTradeAnalysisChunk({...filters,fromUtc:new Date(start),toUtc:new Date(Math.min(start+step,filters.toUtc.getTime()))});
    for(const row of rows) {
      const key=JSON.stringify([row.b2bBrokerId,row.securityId,row.marketId,row.direction,row.currencyCode,row.dollarRate,row.bloomberg]);
      const existing=grouped.get(key);
      if(existing){existing.quantity+=row.quantity;existing.totalAmountLocalCurrency+=row.totalAmountLocalCurrency;existing.totalAmountUSD+=row.totalAmountUSD;}
      else grouped.set(key,{...row});
    }
  }
  return [...grouped.values()].sort((a,b)=>b.totalAmountUSD-a.totalAmountUSD||a.broker.localeCompare(b.broker)||a.bloomberg.localeCompare(b.bloomberg));
}

export function asTradeAnalysisDatabaseError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  logOperationalError('Trade Analysis SQL Server query failed:', error);
  return new AppError(503, 'The live Trade Analysis database is temporarily unavailable.');
}
