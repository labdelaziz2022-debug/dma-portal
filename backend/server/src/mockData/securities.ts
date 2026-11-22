/**
 * Security master + security codes — mock stand-in for `dma.Securities` /
 * `dma.SecurityCodes`, shaped exactly like the 3 result sets in
 * `02-dma-securities.sql` (security master with pivoted codes, derived
 * B2Broker/security links via router security codes, and linked order
 * counts — the last two are computed in `routes/securities.ts` against
 * `mockData/orders.ts` and `mockData/router.ts`).
 */
import { markets, SECURITY_CODE_TYPE } from './reference';
import { Rng } from '../lib/rng';

export interface Security {
  securityId: number;
  marketId: number;
  price: number;
  minimumPrice: number;
  maximumPrice: number;
  currencyCode: string;
  suspended: boolean;
  allowSellOnly: boolean;
  allowSellShort: boolean;
  sedol: string;
  isin: string;
  ric: string;
  exchangeSymbol: string;
  bloomberg: string;
  bourseMarketCode: string;
  ordersIdentifier: string;
  other: string;
  nameE: string;
}

const namesByMarket: Record<string, string[]> = {
  EGX: ['Commercial International Bank', 'Talaat Moustafa Group', 'Eastern Company', 'Orascom Construction', 'EFG Hermes Holding', 'Abou Kir Fertilizers', 'Sidi Kerir Petrochemicals', 'Egyptian Kuwaiti Holding', 'Ezz Steel', 'Palm Hills Development'],
  GDR: ['CIB GDR', 'Orascom Telecom GDR', 'EFG Hermes GDR'],
  ADX: ['First Abu Dhabi Bank', 'ADNOC Distribution', 'Aldar Properties', 'Etisalat Group', 'Abu Dhabi Commercial Bank'],
  DFM: ['Emaar Properties', 'Dubai Islamic Bank', 'DP World', 'Emirates NBD', 'Dubai Electricity and Water Authority'],
  KWT: ['National Bank of Kuwait', 'Kuwait Finance House', 'Zain Kuwait', 'Boubyan Bank'],
  NASDAQ: ['Demo Nasdaq Security'],
  OMAN: ['Bank Muscat', 'Oman Telecommunications', 'Renaissance Services'],
  QSE: ['Qatar National Bank', 'Industries Qatar', 'Ooredoo Qatar', 'Masraf Al Rayan'],
  KSA: ['Saudi Aramco', 'Al Rajhi Bank', 'SABIC', 'Saudi Telecom Company', 'Alinma Bank', 'Almarai Company', 'Riyad Bank', 'Saudi National Bank'],
  Nile: ['Nile Pharma', 'Nile Cotton Ginning', 'Delta Sugar']
};

function buildSecurities(): Security[] {
  const rng = new Rng(20260101);
  const list: Security[] = [];
  let idCounter = 800000;

  for (const market of markets) {
    const names = namesByMarket[market.code] ?? [`${market.code} Listed Co`];
    for (let i = 0; i < names.length; i++) {
      idCounter += 1 + rng.int(1, 6);
      const name = names[i];
      const tickerBase = name
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 4) || 'SEC';
      const price = rng.decimal(2, 450, 2);
      const spread = price * rng.decimal(0.05, 0.15, 3);
      list.push({
        securityId: idCounter,
        marketId: market.marketId,
        price,
        minimumPrice: Math.max(0.01, Math.round((price - spread) * 100) / 100),
        maximumPrice: Math.round((price + spread) * 100) / 100,
        currencyCode: market.currencyCode,
        suspended: rng.bool(0.04),
        allowSellOnly: rng.bool(0.06),
        allowSellShort: rng.bool(0.35),
        sedol: `B${rng.int(100000, 999999)}${String.fromCharCode(65 + rng.int(0, 25))}`,
        isin: `${isinCountryPrefix(market.code)}${rng.int(1000000000, 2147483647)}`,
        ric: `${tickerBase}.${ricSuffix(market.code)}`,
        exchangeSymbol: `${tickerBase}${idCounter % 97}`,
        bloomberg: `${tickerBase} ${bloombergSuffix(market.code)}`,
        bourseMarketCode: `${market.code}${String(idCounter).slice(-4)}`,
        ordersIdentifier: `ORD-${idCounter}`,
        other: rng.bool(0.5) ? `ALT-${idCounter}` : '-',
        nameE: name
      });
    }
  }
  return list;
}

function isinCountryPrefix(marketCode: string): string {
  const map: Record<string, string> = { EGX: 'EGS', GDR: 'US', ADX: 'AE', DFM: 'AE', KWT: 'KW', NASDAQ: 'AE', OMAN: 'OM', QSE: 'QA', KSA: 'SA', Nile: 'EGS' };
  return map[marketCode] ?? 'XX';
}
function ricSuffix(marketCode: string): string {
  const map: Record<string, string> = { EGX: 'CA', GDR: 'L', ADX: 'AD', DFM: 'DU', KWT: 'KW', NASDAQ: 'AE', OMAN: 'OM', QSE: 'QA', KSA: 'SE', Nile: 'CA' };
  return map[marketCode] ?? marketCode;
}
function bloombergSuffix(marketCode: string): string {
  const map: Record<string, string> = { EGX: 'EY', GDR: 'US', ADX: 'UH', DFM: 'DU', KWT: 'KK', NASDAQ: 'AE', OMAN: 'OM', QSE: 'QD', KSA: 'AB', Nile: 'EY' };
  return map[marketCode] ?? marketCode;
}

export const securities: Security[] = buildSecurities();

export function findSecurity(securityId: number): Security | undefined {
  return securities.find((s) => s.securityId === securityId);
}

/** Matches SecurityID or any of the pivoted security codes — mirrors the `MatchingSecurity` CTE. */
export function searchSecurities(term: string | undefined, marketId: number | undefined): Security[] {
  let list = securities;
  if (marketId !== undefined) list = list.filter((s) => s.marketId === marketId);
  if (!term) return list;
  const needle = term.trim().toUpperCase();
  const numeric = Number(term);
  return list.filter((s) => {
    if (!Number.isNaN(numeric) && s.securityId === numeric) return true;
    return (
      s.sedol.toUpperCase() === needle ||
      s.isin.toUpperCase() === needle ||
      s.ric.toUpperCase() === needle ||
      s.exchangeSymbol.toUpperCase() === needle ||
      s.bloomberg.toUpperCase() === needle ||
      s.bourseMarketCode.toUpperCase() === needle ||
      s.ordersIdentifier.toUpperCase() === needle ||
      s.other.toUpperCase() === needle ||
      s.nameE.toUpperCase().includes(needle)
    );
  });
}

export const SECURITY_CODE_TYPE_LOOKUP = SECURITY_CODE_TYPE;
