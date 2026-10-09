/**
 * Reference/lookup data — the mock stand-in for small, mostly-static tables
 * (`dma.B2BHubs`, `dma.Markets`, `dma._OrderStatus`, `dma._FIXStatus`,
 * `dma._OrderSide`, `dma._ProtocolVersions`, `dma._MarketCodeTypes`,
 * `dma.Currencies`, `dma._SecurityCodeTypes`, `dma._AccountCodeTypes`).
 *
 * Real query source: `00-schema-confirmation.sql` (columns/keys) plus the
 * `CASE MarketID ...` literal mappings repeated across
 * `01-b2broker-workspace.sql`, `03-dma-trade-analysis.sql` and
 * `06-dma-orders-mapping-template.sql`. These lists are cached 5 minutes by
 * every route that reads them (`REFERENCE_TTL_MS` in `lib/cache.ts`).
 */

export interface Hub {
  b2bHubId: number;
  name: string;
}

export const hubs: Hub[] = [
  { b2bHubId: 1, name: 'Egypt Hub' },
  { b2bHubId: 2, name: 'GCC Hub' },
  { b2bHubId: 3, name: 'Global DMA Hub' },
  { b2bHubId: 4, name: 'Saudi Local Hub' }
];

export interface Market {
  marketId: number;
  code: string;
  name: string;
  currencyCode: string;
}

// MarketID -> code mirrors the CASE expressions in the attached SQL files exactly.
export const markets: Market[] = [
  { marketId: 1, code: 'EGX', name: 'Egyptian Exchange', currencyCode: 'EGP' },
  { marketId: 2, code: 'GDR', name: 'Global Depositary Receipts', currencyCode: 'USD' },
  { marketId: 3, code: 'ADX', name: 'Abu Dhabi Securities Exchange', currencyCode: 'AED' },
  { marketId: 4, code: 'DFM', name: 'Dubai Financial Market', currencyCode: 'AED' },
  { marketId: 7, code: 'KWT', name: 'Boursa Kuwait', currencyCode: 'KWD' },
  { marketId: 9, code: 'NASDAQ', name: 'Nasdaq', currencyCode: 'USD' },
  { marketId: 10, code: 'OMAN', name: 'Oman', currencyCode: 'OMR' },
  { marketId: 11, code: 'QSE', name: 'Qatar Stock Exchange', currencyCode: 'QAR' },
  { marketId: 14, code: 'KSA', name: 'Saudi Exchange (Tadawul)', currencyCode: 'SAR' },
  { marketId: 18, code: 'Nile', name: 'Nilex', currencyCode: 'EGP' }
];

export const KSA_MARKET_ID = 14;
export const SAUDI_INTERNATIONAL_BROKER_ID = 12;

/** Display code for a MarketID (e.g. 14 -> "KSA"), matching the CASE MarketID mappings in the SQL files. */
export function marketCodeOf(marketId: number): string {
  return markets.find((m) => m.marketId === marketId)?.code ?? String(marketId);
}

export interface OrderStatus {
  orderStatusId: number;
  nameE: string;
}

export const orderStatuses: OrderStatus[] = [
  { orderStatusId: 1, nameE: 'New' },
  { orderStatusId: 2, nameE: 'PartiallyFilled' },
  { orderStatusId: 3, nameE: 'Filled' },
  { orderStatusId: 4, nameE: 'Cancelled' },
  { orderStatusId: 5, nameE: 'Rejected' },
  { orderStatusId: 6, nameE: 'PendingCancel' },
  { orderStatusId: 7, nameE: 'Expired' }
];

export interface FixStatus {
  fixStatusId: number;
  nameE: string;
}

export const fixStatuses: FixStatus[] = [
  { fixStatusId: 1, nameE: '0 - New' },
  { fixStatusId: 2, nameE: '1 - PartiallyFilled' },
  { fixStatusId: 3, nameE: '2 - Filled' },
  { fixStatusId: 4, nameE: '4 - Cancelled' },
  { fixStatusId: 5, nameE: '8 - Rejected' },
  { fixStatusId: 6, nameE: '6 - PendingCancel' },
  { fixStatusId: 7, nameE: 'C - Expired' }
];

export interface OrderSide {
  orderSideId: number;
  nameE: 'Buy' | 'Sell';
}

export const orderSides: OrderSide[] = [
  { orderSideId: 1, nameE: 'Buy' },
  { orderSideId: 2, nameE: 'Sell' }
];

export const protocolVersions = [
  { fixProtocolVersionId: 1, name: 'FIX 4.2' },
  { fixProtocolVersionId: 2, name: 'FIX 4.4' },
  { fixProtocolVersionId: 3, name: 'FIX 5.0 SP2' }
];

export const marketCodeTypes = [
  { marketCodeTypeId: 1, name: 'Bloomberg' },
  { marketCodeTypeId: 2, name: 'Reuters' },
  { marketCodeTypeId: 3, name: 'Exchange' },
  { marketCodeTypeId: 4, name: 'Internal' }
];

export const currencies = [
  { currencyId: 1, isoCode: 'EGP' },
  { currencyId: 2, isoCode: 'USD' },
  { currencyId: 3, isoCode: 'AED' },
  { currencyId: 4, isoCode: 'KWD' },
  { currencyId: 5, isoCode: 'OMR' },
  { currencyId: 6, isoCode: 'QAR' },
  { currencyId: 7, isoCode: 'SAR' }
];

/** Mirrors VW_BS_LatestCurrencyRates — units of local currency per 1 USD. */
export const dollarRates: Record<string, number> = {
  EGP: 48.35,
  USD: 1,
  AED: 3.6725,
  KWD: 0.307,
  OMR: 0.3845,
  QAR: 3.64,
  SAR: 3.75
};

// SecurityCodeTypeID values used verbatim from 02-dma-securities.sql / 03 / 06.
export const SECURITY_CODE_TYPE = {
  SEDOL: 2,
  ISIN: 4,
  RIC: 5,
  EXCHANGE_SYMBOL: 8,
  BLOOMBERG: 10,
  BOURSE_MARKET_CODE: 77,
  ORDERS_IDENTIFIER: 78,
  OTHER: 99
} as const;

export const orderExpiryTerms = ['Day', 'GTC', 'GTD', 'FOK', 'IOC'];
export const executionTerms = ['DMA', 'Care', 'VWAP', 'Algo'];
