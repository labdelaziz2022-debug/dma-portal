/**
 * B2Broker connections (`dma.B2BBrokers`) and everything hanging off
 * `B2BrokerID` in `01-b2broker-workspace.sql` (config keys, per-market
 * custom behaviors, matching criteria, tag-value replacement configs,
 * market limits, market configuration incl. short-selling keys).
 *
 * `Code` = FIX Tag 115 = the connection/sender route, NOT the business
 * client. `AccountsBrokerID` is the sell-side identity/grouping key
 * (International Broker); `AccountsBrokerID + AccountsAdviserID` is the
 * buy-side identity/grouping key (International Broker + Fund Manager).
 * Many codes intentionally map to the same AccountsBrokerID below, to
 * mirror "many B2Broker codes -> one client list".
 */
import { hubs, marketCodeTypes, markets, protocolVersions, SAUDI_INTERNATIONAL_BROKER_ID } from './reference';

export interface B2BBroker {
  b2bBrokerId: number;
  code: string;
  isSuspended: boolean;
  b2bHubId: number;
  marketCodeTypeId: number;
  fixProtocolVersionId: number;
  replyWithCurrencyIsoCode: boolean;
  accountsBrokerId: number;
  accountsAdviserId: number | null;
}

/** Resolves the normalized broker label the way every SQL file's `CASE b.Code LIKE ...` block does. */
export function normalizeBrokerLabel(code: string): string {
  if (code.startsWith('JPMO')) return 'JPMO';
  if (code.startsWith('MS')) return 'MS';
  if (code.startsWith('GSP')) return 'GS';
  if (code.startsWith('MLROR')) return 'BAML';
  if (code.startsWith('INETOM')) return 'Instinet';
  if (code.startsWith('BNP')) return 'BNP';
  if (code.startsWith('Instinet')) return 'INETOM';
  if (code.startsWith('Cowen')) return 'COWENEFG';
  if (code.startsWith('EFGDMAOUT')) return 'Brokerage';
  return code;
}

// [code, hubId, accountsBrokerId, accountsAdviserId, suspended]
const seed: Array<[string, number, number, number | null, boolean]> = [
  ['JPMO1EG', 1, 1, null, false],
  ['JPMO2AE', 2, 1, null, false],
  ['JPMOKSA1', 4, 1, 21, false],
  ['MS1EG', 1, 2, null, false],
  ['MSGLOBAL01', 3, 2, 22, false],
  ['MSKSA01', 4, 2, null, false],
  ['GSPEG1', 1, 3, null, false],
  ['GSPKSA1', 4, 3, null, true],
  ['MLROREG1', 1, 4, 23, false],
  ['MLRORAE1', 2, 4, 23, false],
  ['INETOM1EG', 1, 5, null, false],
  ['INETOMAE1', 2, 5, null, false],
  ['BNPEG1', 1, 6, 24, false],
  ['BNPKSA1', 4, 6, 24, false],
  ['InstinetLDN01', 3, 7, null, false],
  ['InstinetLDN02', 3, 7, 25, false],
  ['CowenUS01', 3, 8, null, true],
  ['EFGDMAOUT1', 1, 9, null, false],
  ['EFGDMAOUT2', 1, 9, null, false],
  ['HSBCDXB01', 2, 10, 26, false],
  ['CITIQA01', 2, 11, null, false],
  ['SAUDINCB1', 4, SAUDI_INTERNATIONAL_BROKER_ID, null, false],
  ['SAUDINCB2', 4, SAUDI_INTERNATIONAL_BROKER_ID, 27, false],
  ['ALRAJHIDMA1', 4, SAUDI_INTERNATIONAL_BROKER_ID, null, true],
  ['EFGHERMESKWT1', 2, 13, null, false],
  ['ARQAAMQSE1', 2, 14, 28, false]
];

export const b2brokers: B2BBroker[] = seed.map(([code, b2bHubId, accountsBrokerId, accountsAdviserId, isSuspended], idx) => ({
  b2bBrokerId: 102000 + idx,
  code,
  isSuspended,
  b2bHubId,
  marketCodeTypeId: marketCodeTypes[idx % marketCodeTypes.length].marketCodeTypeId,
  fixProtocolVersionId: protocolVersions[idx % protocolVersions.length].fixProtocolVersionId,
  replyWithCurrencyIsoCode: idx % 3 === 0,
  accountsBrokerId,
  accountsAdviserId
}));

export function findB2Broker(b2bBrokerId: number): B2BBroker | undefined {
  return b2brokers.find((b) => b.b2bBrokerId === b2bBrokerId);
}

export interface BrokerGroupingEntry {
  groupLabel: string;
  rawCodes: string[];
}

/** "Broker Grouping Applied" reference table — how normalizeBrokerLabel actually collapses this
 * environment's seeded B2BBroker codes into one client-list identity each, read back out of the
 * seed data itself (not a separately hand-typed table) so it can never drift out of sync with
 * what normalizeBrokerLabel really does. Shown on the DMA Trade Analysis screen as a standing
 * reference, independent of the selected date range/filters. */
