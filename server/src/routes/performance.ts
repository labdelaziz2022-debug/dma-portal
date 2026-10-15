/**
 * DMA performance screen. Today reads DMAstream; Historical reads Arch_dmastream.
 * Both paths are date-bounded and aggregate the production DMAServicesMessages
 * ProcessingTime facts into OPS, per-market/per-hub averages, the global monitor,
 * latency trend, paginated raw rows, and CSV export.
 *
 * Filters accept multiple hub/market/msgType values (comma-separated) so a caller can look at
 * several hubs feeding one market, or one hub feeding several markets, in the same request —
 * both the per-market and per-hub breakdowns below are simply computed over that filtered set.
 *
 * `aggregation` (raw|p90|p95|p99) controls the round-trip AVG/MIN/MAX figures: "raw" is the true
 * unfiltered stat; p90/p95/p99 trim the top of the distribution before recomputing avg/min/max,
 * per the user's request to have the percentile views strip outliers out of min/max rather than
 * show a separate percentile figure. See mockData/performance.ts `statsFor` for the exact method.
 */
import { performanceInvestigation } from '../lib/performanceInvestigation';
import { Router } from 'express';
import { db } from '../db';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { badRequest } from '../lib/errors';
import { cache, TtlCache, REPORTING_TTL_MS } from '../lib/cache';
import { LatencyFact, HUB_SERVICE_CODES, MARKET_SERVICE_CODES, MSG_TYPES, AGGREGATION_MODES, AggregationMode, filterByTimeOfDay } from '../mockData/performance';
import { asPerformanceDatabaseError, findPerformanceFacts, loadPerformanceSqlReference } from '../db/performanceRepository';
import { streamAnalysisUseSqlServer } from '../db/sqlServer';

export const performanceRouter = Router();

type Source = 'today' | 'historical';

function resolveSource(raw: unknown): Source {
  return raw === 'historical' ? 'historical' : 'today';
}

function resolveAggregation(raw: unknown): AggregationMode {
  return typeof raw === 'string' && (AGGREGATION_MODES as string[]).includes(raw) ? (raw as AggregationMode) : 'raw';
}

interface CommonFilters {
  hubServiceCodes: string[];
  marketServiceCodes: string[];
  msgTypes: string[];
  fromTime?: string;
  toTime?: string;
}

const TIME_OF_DAY_RE = /^\d{2}:\d{2}(:\d{2})?$/;

/** Splits a comma-separated query param into a validated list; `undefined`/empty means "no
 * filter on this axis" (every value passes), which is what lets the client multi-select any
 * combination of hubs/markets rather than being pinned to exactly one of each. */
function parseMulti(raw: unknown, paramName: string): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  const values = raw.split(',').map((v) => v.trim()).filter(Boolean);
  for (const v of values) {
    if (v.length > 100 || [...v].some((character) => character.charCodeAt(0) < 32)) {
      throw badRequest(`${paramName} contains an invalid value.`);
    }
  }
  return values;
}

function readCommonFilters(q: Record<string, unknown>): CommonFilters {
  const hubServiceCodes = parseMulti(q.hubServiceCode, 'hubServiceCode');
  const marketServiceCodes = parseMulti(q.marketServiceCode, 'marketServiceCode');
  const msgTypes = parseMulti(q.msgType, 'msgType');

  const fromTime = typeof q.fromTime === 'string' && q.fromTime ? q.fromTime : undefined;
  const toTime = typeof q.toTime === 'string' && q.toTime ? q.toTime : undefined;
  if (fromTime && !TIME_OF_DAY_RE.test(fromTime)) throw badRequest('fromTime must be HH:mm or HH:mm:ss.');
  if (toTime && !TIME_OF_DAY_RE.test(toTime)) throw badRequest('toTime must be HH:mm or HH:mm:ss.');

  return { hubServiceCodes, marketServiceCodes, msgTypes, fromTime, toTime };
}

function applyFilters(facts: LatencyFact[], f: CommonFilters): LatencyFact[] {
  const filtered = facts.filter(
    (fact) =>
      (f.hubServiceCodes.length === 0 || f.hubServiceCodes.includes(fact.hubServiceCode)) &&
      (f.marketServiceCodes.length === 0 || f.marketServiceCodes.includes(fact.marketServiceCode)) &&
      (f.msgTypes.length === 0 || f.msgTypes.includes(fact.msgType))
  );
  return filterByTimeOfDay(filtered, f.fromTime, f.toTime);
}

const HISTORICAL_MAX_DAYS = 31;
const PERFORMANCE_FACT_CAP = 250_000;
const CAIRO_BUSINESS_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function businessDateOf(timestampUtc: string): string {
  return CAIRO_BUSINESS_DATE.format(new Date(timestampUtc));
}

