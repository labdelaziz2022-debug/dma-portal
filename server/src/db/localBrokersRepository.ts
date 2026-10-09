import { logOperationalError } from '../lib/logging';
import { AppError } from '../lib/errors';
import { marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase } from './sqlServer';

export interface SqlLocalBrokerMarketRow {
  localBrokerMarketId: string;
  marketId: number;
  market: string;
  marketName: string;
  localBrokerId: string;
  localBrokerCode: string;
  localBrokerSuspended: boolean;
  b2bBrokerId: string | null;
  b2bBroker: string | null;
  isDefault: boolean;
  securityCodeTypeId: string | null;
  symbolCodeTypeId: string | null;
  marketCodeTypeId: string | null;
  accountCodeTypeId: string | null;
  destinationHubId: string | null;
  fixProtocolVersionId: string | null;
}

interface UnknownRow {
  [key: string]: unknown;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function nullableText(value: unknown): string | null {
  const text = textValue(value);
  return text || null;
}

function numberValue(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export async function findLocalBrokerMarkets(): Promise<SqlLocalBrokerMarketRow[]> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT
      lbm.LocalBrokerMarketID AS localBrokerMarketId,
      lbm.MarketID AS marketId,
      marketCode.marketCode,
      lb.LocalBrokerID AS localBrokerId,
      lb.Code AS localBrokerCode,
      lb.Suspended AS localBrokerSuspended,
      lbm.B2BBrokerID AS b2bBrokerId,
      b.Code AS b2bBroker,
      lbm.DefaultForDMA AS isDefault,
      lb.SecurityCodeTypeID AS securityCodeTypeId,
      lb.SymbolCodeTypeID AS symbolCodeTypeId,
      lb.MarketCodeTypeID AS marketCodeTypeId,
      lb.AccountCodeTypeID AS accountCodeTypeId,
      lb.DestinationHubID AS destinationHubId,
      lb.FIXProtocolVersionID AS fixProtocolVersionId
    FROM DMA.LocalBrokerMarkets lbm
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = lbm.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN DMA.LocalBrokers lb ON lb.LocalBrokerID = lbm.LocalBrokerID
    LEFT JOIN DMA.B2BBrokers b ON b.B2BBrokerID = lbm.B2BBrokerID
    OUTER APPLY (
      SELECT MAX(mc.Value) AS marketCode
      FROM DMA.MarketCodes mc
      WHERE mc.MarketID = lbm.MarketID
        AND mc.MarketCodeTypeID = 1
    ) marketCode
    ORDER BY lbm.MarketID, lbm.DefaultForDMA DESC, lb.Code, b.Code
  `);

  return result.recordset.map((row) => {
    const marketId = numberValue(row.marketId);
    const market = markets.find((candidate) => candidate.marketId === marketId);
    const marketCode = textValue(row.marketCode, market?.code ?? marketCodeOf(marketId));
    return {
      localBrokerMarketId: textValue(row.localBrokerMarketId),
      marketId,
      market: marketCode,
      marketName: market?.name ?? `${marketCode} market`,
      localBrokerId: textValue(row.localBrokerId),
      localBrokerCode: textValue(row.localBrokerCode, '—'),
      localBrokerSuspended: Boolean(row.localBrokerSuspended),
      b2bBrokerId: nullableText(row.b2bBrokerId),
      b2bBroker: nullableText(row.b2bBroker),
      isDefault: Boolean(row.isDefault),
      securityCodeTypeId: nullableText(row.securityCodeTypeId),
      symbolCodeTypeId: nullableText(row.symbolCodeTypeId),
      marketCodeTypeId: nullableText(row.marketCodeTypeId),
      accountCodeTypeId: nullableText(row.accountCodeTypeId),
      destinationHubId: nullableText(row.destinationHubId),
      fixProtocolVersionId: nullableText(row.fixProtocolVersionId)
    };
  });
}

export function asLocalBrokersDatabaseError(error: unknown): AppError {
  logOperationalError('Local Brokers SQL Server query failed:', error);
  return new AppError(503, 'The Local Brokers lookup is temporarily unavailable.');
}
