/**
 * DMA analysis screen. `base` mirrors result set 1 of
 * `03-dma-trade-analysis.sql`; the bundle endpoint computes every derived
 * tab (overview cards, turnover matrices, top securities) from that same
 * filtered base row set in one handler, exactly as SPEC.md requires ("plus
 * derived tabs computed server-side from the same filtered base rows —
 * don't refetch per tab, compute in one handler and return a bundle").
 * `nin-report` mirrors `05-security-nin-report.sql`.
 */
import { Router } from 'express';
import { db } from '../db';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, applySaudiWall, describeScope, resolveNin } from '../lib/entitlements';
import { buildEnvelope } from '../lib/envelope';
import { resolveDateRange, inRange, mockNow, type ResolvedRange } from '../lib/dateRange';
import { cache, TtlCache, REPORTING_TTL_MS } from '../lib/cache';
import { findB2Broker, normalizeBrokerLabel } from '../mockData/b2brokers';
import { dollarRates, marketCodeOf } from '../mockData/reference';
import { executionsForOrder } from '../mockData/orders';
import { findClientByAccountCode, maskNin } from '../mockData/clients';
import { findSecurity } from '../mockData/securities';
import { User } from '../mockData/users';
import { asTradeAnalysisDatabaseError, findTradeAnalysisRows } from '../db/analysisRepository';
import { tradeAnalysisUseSqlServer } from '../db/sqlServer';
import { getEnabledDmaMarkets } from '../db/enabledMarketsRepository';

export const analysisRouter = Router();

const ANALYSIS_MAX_DAYS = 366;
const ANALYSIS_RANGE_MESSAGE = 'Choose a historical range of up to 366 days.';
// Trade Analysis' own market set — the exact markets 03-dma-trade-analysis.sql's broker-flow
// result sets report on (matches the broker-flow reference report:
// Include the requested Nasdaq (9) and Oman (10) markets in all analysis views.
const MATRIX_MARKET_CODES = ['ADX', 'DFM', 'EGX', 'NASDAQ', 'KSA', 'KWT', 'QSE', 'OMAN'];

/**
 * "Today" vs "Historical" source toggle, same seam Performance already documents: Today is
 * always bounded to the one mock "current" business day (`mockNow()`) — the swap-in point for a
 * live query against `dma`. Historical uses the caller's fromDate/toDate range (max
 * ANALYSIS_MAX_DAYS) — the swap-in point for the same query against a separate archive database
 * (`arch_dma`) instead. `source` is echoed back in `appliedScope` (as `source` and `dataSource`)
 * so the client can show which one it's reading from.
 */
function resolveAnalysisRange(
  query: AnalysisFilters,
  maxDays: number,
  rangeMessage: string,
  useCurrentDate = false
): { source: 'today' | 'historical'; range: ResolvedRange } {
  const source: 'today' | 'historical' = query.source === 'historical' ? 'historical' : 'today';
  if (source === 'today') {
    const now = useCurrentDate ? new Date() : mockNow();
    const fromUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const toUtc = new Date(fromUtc.getTime() + 24 * 60 * 60 * 1000);
    return { source, range: { fromUtc, toUtc } };
  }
  let historicalTo = query.toDate;
  if (typeof historicalTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(historicalTo)) {
    const inclusiveEnd = new Date(`${historicalTo}T00:00:00.000Z`);
    inclusiveEnd.setUTCDate(inclusiveEnd.getUTCDate() + 1);
    historicalTo = inclusiveEnd.toISOString();
  }
  return { source, range: resolveDateRange(query.fromDate, historicalTo, maxDays, rangeMessage) };
}