/** Resolves the day(s) of facts a request should read, honoring `source` and (for historical)
 * an optional fromDate/toDate range bounded to HISTORICAL_MAX_DAYS. */
function utcDayRange(dateText: string): { fromUtc: Date; toUtc: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) throw badRequest('Date values must use YYYY-MM-DD.');
  const fromUtc = new Date(`${dateText}T00:00:00.000Z`);
  if (Number.isNaN(fromUtc.getTime())) throw badRequest('Date values must use YYYY-MM-DD.');
  return { fromUtc, toUtc: new Date(fromUtc.getTime() + 24 * 60 * 60 * 1000) };
}

async function readSqlFacts(source: Source, fromUtc: Date, toUtc: Date) {
  try {
    return await findPerformanceFacts(source, fromUtc, toUtc);
  } catch (error) {
    throw asPerformanceDatabaseError(error);
  }
}

async function readSqlFactsCached(source: Source, fromUtc: Date, toUtc: Date, forceRefresh = false) {
  const key = `performance:sql-facts:${source}:${fromUtc.toISOString()}:${toUtc.toISOString()}`;
  if (forceRefresh) {
    const result = await readSqlFacts(source, fromUtc, toUtc);
    cache.set(key, result, REPORTING_TTL_MS);
    return result;
  }
  return cache.getOrSet(key, REPORTING_TTL_MS, () => readSqlFacts(source, fromUtc, toUtc));
}

async function readSqlReference() {
  try {
    return await loadPerformanceSqlReference();
  } catch (error) {
    throw asPerformanceDatabaseError(error);
  }
}

async function resolveFactDays(
  q: Record<string, unknown>,
  source: Source,
  forceRefresh = false
): Promise<{ businessDate: string; facts: LatencyFact[] }[]> {
  if (!streamAnalysisUseSqlServer()) {
    if (source === 'today') return [{ businessDate: db.performance.TODAY_DATE, facts: db.performance.todayFacts }];
    const fromDate = typeof q.fromDate === 'string' && q.fromDate ? q.fromDate : undefined;
    const toDate = typeof q.toDate === 'string' && q.toDate ? q.toDate : undefined;
    if (fromDate && toDate) {
      const span = (new Date(toDate).getTime() - new Date(fromDate).getTime()) / (24 * 60 * 60 * 1000);
      if (span > HISTORICAL_MAX_DAYS) throw badRequest(`Historical range cannot exceed ${HISTORICAL_MAX_DAYS} days.`);
    }
    let days = db.performance.historicalFacts;
    if (fromDate) days = days.filter((d) => d.businessDate >= fromDate);
    if (toDate) days = days.filter((d) => d.businessDate <= toDate);
    if (days.length === 0) throw badRequest('No historical data available for the selected range.');
    return days;
  }

  if (source === 'today') {
    const businessDate = CAIRO_BUSINESS_DATE.format(new Date());
    const range = utcDayRange(businessDate);
    const result = await readSqlFactsCached(source, range.fromUtc, range.toUtc, forceRefresh);
    if (result.truncated) throw badRequest(`Today's performance set exceeds the ${PERFORMANCE_FACT_CAP.toLocaleString()}-record reporting safety limit.`);
    return [{ businessDate, facts: result.facts }];
  }

  const fromDate = typeof q.fromDate === 'string' && q.fromDate ? q.fromDate : undefined;
  const toDate = typeof q.toDate === 'string' && q.toDate ? q.toDate : undefined;
  const reference = !fromDate && !toDate ? await readSqlReference() : undefined;
  const latest = reference?.historicalBusinessDates.at(-1);
  const resolvedFrom = fromDate ?? toDate ?? latest;
  const resolvedTo = toDate ?? fromDate ?? latest;
  if (!resolvedFrom || !resolvedTo) throw badRequest('No historical DMAStream dates are available.');
  const fromRange = utcDayRange(resolvedFrom);
  const toRange = utcDayRange(resolvedTo);
  if (fromRange.fromUtc > toRange.fromUtc) throw badRequest('fromDate must be on or before toDate.');
  const span = (toRange.fromUtc.getTime() - fromRange.fromUtc.getTime()) / (24 * 60 * 60 * 1000);
  if (span > HISTORICAL_MAX_DAYS) throw badRequest(`Historical range cannot exceed ${HISTORICAL_MAX_DAYS} days.`);

  const result = await readSqlFactsCached(source, fromRange.fromUtc, toRange.toUtc, forceRefresh);
  if (result.truncated) throw badRequest(`This historical selection exceeds ${PERFORMANCE_FACT_CAP.toLocaleString()} paired records. Use a shorter date range.`);
  const byDate = new Map<string, LatencyFact[]>();
  for (const fact of result.facts) {
    const businessDate = businessDateOf(fact.timestampUtc);
    const rows = byDate.get(businessDate) ?? [];
    rows.push(fact);
    byDate.set(businessDate, rows);
  }
  const days = [...byDate.entries()]
    .map(([businessDate, facts]) => ({ businessDate, facts }))
    .sort((a, b) => a.businessDate.localeCompare(b.businessDate));
  if (days.length === 0) throw badRequest('No historical data available for the selected range.');
  return days;
}