export function brokerGroupingReference(): BrokerGroupingEntry[] {
  const byLabel = new Map<string, string[]>();
  for (const b of b2brokers) {
    const label = normalizeBrokerLabel(b.code);
    const list = byLabel.get(label);
    if (list) list.push(b.code);
    else byLabel.set(label, [b.code]);
  }
  return [...byLabel.entries()]
    .map(([groupLabel, rawCodes]) => ({ groupLabel, rawCodes: rawCodes.sort() }))
    .sort((a, b) => a.groupLabel.localeCompare(b.groupLabel));
}

export function hubName(b2bHubId: number): string {
  return hubs.find((h) => h.b2bHubId === b2bHubId)?.name ?? `Hub ${b2bHubId}`;
}

// ---- Result set 2: configuration key/value pairs ----
const configKeyNames = ['MaxOrderValue', 'AllowPreMarket', 'DefaultTimeInForce', 'RiskCheckLevel', 'SessionTimeoutSeconds'];
export interface B2BrokerConfig {
  b2bBrokerId: number;
  keyName: string;
  value: string;
}
export const b2brokerConfigs: B2BrokerConfig[] = b2brokers.flatMap((b, i) =>
  configKeyNames.map((keyName, j) => ({
    b2bBrokerId: b.b2bBrokerId,
    keyName,
    value: String((i + j * 7) % 5 === 0 ? 'true' : (i * 1000 + j * 137) % 900000)
  }))
);

// ---- Result set 3: per-market custom behavior ----
const behaviorKeys = ['RejectOddLot', 'RoundToTick', 'SuppressPartialFills', 'RequireExplicitAccount'];
export interface MarketCustomBehavior {
  b2bBrokerId: number;
  marketId: number;
  marketCustomBehavior: string;
}
export const marketCustomBehaviors: MarketCustomBehavior[] = b2brokers.flatMap((b, i) =>
  markets
    .filter((_, mi) => (mi + i) % 3 === 0)
    .map((m, j) => ({
      b2bBrokerId: b.b2bBrokerId,
      marketId: m.marketId,
      marketCustomBehavior: behaviorKeys[(i + j) % behaviorKeys.length]
    }))
);

// ---- Result set 4: matching criteria ----
const securityCodeTypeNames = ['Bloomberg', 'ExchangeSymbol', 'SEDOL', 'ISIN'];
const accountCodeTypeNames = ['NIN', 'CPA', 'TradingCode', 'CustodyAccount'];
export interface MatchingCriteria {
  b2bBrokerId: number;
  marketId: number;
  securityCodeType: string;
  securityCodeTypeTag55: string;
  accountCodeType: string;
  marketCodeTypeTag30: string;
}
export const matchingCriteria: MatchingCriteria[] = b2brokers.flatMap((b, i) =>
  markets
    .filter((_, mi) => (mi + i) % 4 === 0)
    .map((m, j) => ({
      b2bBrokerId: b.b2bBrokerId,
      marketId: m.marketId,
      securityCodeType: securityCodeTypeNames[(i + j) % securityCodeTypeNames.length],
      securityCodeTypeTag55: securityCodeTypeNames[(i + j + 1) % securityCodeTypeNames.length],
      accountCodeType: accountCodeTypeNames[(i + j) % accountCodeTypeNames.length],
      marketCodeTypeTag30: marketCodeTypes[(i + j) % marketCodeTypes.length].name
    }))
);

// ---- Result set 5: account tag value replacement configurations ----
export interface TagReplacementConfig {
  b2bBrokerId: number;
  marketId: number;
  market: string;
  receivedValue: string;
  mappedTo: string;
}
export const tagReplacementConfigs: TagReplacementConfig[] = b2brokers.flatMap((b, i) =>
  markets
    .filter((_, mi) => (mi + i) % 5 === 0)
    .map((m, j) => ({
      b2bBrokerId: b.b2bBrokerId,
      marketId: m.marketId,
      market: m.code,
      receivedValue: `RAW${i}${j}`,
      mappedTo: `MAPPED${i}${j}`
    }))
);

// ---- Result set 7: market limits ----
export interface MarketLimit {
  b2bBrokerId: number;
  marketId: number;
  maxQuantityPerTrade: number;
}
export const marketLimits: MarketLimit[] = b2brokers.flatMap((b, i) =>
  markets
    .filter((_, mi) => (mi + i) % 2 === 0)
    .map((m, j) => ({
      b2bBrokerId: b.b2bBrokerId,
      marketId: m.marketId,
      maxQuantityPerTrade: 5000 + ((i * 311 + j * 97) % 95000)
    }))
);

// ---- Result set 8: market configuration incl. short-selling keys ----
const marketConfigKeys = ['AllowShortSelling', 'ShortSellingUpTickRule', 'MaxShortSellPercent', 'SettlementCycle'];
export interface MarketConfig {
  b2bBrokerId: number;
  marketId: number;
  configurationKey: string;
  value: string;
}
export const marketConfigs: MarketConfig[] = b2brokers.flatMap((b, i) =>
  markets
    .filter((_, mi) => (mi + i) % 3 === 1)
    .flatMap((m, j) =>
      marketConfigKeys
        .filter((_, k) => (i + j + k) % 2 === 0)
        .map((key) => ({
          b2bBrokerId: b.b2bBrokerId,
          marketId: m.marketId,
          configurationKey: key,
          value: key === 'AllowShortSelling' ? String((i + j) % 2 === 0) : String(((i + j) * 13) % 200)
        }))
    )
);
