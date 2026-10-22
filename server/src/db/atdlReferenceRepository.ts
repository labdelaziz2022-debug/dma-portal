import { getSqlPool, ordersDatabase } from './sqlServer';
import { currencyRatesView } from './analysisRepository';
import type { AtdlReferences } from '../lib/atdlReferenceCache';

/** Read via the existing DMA reporting connection, independent of the ATDL host.
 * No linked server on PostTrade is required. The rates object must be reachable
 * from this reporting connection (or configured as a local two-part view).
 */
export async function loadAtdlReferences(): Promise<AtdlReferences> {
  const pool = await getSqlPool(ordersDatabase());
  const [rates, securities] = await Promise.all([
    pool.request().query<{ currency: string; dollarRate: number }>(`
      SELECT LTRIM(RTRIM(shortnamee)) AS currency, DollarRate AS dollarRate
      FROM ${currencyRatesView()};`),
    pool.request().query<{ securityId: number; marketId: number; isin: string; bloomberg: string }>(`
      SELECT DISTINCT s.SecurityID AS securityId, s.MarketID AS marketId,
        i.Value AS isin, b.Value AS bloomberg
      FROM DMA.Securities s
      INNER JOIN DMA.VW_DMAPortal_SecurityCodes i ON i.SecurityID = s.SecurityID AND i.SecurityCodeTypeID = 4
      INNER JOIN DMA.VW_DMAPortal_SecurityCodes b ON b.SecurityID = s.SecurityID AND b.SecurityCodeTypeID = 10
      WHERE NULLIF(LTRIM(RTRIM(i.Value)), '') IS NOT NULL
        AND NULLIF(LTRIM(RTRIM(b.Value)), '') IS NOT NULL;`)
  ]);
  return {
    rates: rates.recordset.map(row => ({ currency: String(row.currency ?? '').trim().toUpperCase(), dollarRate: row.dollarRate == null ? NaN : Number(row.dollarRate) })),
    securities: securities.recordset.map(row => ({ securityId: String(row.securityId), marketId: String(row.marketId), isin: String(row.isin).trim(), bloomberg: String(row.bloomberg).trim() }))
  };
}