performanceRouter.get('/performance', requireScreen('performance'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const source = resolveSource(req.query.source);
    const aggregation = resolveAggregation(req.query.aggregation);
    const filters = readCommonFilters(req.query as Record<string, unknown>);
    // `noCache=true` is sent by the client's explicit Refresh button — it skips the reporting
    // TTL cache read so the click genuinely recomputes rather than replaying a value served
    // from within the last ~20s window (the freshly-computed result is still written back to
    // the cache so ordinary polling stays fast afterward). Note the underlying mock fact set is
    // static per server process, so a forced recompute yields identical figures here — against
    // a real DB this same code path would return genuinely new numbers.
    const noCache = req.query.noCache === 'true';

    const cacheQuery = { ...req.query }; delete cacheQuery.noCache;
    const cacheKey = `performance:${source}:${aggregation}:${TtlCache.hashFilters(cacheQuery)}`;
    const computeBundle = async () => {
      const days = await resolveFactDays(req.query as Record<string, unknown>, source, noCache);
      const facts = applyFilters(
        days.flatMap((d) => d.facts),
        filters
      );

      const opsSeries = db.performance.opsSeriesOverall(facts).map((s) => ({ secondUtc: s.secondBucket, ops: s.ordersPerSecond }));
      const maxOps = opsSeries.reduce((max, s) => Math.max(max, s.ops), 0);
      const avgOps = opsSeries.length ? Math.round((opsSeries.reduce((sum, s) => sum + s.ops, 0) / opsSeries.length) * 10000) / 10000 : 0;

      const summary = { totalOrders: facts.length, maxOps, avgOps };

      const marketCodes = filters.marketServiceCodes.length > 0 ? filters.marketServiceCodes : MARKET_SERVICE_CODES;
      const hubCodes = filters.hubServiceCodes.length > 0 ? filters.hubServiceCodes : HUB_SERVICE_CODES;

      const perMarketSeries = db.performance
        .opsSeriesByMarket(facts, marketCodes)
        .map((m) => ({ marketServiceCode: m.marketServiceCode, series: m.series.map((s) => ({ secondUtc: s.secondBucket, ops: s.ordersPerSecond })) }));
      const perHubSeries = db.performance
        .opsSeriesByHub(facts, hubCodes)
        .map((h) => ({ hubServiceCode: h.hubServiceCode, series: h.series.map((s) => ({ secondUtc: s.secondBucket, ops: s.ordersPerSecond })) }));

      const marketSummary = db.performance.marketRoundTripSummaries(facts, aggregation, marketCodes);
      const hubSummary = db.performance.hubRoundTripSummaries(facts, aggregation, hubCodes);
      const overallSummary = db.performance.overallRoundTripSummary(facts, aggregation);
      // Minute-bucketed intraday spine — only meaningful for "today" (one business day). For
      // "historical" (potentially many days) it would be either too sparse per-day or an
      // unbounded number of points; the existing per-day "Daily trend" tab (dailyTrend, above)
      // is the right time view for a multi-day historical range instead.
      const rttSeries =
        source === 'today'
          ? db.performance.rttSeriesOverall(facts, aggregation).map((s) => ({ minuteUtc: s.minuteBucket, avgTotalRoundTripMs: s.avgTotalRoundTripMs, avgMarketRoundTripMs:s.avgMarketRoundTripMs, avgSystemRoundTripMs:s.avgSystemRoundTripMs }))
          : [];

      const dailyTrend =
        source === 'historical' ? db.performance.dailyTrendFor(days.map((d) => ({ ...d, facts: applyFilters(d.facts, filters) })), aggregation) : [];

      return {
        source,
        aggregation,
        businessDates: days.map((d) => d.businessDate),
        summary,
        overallSummary,
        opsSeries,
        perMarketSeries,
        perHubSeries,
        marketSummary,
        hubSummary,
        dailyTrend,
        rttSeries,
        investigation: performanceInvestigation(facts)
      };
    };
    const bundle = noCache ? await computeBundle() : await cache.getOrSet(cacheKey, REPORTING_TTL_MS, computeBundle);
    if (noCache) cache.set(cacheKey, bundle, REPORTING_TTL_MS);

    res.json(
      buildEnvelope({
        data: [bundle],
        appliedScope: {
          ...describeScope(user),
          source,
          dataSource: streamAnalysisUseSqlServer() ? (source === 'today' ? 'DMAstream' : 'Arch_dmastream') : 'mock',
          aggregation,
          ...filters
        }
      })
    );
  } catch (err) {
    next(err);
  }
});

