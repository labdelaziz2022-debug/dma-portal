import { getSqlPool, ordersDatabase, dmaEtViewsEnabled } from './sqlServer';
import { markets } from '../mockData/reference';

export interface EnabledDmaMarkets {
  ids: Set<number>;
  codes: Set<string>;
}

interface EnabledMarketRow {
  marketId: number;
  marketCode: string | null;
}

let cached: { expiresAt: number; value: EnabledDmaMarkets } | null = null;
let inFlight: Promise<EnabledDmaMarkets> | null = null;

function normalizeCode(value: unknown): string {
  const code = String(value ?? '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '');
  return ['msm', 'msx', 'muscat', 'oman'].includes(code) ? 'oman' : ['nasdaq', 'nasdaqdubai'].includes(code) ? 'nasdaq' : code;
}

export async function getEnabledDmaMarkets(force = false): Promise<EnabledDmaMarkets> {
  if (process.env.NODE_ENV === 'development' && process.env.ORDERS_DATA_SOURCE === 'mock') {
    return { ids: new Set(markets.map(m => m.marketId)), codes: new Set(markets.map(m => normalizeCode(m.code))) };
  }
  if (!force && cached && cached.expiresAt > Date.now()) return cached.value;
  if (!force && inFlight) return inFlight;

  inFlight = (async () => {
    const pool = await getSqlPool(ordersDatabase());
    const result = await pool.request().query<EnabledMarketRow>(dmaEtViewsEnabled?.()?`
      SELECT enabledMarket.MarketID AS marketId, marketCode.Value AS marketCode
      FROM (SELECT DISTINCT MarketID FROM dbo.ET_vw_EnabledDmaMarket) enabledMarket
      LEFT JOIN DMA.MarketCodes marketCode ON marketCode.MarketID = enabledMarket.MarketID
    `:`
      SELECT enabledMarket.MarketID AS marketId, marketCode.Value AS marketCode
      FROM DMA.Markets enabledMarket
      LEFT JOIN DMA.MarketCodes marketCode ON marketCode.MarketID = enabledMarket.MarketID
      WHERE enabledMarket.IsDMAEnabled = 1
    `);
    const ids = new Set<number>();
    const codes = new Set<string>();
    for (const row of result.recordset) {
      const marketId = Number(row.marketId);
      if (Number.isFinite(marketId)) ids.add(marketId);
      const code = normalizeCode(row.marketCode);
      if (code) codes.add(code);
    }
    const value = { ids, codes };
    cached = { expiresAt: Date.now() + 5 * 60_000, value };
    return value;
  })();

  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

function matchesEnabledCode(value: unknown, enabledCodes: Set<string>): boolean {
  const normalized = normalizeCode(value);
  if (!normalized) return false;
  return [...enabledCodes].some((code) =>
    normalized === code || normalized.startsWith(code) || normalized.endsWith(code)
  );
}

export function filterRowsToEnabledDmaMarkets<T extends Record<string, unknown>>(
  rows: readonly T[],
  enabled: EnabledDmaMarkets
): T[] {
  return rows.filter((row) => {
    const entries = Object.entries(row);
    const marketIdEntry = entries.find(([column]) => normalizeCode(column) === 'marketid');
    if (marketIdEntry) {
      const marketId = Number(marketIdEntry[1]);
      return Number.isFinite(marketId) && enabled.ids.has(marketId);
    }

    const marketCodeEntry = entries.find(([column]) =>
      ['market', 'marketcode', 'marketservicecode', 'marketname'].includes(normalizeCode(column))
    );
    return marketCodeEntry ? matchesEnabledCode(marketCodeEntry[1], enabled.codes) : true;
  });
}