interface BaseRow {
  broker: string;
  accountCode?:string|null;clientName?:string|null;internationalBrokerName?:string|null;adviserName?:string|null;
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

// Query param names match client's AnalysisQueryParams (frontend/src/api/types.ts) exactly —
// the client sends fromDate/toDate/rawCode/side/securitySearch/ibOrClientList/fundManager.
interface AnalysisFilters {
  source?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  rawCode?: unknown;
  marketId?: unknown;
  side?: unknown;
  securitySearch?: unknown;
  ibOrClientList?: unknown;
  fundManager?: unknown;
}

function toIntOrUndefined(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function buildBaseRows(
  query: AnalysisFilters,
  user: User,
  enabledMarketIds: Set<number>
): { rows: BaseRow[]; source: 'today' | 'historical'; range: ResolvedRange } {
  const { source, range } = resolveAnalysisRange(query, ANALYSIS_MAX_DAYS, ANALYSIS_RANGE_MESSAGE);
  const rawB2BrokerCode = typeof query.rawCode === 'string' && query.rawCode ? query.rawCode : undefined;
  const marketId = toIntOrUndefined(query.marketId);
  // Client sends "buy"/"sell" (lowercase); orders carry orderType as "Buy"/"Sell".
  const direction = typeof query.side === 'string' && query.side ? (query.side.toLowerCase() === 'sell' ? 'Sell' : 'Buy') : undefined;
  const bloomberg = typeof query.securitySearch === 'string' && query.securitySearch ? query.securitySearch : undefined;
  // ibOrClientList: a numeric value matches AccountsBrokerID (IB); otherwise it's matched as free
  // text against the raw code, the normalized broker/client-list label, and configured group names.
  const ibText = typeof query.ibOrClientList === 'string' && query.ibOrClientList ? query.ibOrClientList : undefined;
  const ib = ibText !== undefined ? toIntOrUndefined(ibText) : undefined;
  const ibNeedle = ibText !== undefined && ib === undefined ? ibText.toLowerCase() : undefined;
  const fundManagerId = toIntOrUndefined(query.fundManager);

  const grouped = new Map<string, BaseRow>();

  for (const order of db.orders.orders) {
    if (!enabledMarketIds.has(order.marketId)) continue;
    if (!inRange(order.orderTime, range)) continue;
    if (order.executedQuantity <= 0) continue;
    if (rawB2BrokerCode && order.b2bBroker !== rawB2BrokerCode) continue;
    if (marketId !== undefined && order.marketId !== marketId) continue;
    if (direction && order.orderType !== direction) continue;
    if (bloomberg && !order.bloombergCode.toUpperCase().includes(bloomberg.toUpperCase())) continue;
    if (ib !== undefined && order.ib !== ib) continue;

    const broker = findB2Broker(order.b2bBrokerId);
    if (!broker) continue;
    if (fundManagerId !== undefined && broker.accountsAdviserId !== fundManagerId) continue;
    if (ibNeedle !== undefined) {
      const label = normalizeBrokerLabel(broker.code).toLowerCase();
      const groupMatch = db.accessControl.clientListGroupsState.some((g) => g.rawCodes.includes(broker.code) && (g.id === ibText || g.name.toLowerCase().includes(ibNeedle)));
      const automatic=ibText?.match(/^auto:(ib|ibfm):(\d+)(?::(\d+))?$/),automaticMatch=Boolean(automatic&&broker.accountsBrokerId===Number(automatic[2])&&(automatic[1]==='ib'||broker.accountsAdviserId===Number(automatic[3])));
      if (!broker.code.toLowerCase().includes(ibNeedle) && !label.includes(ibNeedle) && !groupMatch&&!automaticMatch) continue;
    }

    const dollarRate = dollarRates[order.currencyCode] ?? 1;
    const amountLocal = order.executedQuantity * order.price;
    const amountUsd = dollarRate > 0 ? amountLocal / dollarRate : 0;

    const key = [broker.code, broker.accountsBrokerId, broker.accountsAdviserId, order.bloombergCode, order.orderType, order.marketId, order.currencyCode].join('|');
    const existing = grouped.get(key);
    if (existing) {
      existing.totalAmountLocalCurrency += amountLocal;
      existing.totalAmountUSD += amountUsd;
      existing.quantity += order.executedQuantity;
    } else {
      grouped.set(key, {
        broker: normalizeBrokerLabel(broker.code),
        rawB2BrokerCode: broker.code,
        b2bBrokerId: broker.b2bBrokerId,
        accountsBrokerId: broker.accountsBrokerId,
        accountsAdviserId: broker.accountsAdviserId,
        bloomberg: order.bloombergCode,
        securityId: order.securityId,
        direction: order.orderType,
        marketName: order.market,
        marketId: order.marketId,
        currencyCode: order.currencyCode,
        dollarRate,
        totalAmountLocalCurrency: amountLocal,
        totalAmountUSD: amountUsd,
        quantity: order.executedQuantity
      });
    }
  }

  let rows = Array.from(grouped.values()).filter((r) => r.totalAmountLocalCurrency > 0);
  rows = applySaudiWall(rows, user, (r) => r.accountsBrokerId, (r) => r.marketId);
  rows.sort((a, b) => b.totalAmountUSD - a.totalAmountUSD || a.broker.localeCompare(b.broker) || a.bloomberg.localeCompare(b.bloomberg));
  return { rows, source, range };
}

async function loadBaseRows(query: AnalysisFilters, user: User): Promise<{ rows: BaseRow[]; source: 'today' | 'historical'; range: ResolvedRange }> {
  if (!tradeAnalysisUseSqlServer()) {
    const enabledMarkets = await getEnabledDmaMarkets();
    return buildBaseRows(query, user, enabledMarkets.ids);
  }

  const { source, range } = resolveAnalysisRange(query, ANALYSIS_MAX_DAYS, ANALYSIS_RANGE_MESSAGE, true);
  const rawCode = typeof query.rawCode === 'string' && query.rawCode ? query.rawCode : undefined;
  const marketId = toIntOrUndefined(query.marketId);
  const direction =
    typeof query.side === 'string' && query.side
      ? query.side.toLowerCase() === 'sell'
        ? 'Sell'
        : 'Buy'
      : undefined;
  const securitySearch = typeof query.securitySearch === 'string' && query.securitySearch ? query.securitySearch : undefined;
  const ibOrClientList = typeof query.ibOrClientList === 'string' && query.ibOrClientList ? query.ibOrClientList : undefined;
  const fundManagerId = toIntOrUndefined(query.fundManager);

  try {
    const rows = await findTradeAnalysisRows({
      source,
      fromUtc: range.fromUtc,
      toUtc: range.toUtc,
      rawCode,
      marketId,
      direction,
      securitySearch,
      ibOrClientList,
      fundManagerId,
      // Retain the existing conservative Saudi scope; metadata never widens access.
      excludeSaudiMarket: !user.entitlements.desks.includes('saudi')
    });
    return { rows:rows.map(row=>({...row,clientName:user.entitlements.canRevealNin?row.clientName:null,accountCode:user.entitlements.canRevealNin?row.accountCode:null})), source, range };
  } catch (error) {
    throw asTradeAnalysisDatabaseError(error);
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Shapes match frontend/src/api/types.ts exactly: AnalysisOverview, TurnoverMatrixRow[],
 * TopSecurityRow[]. The underlying grouping still mirrors 03-dma-trade-analysis.sql's result
 * sets (2-9) — `broker` here is the normalized label (JPMO/MS/GS/...), which IS the collapsed
 * client-list identity per the business rules ("many B2Broker codes -> one client list"), so
 * "grouped client-list by market" (SPEC.md) and "GROUP BY Broker" (the SQL) are the same grouping.
 */
function buildBundle(rows: BaseRow[]) {
  // Overview cards (result sets 2-5)
  const activeBrokers = new Set(rows.map((r) => r.broker)).size;
  const activeMarkets = new Set(rows.map((r) => r.marketId)).size;
  const grandTotalUsd = round2(rows.reduce((sum, r) => sum + r.totalAmountUSD, 0));

  const byBroker = new Map<string, number>();
  for (const r of rows) byBroker.set(r.broker, (byBroker.get(r.broker) ?? 0) + r.totalAmountUSD);
  const largestBrokerEntry = [...byBroker.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const largestBroker = largestBrokerEntry ? largestBrokerEntry[0] : '—';

  const byMarketBroker = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.marketName}|${r.broker}`;
    byMarketBroker.set(key, (byMarketBroker.get(key) ?? 0) + r.totalAmountUSD);
  }
  const byMarket = new Map<string, { broker: string; totalUsd: number }>();
  for (const [key, totalUsd] of byMarketBroker.entries()) {
    const [marketName, broker] = key.split('|');
    const current = byMarket.get(marketName);
    if (!current || totalUsd > current.totalUsd) byMarket.set(marketName, { broker, totalUsd });
  }
  const topBrokerPerMarket = [...byMarket.entries()]
    .map(([market, v]) => ({ market, broker: v.broker, turnoverUsd: round2(v.totalUsd) }))
    .sort((a, b) => a.market.localeCompare(b.market));

  const brokerMarketTotals = new Map<string, { broker: string; marketName: string; totalUsd: number }>();
  for (const r of rows) {
    const key = `${r.broker}|${r.marketName}`;
    const existing = brokerMarketTotals.get(key);
    if (existing) {
      existing.totalUsd += r.totalAmountUSD;
    } else {
      brokerMarketTotals.set(key, { broker: r.broker, marketName: r.marketName, totalUsd: r.totalAmountUSD });
    }
  }
  const brokerTurnoverByMarket = [...brokerMarketTotals.values()]
    .map((v) => ({ broker: v.broker, market: v.marketName, turnoverUsd: round2(v.totalUsd) }))
    .sort((a, b) => a.broker.localeCompare(b.broker) || a.market.localeCompare(b.market));

  const overview = { grandTotalUsd, largestBroker, activeBrokers, activeMarkets, topBrokerPerMarket, brokerTurnoverByMarket };

  // Top traded securities (result set 6) — one row per (security, side), matches client's TopSecurityRow.
  const bySecuritySide = new Map<string, { securityId: number; bloomberg: string; marketName: string; side: 'buy' | 'sell'; quantity: number; usd: number }>();
  for (const r of rows) {
    const side: 'buy' | 'sell' = r.direction === 'Sell' ? 'sell' : 'buy';
    const key = `${r.securityId}|${side}`;
    const existing = bySecuritySide.get(key);
    if (existing) {
      existing.quantity += r.quantity;
      existing.usd += r.totalAmountUSD;
    } else {
      bySecuritySide.set(key, { securityId: r.securityId, bloomberg: r.bloomberg, marketName: r.marketName, side, quantity: r.quantity, usd: r.totalAmountUSD });
    }
  }
  const topSecurities = [...bySecuritySide.values()]
    .map((v) => ({
      securityId: String(v.securityId),
      securityName: findSecurity(v.securityId)?.nameE ?? v.bloomberg,
      bloombergCode: v.bloomberg || null,
      market: v.marketName,
      side: v.side,
      executedUsd: round2(v.usd),
      executedQuantity: v.quantity
    }))
    .sort((a, b) => b.executedUsd - a.executedUsd || a.securityId.localeCompare(b.securityId))
    .slice(0, 20);

  // Turnover matrix (result sets 8-9) — tidy rows, matches client's TurnoverMatrixRow: one row
  // per (client-list group, market), with buy/sell split. USD view is safe to sum across markets;
  // the local view is NOT (each row keeps its own market's local currency — never summed together).
  function buildMatrix(amountOf: (r: BaseRow) => number, currencyOf: (r: BaseRow) => string) {
    const byGroupMarket = new Map<string, { clientListGroup: string; market: string; currency: string; buy: number; sell: number }>();
    for (const r of rows) {
      if (!MATRIX_MARKET_CODES.includes(r.marketName)) continue;
      const key = `${r.broker}|${r.marketName}`;
      const existing = byGroupMarket.get(key) ?? { clientListGroup: r.broker, market: r.marketName, currency: currencyOf(r), buy: 0, sell: 0 };
      if (r.direction === 'Buy') existing.buy += amountOf(r);
      else existing.sell += amountOf(r);
      byGroupMarket.set(key, existing);
    }
    return [...byGroupMarket.values()]
      .map((v) => ({
        clientListGroup: v.clientListGroup,
        market: v.market,
        currency: v.currency,
        buyTurnover: round2(v.buy),
        sellTurnover: round2(v.sell),
        totalTurnover: round2(v.buy + v.sell)
      }))
      .sort((a, b) => a.clientListGroup.localeCompare(b.clientListGroup) || a.market.localeCompare(b.market));
  }
  const turnoverMatrixUsd = buildMatrix((r) => r.totalAmountUSD, () => 'USD');
  const turnoverMatrixLocal = buildMatrix((r) => r.totalAmountLocalCurrency, (r) => r.currencyCode);

  // "Top Traded Securities" (per market, buy/sell top 3) — the reference report's own framing:
  // ranked independently within each market and side, rather than one flat top-20 list across
  // every market like `topSecurities` above (kept as-is for the existing flat "Top securities"
  // view — this is an additional, differently-shaped view over the same rows).
  const topSecuritiesByMarket = MATRIX_MARKET_CODES.map((market) => {
    function topFor(side: 'buy' | 'sell') {
      return topSecurities
        .filter((s) => s.market === market && s.side === side)
        .sort((a, b) => b.executedUsd - a.executedUsd)
        .slice(0, 3)
        .map((s, i) => ({ bloombergCode: s.bloombergCode ?? s.securityId, securityName: s.securityName, amountUsd: s.executedUsd, rank: i + 1 }));
    }
    return { market, buy: topFor('buy'), sell: topFor('sell') };
  }).filter((g) => g.buy.length > 0 || g.sell.length > 0);

  const grouping = new Map<string, Set<string>>();
  for (const row of rows) {
    const codes = grouping.get(row.broker) ?? new Set<string>();
    codes.add(row.rawB2BrokerCode);
    grouping.set(row.broker, codes);
  }
  const brokerGrouping = [...grouping.entries()]
    .map(([groupLabel, rawCodes]) => ({ groupLabel, rawCodes: [...rawCodes].sort() }))
    .sort((a, b) => a.groupLabel.localeCompare(b.groupLabel));

  return { overview, turnoverMatrixUsd, turnoverMatrixLocal, topSecurities, topSecuritiesByMarket, brokerGrouping };
}

/** "today" reads the live `dma` database (one business day); "historical" reads the separate
 * `arch_dma` archive database (a date range). Echoed back in appliedScope so the client can show
 * which one a given response actually came from. */
function dataSourceOf(source: 'today' | 'historical'): 'DMA' | 'Arch_dma' {
  return source === 'today' ? 'DMA' : 'Arch_dma';
}

analysisRouter.get('/analysis/base', requireScreen('analysis'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const cacheKey = `analysis:base:${user.role}:${user.entitlements.canRevealNin}:${user.entitlements.desks.join(',')}:${TtlCache.hashFilters(req.query as Record<string, unknown>)}`;
    const { rows, source, range } = await cache.getOrSet(cacheKey, REPORTING_TTL_MS, () => loadBaseRows(req.query as AnalysisFilters, user));
    res.json(
      buildEnvelope({
        data: rows,
        appliedScope: {
          ...describeScope(user),
          source,
          dataSource: dataSourceOf(source),
          fromUtc: range.fromUtc.toISOString(),
          toUtc: range.toUtc.toISOString()
        }
      })
    );
  } catch (err) {
    next(err);
  }
});

analysisRouter.get('/analysis', requireScreen('analysis'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const cacheKey = `analysis:bundle:${user.role}:${user.entitlements.canRevealNin}:${user.entitlements.desks.join(',')}:${TtlCache.hashFilters(req.query as Record<string, unknown>)}`;
    const bundle = await cache.getOrSet(cacheKey, REPORTING_TTL_MS, async () => {
      const loaded = await loadBaseRows(req.query as AnalysisFilters, user);
      const rows = loaded.rows;
      const derived = buildBundle(rows);
      return { ...derived, base: rows, source:loaded.source, range:loaded.range, usdAvailable:true, fxBasis:tradeAnalysisUseSqlServer()?'sql-query':'demo' };
    });
    const { range, ...rest } = bundle;
    res.json(
      buildEnvelope({
        data: [rest],
        appliedScope: {
          ...describeScope(user),
          source: bundle.source,
          dataSource: dataSourceOf(bundle.source),
          fromUtc: range.fromUtc.toISOString(),
          toUtc: range.toUtc.toISOString()
        }
      })
    );
  } catch (err) {
    next(err);
  }
});

interface NinRow {
  broker: string;
  internationalBrokerName?:string|null;adviserName?:string|null;
  rawB2BrokerCode: string;
  accountsBrokerId: number;
  accountsAdviserId: number | null;
  marketId: number;
  securityId: number;
  securityName: string;
  bloomberg: string;
  investorNin: string;
  investorCpa: string | null;
  clientName: string;
  side: 'Buy' | 'Sell';
  executedQuantity: number;
  executedVolume: number;
}

analysisRouter.get('/analysis/nin-report', requireScreen('analysis'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    // Query param names match client's fetchNinReport call (AnalysisQueryParams + revealNin).
    const q = req.query;
    const { source, range } = resolveAnalysisRange(q as AnalysisFilters, ANALYSIS_MAX_DAYS, 'Choose a historical NIN report range of up to 366 days.');
    const rawB2BrokerCode = typeof q.rawCode === 'string' && q.rawCode ? q.rawCode : undefined;
    const marketId = toIntOrUndefined(q.marketId);
    const direction = typeof q.side === 'string' && q.side ? (q.side.toLowerCase() === 'sell' ? 'Sell' : 'Buy') : undefined;
    const bloomberg = typeof q.securitySearch === 'string' && q.securitySearch ? q.securitySearch.toUpperCase() : undefined;
    const clientName = typeof q.clientName === 'string' && q.clientName ? q.clientName.toLowerCase() : undefined;
    const securityIdsRaw = typeof q.securityIds === 'string' ? q.securityIds : undefined;
    const securityIds = securityIdsRaw ? new Set(securityIdsRaw.split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n))) : undefined;
    const revealRequested = q.revealNin === 'true';

    const warnings: string[] = [];
    if (revealRequested && !user.entitlements.canRevealNin) {
      warnings.push('revealNin was requested but the current role lacks canRevealNin — NIN values were returned masked.');
    }

    const enabledMarkets = await getEnabledDmaMarkets();
    const grouped = new Map<string, NinRow>();
    for (const order of db.orders.orders) {
      if (!enabledMarkets.ids.has(order.marketId)) continue;
      if (!inRange(order.orderTime, range)) continue;
      if (order.executedQuantity <= 0) continue;
      if (rawB2BrokerCode && order.b2bBroker !== rawB2BrokerCode) continue;
      if (marketId !== undefined && order.marketId !== marketId) continue;
      if (direction && order.orderType !== direction) continue;
      if (bloomberg && !order.bloombergCode.toUpperCase().includes(bloomberg)) continue;
      if (securityIds && !securityIds.has(order.securityId)) continue;

      const broker = findB2Broker(order.b2bBrokerId);
      const security = db.securities.findSecurity(order.securityId);
      const client = order.clientId ? db.clients.clients.find((c) => c.clientId === order.clientId) : findClientByAccountCode(order.account);
      if (!broker || !security || !client) continue;
      if (clientName && !client.nameE.toLowerCase().includes(clientName)) continue;

      const execVolume = executionsForOrder(order.orderId).reduce((sum, e) => sum + e.lastShares * e.price, 0);

      const key = [broker.code, broker.accountsBrokerId, broker.accountsAdviserId, order.marketId, order.securityId, client.clientId, order.orderType].join('|');
      const existing = grouped.get(key);
      if (existing) {
        existing.executedQuantity += order.executedQuantity;
        existing.executedVolume += execVolume;
      } else {
        grouped.set(key, {
          broker: normalizeBrokerLabel(broker.code),
          rawB2BrokerCode: broker.code,
          accountsBrokerId: broker.accountsBrokerId,
          accountsAdviserId: broker.accountsAdviserId,
          marketId: order.marketId,
          securityId: order.securityId,
          securityName: security.nameE,
          bloomberg: security.bloomberg,
          investorNin: client.nin ?? '',
          investorCpa: client.cpa,
          clientName: client.nameE,
          side: order.orderType,
          executedQuantity: order.executedQuantity,
          executedVolume: execVolume
        });
      }
    }

    let rows = Array.from(grouped.values());
    rows = applySaudiWall(rows, user, (r) => r.accountsBrokerId, (r) => r.marketId);
    rows.sort((a, b) => b.executedVolume - a.executedVolume || a.broker.localeCompare(b.broker) || a.securityId - b.securityId);

    // Field names match client's NinReportRow exactly.
    const output = rows.map((r) => {
      const ninResolution = r.investorNin ? resolveNin(r.investorNin, user, revealRequested, 'analysis/nin-report') : { value: '', masked: true };
      return {
        b2bBroker: r.broker,
        rawCode: r.rawB2BrokerCode,
        accountsBrokerId: r.accountsBrokerId,
        accountsAdviserId: r.accountsAdviserId,
        market: marketCodeOf(r.marketId),
        securityId: String(r.securityId),
        securityName: r.securityName,
        bloombergCode: r.bloomberg || null,
        investorNin: ninResolution.value,
        ninMasked: ninResolution.masked,
        investorCpa: r.investorCpa,
        clientName: r.clientName,
        side: r.side === 'Sell' ? 'sell' : 'buy',
        executedQuantity: r.executedQuantity,
        executedVolume: round2(r.executedVolume)
      };
    });

    res.json(
      buildEnvelope({
        data: output,
        appliedScope: {
          ...describeScope(user),
          source,
          dataSource: dataSourceOf(source),
          fromUtc: range.fromUtc.toISOString(),
          toUtc: range.toUtc.toISOString()
        },
        warnings
      })
    );
  } catch (err) {
    next(err);
  }
});

interface TopSecNinGroupRow {
  market: string;
  marketId: number;
  bloomberg: string;
  securityName: string;
  accountsBrokerId: number;
  side: 'Buy' | 'Sell';
  amountUsd: number;
  quantity: number;
}

/**
 * "Top Traded Securities per NIN" — the reference report's per-market Buy/Sell ranking, sliceable
 * down to one investor (via `nin`, matched against the masked NIN — matching stays usable for a
 * caller without `canRevealNin`, since the masked form is deterministic and unique enough for
 * this purpose; revealing the FULL NIN remains a separate, audited concern scoped to the flat
 * Security/NIN report table below). Two ranking metrics in one response — `byAmount` (USD) and
 * `byQuantity` — since the reference report shows both as separate panels over the same rows.
 */
analysisRouter.get('/analysis/top-securities-nin', requireScreen('analysis'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const q = req.query;
    const { range } = resolveAnalysisRange(q as AnalysisFilters, ANALYSIS_MAX_DAYS, 'Choose a historical NIN report range of up to 366 days.');
    const rawB2BrokerCode = typeof q.rawCode === 'string' && q.rawCode ? q.rawCode : undefined;
    const marketId = toIntOrUndefined(q.marketId);
    const direction = typeof q.side === 'string' && q.side ? (q.side.toLowerCase() === 'sell' ? 'Sell' : 'Buy') : undefined;
    const bloomberg = typeof q.securitySearch === 'string' && q.securitySearch ? q.securitySearch.toUpperCase() : undefined;
    const ibText = typeof q.ibOrClientList === 'string' && q.ibOrClientList ? q.ibOrClientList : undefined;
    const ib = ibText !== undefined ? toIntOrUndefined(ibText) : undefined;
    const ibNeedle = ibText !== undefined && ib === undefined ? ibText.toLowerCase() : undefined;
    const ninNeedle = typeof q.nin === 'string' && q.nin ? q.nin.toLowerCase() : undefined;

    const enabledMarkets = await getEnabledDmaMarkets();
    const grouped = new Map<string, TopSecNinGroupRow>();
    for (const order of db.orders.orders) {
      if (!enabledMarkets.ids.has(order.marketId)) continue;
      if (!inRange(order.orderTime, range)) continue;
      if (order.executedQuantity <= 0) continue;
      if (rawB2BrokerCode && order.b2bBroker !== rawB2BrokerCode) continue;
      if (marketId !== undefined && order.marketId !== marketId) continue;
      if (direction && order.orderType !== direction) continue;
      if (bloomberg && !order.bloombergCode.toUpperCase().includes(bloomberg)) continue;
      if (ib !== undefined && order.ib !== ib) continue;
      if (!MATRIX_MARKET_CODES.includes(marketCodeOf(order.marketId))) continue;

      const broker = findB2Broker(order.b2bBrokerId);
      const security = db.securities.findSecurity(order.securityId);
      const client = order.clientId ? db.clients.clients.find((c) => c.clientId === order.clientId) : findClientByAccountCode(order.account);
      if (!broker || !security || !client) continue;
      if (ibNeedle !== undefined) {
        const label = normalizeBrokerLabel(broker.code).toLowerCase();
        const groupMatch = db.accessControl.clientListGroupsState.some((g) => g.rawCodes.includes(broker.code) && (g.id === ibText || g.name.toLowerCase().includes(ibNeedle)));
        const automatic=ibText?.match(/^auto:(ib|ibfm):(\d+)(?::(\d+))?$/),automaticMatch=Boolean(automatic&&broker.accountsBrokerId===Number(automatic[2])&&(automatic[1]==='ib'||broker.accountsAdviserId===Number(automatic[3])));
        if (!broker.code.toLowerCase().includes(ibNeedle) && !label.includes(ibNeedle) && !groupMatch&&!automaticMatch) continue;
      }
      if (ninNeedle !== undefined && !maskNin(client.nin ?? '').toLowerCase().includes(ninNeedle)) continue;

      const dollarRate = dollarRates[order.currencyCode] ?? 1;
      const amountUsd = dollarRate > 0 ? (order.executedQuantity * order.price) / dollarRate : 0;
      const market = marketCodeOf(order.marketId);

      const key = `${market}|${order.bloombergCode}|${order.orderType}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.amountUsd += amountUsd;
        existing.quantity += order.executedQuantity;
      } else {
        grouped.set(key, {
          market,
          marketId: order.marketId,
          bloomberg: order.bloombergCode,
          securityName: security.nameE,
          accountsBrokerId: broker.accountsBrokerId,
          side: order.orderType,
          amountUsd,
          quantity: order.executedQuantity
        });
      }
    }

    let rows = Array.from(grouped.values());
    rows = applySaudiWall(rows, user, (r) => r.accountsBrokerId, (r) => r.marketId);

    const rankSideByAmount = (market: string, side: 'Buy' | 'Sell') => {
      return rows
        .filter((r) => r.market === market && r.side === side)
        .sort((a, b) => b.amountUsd - a.amountUsd)
        .slice(0, 10)
        .map((r, i) => ({ bloombergCode: r.bloomberg, securityName: r.securityName, amountUsd: round2(r.amountUsd), rank: i + 1 }));
    };
    const rankSideByQuantity = (market: string, side: 'Buy' | 'Sell') => {
      return rows
        .filter((r) => r.market === market && r.side === side)
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 10)
        .map((r, i) => ({ bloombergCode: r.bloomberg, securityName: r.securityName, quantity: r.quantity, rank: i + 1 }));
    };

    const byAmount = MATRIX_MARKET_CODES.map((market) => ({ market, buy: rankSideByAmount(market, 'Buy'), sell: rankSideByAmount(market, 'Sell') })).filter(
      (g) => g.buy.length > 0 || g.sell.length > 0
    );
    const byQuantity = MATRIX_MARKET_CODES.map((market) => ({ market, buy: rankSideByQuantity(market, 'Buy'), sell: rankSideByQuantity(market, 'Sell') })).filter(
      (g) => g.buy.length > 0 || g.sell.length > 0
    );

    res.json(
      buildEnvelope({
        data: [{ byAmount, byQuantity }],
        appliedScope: { ...describeScope(user), fromUtc: range.fromUtc.toISOString(), toUtc: range.toUtc.toISOString() }
      })
    );
  } catch (err) {
    next(err);
  }
});