// ---- Raw messages: SELECT * FROM #max_market_time, exposed as its own paginated/exportable
// endpoint. Bounded to exactly one business day regardless of source — "today" always is one
// day; "historical" here takes a single `businessDate` (not a range) to keep any one response
// bounded, same principle as every other interactive grid in this API. ----

interface MessagesFilters extends CommonFilters {
  search?: string;
}

async function resolveSingleDay(
  q: Record<string, unknown>,
  source: Source,
  forceRefresh = false
): Promise<{ businessDate: string; facts: LatencyFact[] }> {
  if (!streamAnalysisUseSqlServer()) {
    if (source === 'today') return { businessDate: db.performance.TODAY_DATE, facts: db.performance.todayFacts };
    const businessDate = typeof q.businessDate === 'string' && q.businessDate ? q.businessDate : undefined;
    if (!businessDate) throw badRequest('businessDate is required when source=historical.');
    const day = db.performance.historicalFacts.find((d) => d.businessDate === businessDate);
    if (!day) throw badRequest(`No historical data for ${businessDate}.`);
    return day;
  }

  const businessDate =
    source === 'today'
      ? CAIRO_BUSINESS_DATE.format(new Date())
      : typeof q.businessDate === 'string' && q.businessDate
        ? q.businessDate
        : undefined;
  if (!businessDate) throw badRequest('businessDate is required when source=historical.');
  const range = utcDayRange(businessDate);
  const result = await readSqlFactsCached(source, range.fromUtc, range.toUtc, forceRefresh);
  if (result.truncated) throw badRequest(`This business day exceeds the ${PERFORMANCE_FACT_CAP.toLocaleString()}-record reporting safety limit.`);
  return { businessDate, facts: result.facts };
}

function toMessageRow(f: LatencyFact) {
  return {
    b2bClOrdId: f.b2bClOrdId,
    mktClOrdId: f.mktClOrdId,
    orderId: f.orderId,
    msgType: f.msgType,
    hubServiceCode: f.hubServiceCode,
    marketServiceCode: f.marketServiceCode,
    timestampUtc: f.timestampUtc,
    totalRoundTripMs: f.totalRoundTrip,
    marketRoundTripMs: f.marketRoundTrip,
    systemRoundTripMs: f.systemRoundTrip
  };
}

function filterMessages(facts: LatencyFact[], f: MessagesFilters): LatencyFact[] {
  let rows = applyFilters(facts, f);
  if (f.search) {
    const needle = f.search.toLowerCase();
    rows = rows.filter(
      (r) => r.b2bClOrdId.toLowerCase().includes(needle) || r.mktClOrdId.toLowerCase().includes(needle) || String(r.orderId).includes(needle)
    );
  }
  return rows;
}

performanceRouter.get('/performance/messages', requireScreen('performance'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const source = resolveSource(req.query.source);
    const filters: MessagesFilters = { ...readCommonFilters(req.query as Record<string, unknown>) };
    if (typeof req.query.search === 'string' && req.query.search) filters.search = req.query.search;
    const day = await resolveSingleDay(req.query as Record<string, unknown>, source);
    const pageSize = resolvePageSize(req.query.pageSize);
    const cursorOrderId = typeof req.query.cursorOrderId === 'string' ? Number(req.query.cursorOrderId) : undefined;

    const cacheKey = `performance:messages:${source}:${day.businessDate}:${TtlCache.hashFilters(req.query as Record<string, unknown>)}`;
    const rows = await cache.getOrSet(cacheKey, REPORTING_TTL_MS, () =>
      [...filterMessages(day.facts, filters)].sort((a, b) => b.orderId - a.orderId)
    );

    let page = rows;
    if (cursorOrderId !== undefined && Number.isFinite(cursorOrderId)) {
      page = rows.filter((r) => r.orderId < cursorOrderId);
    }
    const pageRows = page.slice(0, pageSize);
    const hasMore = page.length > pageSize;
    const nextCursor = hasMore && pageRows.length > 0 ? String(pageRows[pageRows.length - 1].orderId) : null;

    res.json(
      buildEnvelope({
        data: pageRows.map(toMessageRow),
        nextCursor,
        hasMore,
        appliedScope: {
          ...describeScope(user),
          source,
          dataSource: streamAnalysisUseSqlServer() ? (source === 'today' ? 'DMAstream' : 'Arch_dmastream') : 'mock',
          businessDate: day.businessDate,
          ...filters
        }
      })
    );
  } catch (err) {
    next(err);
  }
});

// ---- Compatibility raw bulk fetch. The main dashboard now uses the server-side bundle so its
// figures are not based on this capped payload; the Raw messages tab uses the paginated endpoint. ----
performanceRouter.get('/performance/raw', requireScreen('performance'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const source = resolveSource(req.query.source);
    const noCache = req.query.noCache === 'true';
    const day = await resolveSingleDay(req.query as Record<string, unknown>, source, noCache);

    const RAW_CAP = 10000;
    const cacheKey = `performance:raw:${source}:${day.businessDate}`;
    const computeRows = () => [...day.facts].sort((a, b) => b.orderId - a.orderId).slice(0, RAW_CAP).map(toMessageRow);
    const rows = noCache ? computeRows() : await cache.getOrSet(cacheKey, REPORTING_TTL_MS, computeRows);
    if (noCache) cache.set(cacheKey, rows, REPORTING_TTL_MS);

    const warnings: string[] = [];
    if (day.facts.length > RAW_CAP) {
      warnings.push(`Raw dataset capped at ${RAW_CAP} rows; ${day.facts.length - RAW_CAP} additional row(s) were not included.`);
    }

    res.json(
      buildEnvelope({
        data: rows,
        appliedScope: {
          ...describeScope(user),
          source,
          dataSource: streamAnalysisUseSqlServer() ? (source === 'today' ? 'DMAstream' : 'Arch_dmastream') : 'mock',
          businessDate: day.businessDate
        },
        warnings
      })
    );
  } catch (err) {
    next(err);
  }
});

performanceRouter.get('/performance/messages/export.csv', requireScreen('performance'), async (req, res, next) => {
  try {
    const source = resolveSource(req.query.source);
    const filters: MessagesFilters = { ...readCommonFilters(req.query as Record<string, unknown>) };
    if (typeof req.query.search === 'string' && req.query.search) filters.search = req.query.search;
    const day = await resolveSingleDay(req.query as Record<string, unknown>, source);

    const CAP = 5000;
    const rows = filterMessages(day.facts, filters).sort((a, b) => b.orderId - a.orderId);
    const truncated = rows.length > CAP;
    const exportRows = rows.slice(0, CAP).map(toMessageRow);
    const headerRow = [
      'b2bClOrdId',
      'mktClOrdId',
      'orderId',
      'msgType',
      'hubServiceCode',
      'marketServiceCode',
      'timestampUtc',
      'totalRoundTripMs',
      'marketRoundTripMs',
      'systemRoundTripMs'
    ];
    const csvEscape = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headerRow.join(','), ...exportRows.map((r) => headerRow.map((h) => csvEscape((r as Record<string, unknown>)[h])).join(','))];

    if (truncated) {
      res.setHeader('X-Warnings', `Export capped at ${CAP} rows; ${rows.length - CAP} additional matching row(s) were not included.`);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dma-performance-${day.businessDate}.csv"`);
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

performanceRouter.get('/performance/reference', requireScreen('performance'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const reference = streamAnalysisUseSqlServer()
      ? await cache.getOrSet('performance:sql-reference', 5 * 60 * 1000, readSqlReference)
      : {
          hubServiceCodes: [...HUB_SERVICE_CODES],
          marketServiceCodes: [...MARKET_SERVICE_CODES],
          msgTypes: [...MSG_TYPES],
          historicalBusinessDates: db.performance.historicalFacts.map((d) => d.businessDate)
        };
    res.json(
      buildEnvelope({
        data: [
          {
            hubServiceCodes: reference.hubServiceCodes,
            marketServiceCodes: reference.marketServiceCodes,
            msgTypes: reference.msgTypes,
            aggregationModes: AGGREGATION_MODES,
            historicalBusinessDates: reference.historicalBusinessDates
          }
        ],
        appliedScope: {
          ...describeScope(user),
          todayDataSource: streamAnalysisUseSqlServer() ? 'DMAstream' : 'mock',
          historicalDataSource: streamAnalysisUseSqlServer() ? 'Arch_dmastream' : 'mock'
        }
      })
    );
  } catch (err) {
    next(err);
  }
});
