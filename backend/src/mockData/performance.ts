/**
 * DMA technical performance — mock stand-in for the production query the user supplied
 * directly (2026-09), which supersedes the earlier draft this file used to mirror. That query:
 *
 *   1. Builds #max_market_time via two CTEs (FullData_Total / FullData_Market) joining
 *      DMAStream.DMAServicesMessages request/response pairs, keeping the fastest (rn = 1) match
 *      per ReceivedClOrdID, for ONE business day (`@myTime = CAST(GETDATE() AS DATE)`).
 *   2. Returns five result sets from that temp table: orders/sec overall, orders/sec per
 *      MarketServiceCode, AVG/MIN/MAX round-trip per MarketServiceCode, orders/sec per
 *      HubServiceCode, and finally the raw fact rows themselves (`SELECT * FROM #max_market_time`).
 *
 * The live query itself has no percentile columns — but the user separately asked for a
 * P90/P95/P99/Raw toggle (mirroring the older Power BI dashboard they showed us) that trims
 * outliers out of the avg/min/max rather than a `PERCENTILE_CONT` figure. `roundTripStats` below
 * implements that: "Raw" is the true, unfiltered avg/min/max (spikes included); "P90"/"P95"/"P99"
 * sorts ascending and keeps only the bottom N% before recomputing avg/min/max, so one 13-second
 * outlier can no longer blow out the max shown to an ops reviewer scanning for real degradation.
 *
 * Real HubServiceCode / MarketServiceCode / MsgType vocabulary and round-trip ranges below were
 * read directly from the sample export the user attached (`DMA_preformace_sample.xlsx`), not
 * invented: HubServiceCode ∈ {BLPInBoundRouter, FDSInBoundRouter, RORINBound, RORINBoundRouter,
 * LD4InBound}; MarketServiceCode ∈ {DirectADX, DirectDFM, DirectEGX, DirectKSA, DirectKuwait,
 * ROROutBound}; MsgType ∈ {D, F, G}; TotalRoundTrip observed min/avg/max ≈ 20 / 138 / 13,734 ms.
 *
 * "Today" vs "historical": the live query is always bounded to one business day. The portal's
 * historical view is a deliberate mock stand-in for pointing the same query at a separate
 * historical/archive database — see backend/src/db/README.md and routes/performance.ts for the
 * documented swap-in seam. `buildDay` below is reused for both: `todayFacts` is one day (today,
 * matching the sample's actual date/window), `historicalFacts` is many prior business days.
 */
import { Rng } from '../lib/rng';

export const HUB_SERVICE_CODES = ['BLPInBoundRouter', 'FDSInBoundRouter', 'RORINBound', 'RORINBoundRouter', 'LD4InBound'] as const;
export const MARKET_SERVICE_CODES = ['DirectADX', 'DirectDFM', 'DirectEGX', 'DirectKSA', 'DirectKuwait', 'ROROutBound'] as const;
export const MSG_TYPES = ['D', 'F', 'G'] as const;

export type HubServiceCode = (typeof HUB_SERVICE_CODES)[number];
export type MarketServiceCode = (typeof MARKET_SERVICE_CODES)[number];

/** "Raw" = true avg/min/max, spikes included. p90/p95/p99 sort ascending and trim to the bottom
 * N% before recomputing avg/min/max — a deliberate outlier-removal feature the user asked for
 * (distinct from a real PERCENTILE_CONT figure, which the source query doesn't compute either). */
export type AggregationMode = 'raw' | 'p90' | 'p95' | 'p99';
export const AGGREGATION_MODES: AggregationMode[] = ['raw', 'p90', 'p95', 'p99'];

export interface LatencyFact {
  marketId?: number;
  marketRoundTripValid?: boolean;
  b2bClOrdId: string;
  mktClOrdId: string;
  orderId: number;
  msgType: string;
  hubServiceCode: string;
  marketServiceCode: string;
  timestampUtc: string;
  totalRoundTrip: number;
  marketRoundTrip: number;
  systemRoundTrip: number;
}

export const TODAY_DATE = '2026-09-02'; // matches mockNow() in lib/dateRange.ts and the sample export's date
const TODAY = TODAY_DATE;
const TODAY_START_HOUR = 5; // 05:30 in the sample — window opens a little before that
const TODAY_END_HOUR = 14; // mockNow() is 14:00 UTC — "today" runs up to "now"

let orderIdSeq = 21400000;
let correlationSeq = 0;

/** One business day's worth of latency facts across a hub-open-to-now window. */
function buildDay(rng: Rng, dateIso: string, startHour: number, endHour: number, targetCount: number): LatencyFact[] {
  const start = new Date(`${dateIso}T${String(startHour).padStart(2, '0')}:00:00.000Z`);
  const totalSeconds = Math.max(1, (endHour - startHour) * 3600);
  const facts: LatencyFact[] = [];

  for (let i = 0; i < targetCount; i++) {
    // Busier mid-session, quieter at the open/close edges.
    const t = rng.decimal(0, 1, 6);
    const midDistance = Math.abs(t - 0.5) * 2;
    if (rng.decimal(0, 1, 4) > 1 - midDistance * 0.35) continue; // thin out the edges a bit
    const secondOffset = Math.floor(t * totalSeconds);
    const timestamp = new Date(start.getTime() + secondOffset * 1000 + rng.int(0, 999));

    const hubServiceCode = rng.pick([...HUB_SERVICE_CODES]);
    const marketServiceCode = rng.pick([...MARKET_SERVICE_CODES]);
    const msgType = rng.pick([...MSG_TYPES, 'D', 'D']); // weight D heaviest, matches the sample's mix

    // ~2% of messages spike hard (a slow market response or a retry) — real range from the
    // sample: total RT min/avg/max ≈ 20 / 138 / 13,734 ms. Keeping some spikes in the mock data
    // is deliberate: the alerts feature (and the P90/P95/P99 outlier-trim toggle) both need real
    // outliers to actually have something to breach / trim.
    const isSpike = rng.decimal(0, 1, 4) < 0.02;
    const systemRoundTrip = isSpike ? rng.decimal(200, 2000, 4) : rng.decimal(16, 45, 4);
    const marketRoundTrip = isSpike ? rng.decimal(500, 13500, 4) : rng.decimal(1, 260, 4);
    const totalRoundTrip = Math.round((marketRoundTrip + systemRoundTrip) * 10000) / 10000;

    const orderId = orderIdSeq++;
    const suffix = correlationSeq++;
    facts.push({
      b2bClOrdId: `${184561000 + (suffix % 900)}-RH0JKN${(suffix % 9999).toString().padStart(4, '0')}`,
      mktClOrdId: `DMA-${orderId}001`,
      orderId,
      msgType,
      hubServiceCode,
      marketServiceCode,
      timestampUtc: timestamp.toISOString(),
      totalRoundTrip,
      marketRoundTrip: Math.round(marketRoundTrip * 10000) / 10000,
      systemRoundTrip: Math.round(systemRoundTrip * 10000) / 10000
    });
  }

  facts.sort((a, b) => (a.timestampUtc < b.timestampUtc ? -1 : a.timestampUtc > b.timestampUtc ? 1 : 0));
  return facts;
}

export const todayFacts: LatencyFact[] = buildDay(new Rng(20260902), TODAY, TODAY_START_HOUR, TODAY_END_HOUR, 6000);

/** Prior business days (weekdays only), oldest first — the mock stand-in for a separate
 * historical/archive database the "Historical" source option would point the same query at. */
function buildHistoricalFacts(days: number): { businessDate: string; facts: LatencyFact[] }[] {
  const rng = new Rng(20260101);
  const out: { businessDate: string; facts: LatencyFact[] }[] = [];
  const base = new Date(`${TODAY}T00:00:00.000Z`);
  for (let dayOffset = days; dayOffset >= 1; dayOffset--) {
    const day = new Date(base);
    day.setUTCDate(day.getUTCDate() - dayOffset);
    const dow = day.getUTCDay();
    if (dow === 5 || dow === 6) continue; // Fri/Sat weekend, matching the region's trading week
    const businessDate = day.toISOString().slice(0, 10);
    out.push({ businessDate, facts: buildDay(rng, businessDate, 5, 15, 2600) });
  }
  return out;
}

export const historicalFacts = buildHistoricalFacts(45);
export const historicalFactsFlat: LatencyFact[] = historicalFacts.flatMap((d) => d.facts);

/** Filters facts to a time-of-day window (UTC "HH:mm" or "HH:mm:ss", inclusive both ends) —
 * the "seconds filter from/to" the client's intraday chart and grouped tables use to zoom into
 * part of the business day without re-querying a different date range. */
export function filterByTimeOfDay(facts: LatencyFact[], fromTime?: string, toTime?: string): LatencyFact[] {
  if (!fromTime && !toTime) return facts;
  return facts.filter((f) => {
    const clock = f.timestampUtc.slice(11, 19); // "HH:mm:ss"
    if (fromTime && clock < fromTime) return false;
    if (toTime && clock > toTime) return false;
    return true;
  });
}

// ---- Second-bucket OPS spine helpers ----
export interface SecondBucket {
  secondBucket: string;
  ordersPerSecond: number;
}

function bucketBySecond(facts: LatencyFact[]): SecondBucket[] {
  if (facts.length === 0) return [];
  const counts = new Map<string, number>();
  for (const f of facts) {
    const key = f.timestampUtc.slice(0, 19) + 'Z'; // truncate to the second
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([secondBucket, ordersPerSecond]) => ({ secondBucket, ordersPerSecond }));
}

export function opsSeriesOverall(facts: LatencyFact[]): SecondBucket[] {
  return bucketBySecond(facts);
}

/** Groups facts by MarketServiceCode, restricted to `codes` when given (multi-select filter —
 * "different hubs to one market" and vice versa both fall straight out of filtering `facts`
 * before calling this, so the grouping logic itself never needs to know about the other axis). */
export function opsSeriesByMarket(facts: LatencyFact[], codes: readonly string[] = MARKET_SERVICE_CODES): { marketServiceCode: string; series: SecondBucket[] }[] {
  return codes.map((code) => ({ marketServiceCode: code, series: bucketBySecond(facts.filter((f) => f.marketServiceCode === code)) })).filter((m) => m.series.length > 0);
}

export function opsSeriesByHub(facts: LatencyFact[], codes: readonly string[] = HUB_SERVICE_CODES): { hubServiceCode: string; series: SecondBucket[] }[] {
  return codes.map((code) => ({ hubServiceCode: code, series: bucketBySecond(facts.filter((f) => f.hubServiceCode === code)) })).filter((h) => h.series.length > 0);
}

// ---- AVG/MIN/MAX round-trip, with an optional outlier-trimming aggregation mode ----
export interface RoundTripStats {
  totalOrders: number;
  avgTotalRoundTripMs: number;
  minTotalRoundTripMs: number;
  maxTotalRoundTripMs: number;
  avgMarketRoundTripMs: number;
  minMarketRoundTripMs: number;
  maxMarketRoundTripMs: number;
  avgSystemRoundTripMs: number;
  minSystemRoundTripMs: number;
  maxSystemRoundTripMs: number;
}

export interface MarketRoundTripSummary extends RoundTripStats {
  marketServiceCode: string;
}

export interface HubRoundTripSummary extends RoundTripStats {
  hubServiceCode: string;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function percentileOf(mode: AggregationMode): number {
  return mode === 'p90' ? 90 : mode === 'p95' ? 95 : mode === 'p99' ? 99 : 100;
}

/** avg/min/max for one column of values, honoring the aggregation mode. "raw" is the true,
 * unfiltered figure. p90/p95/p99 sort ascending and keep only the bottom N% of the distribution
 * before recomputing — removing the extreme outlier tail from avg, min AND max alike, per the
 * user's request. */
function statsFor(values: number[], mode: AggregationMode): { avg: number; min: number; max: number } {
  if (mode === 'raw') {
    return {
      avg: round4(values.reduce((a, b) => a + b, 0) / values.length),
      min: values.reduce((a, b) => Math.min(a, b)),
      max: values.reduce((a, b) => Math.max(a, b))
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const cutIndex = Math.max(1, Math.ceil((percentileOf(mode) / 100) * sorted.length));
  const trimmed = sorted.slice(0, cutIndex);
  return {
    avg: round4(trimmed.reduce((a, b) => a + b, 0) / trimmed.length),
    min: trimmed[0],
    max: trimmed[trimmed.length - 1]
  };
}

function statsRow(rows: LatencyFact[], mode: AggregationMode): RoundTripStats {
  const total = statsFor(rows.map((r) => r.totalRoundTrip), mode);
  const market = statsFor(rows.map((r) => r.marketRoundTrip), mode);
  const system = statsFor(rows.map((r) => r.systemRoundTrip), mode);
  return {
    totalOrders: rows.length,
    avgTotalRoundTripMs: total.avg,
    minTotalRoundTripMs: total.min,
    maxTotalRoundTripMs: total.max,
    avgMarketRoundTripMs: market.avg,
    minMarketRoundTripMs: market.min,
    maxMarketRoundTripMs: market.max,
    avgSystemRoundTripMs: system.avg,
    minSystemRoundTripMs: system.min,
    maxSystemRoundTripMs: system.max
  };
}

export function marketRoundTripSummaries(facts: LatencyFact[], mode: AggregationMode = 'raw', codes: readonly string[] = MARKET_SERVICE_CODES): MarketRoundTripSummary[] {
  return codes
    .map((code): MarketRoundTripSummary | null => {
      const rows = facts.filter((f) => f.marketServiceCode === code);
      if (rows.length === 0) return null;
      return { marketServiceCode: code, ...statsRow(rows, mode) };
    })
    .filter((s): s is MarketRoundTripSummary => s !== null);
}

export function hubRoundTripSummaries(facts: LatencyFact[], mode: AggregationMode = 'raw', codes: readonly string[] = HUB_SERVICE_CODES): HubRoundTripSummary[] {
  return codes
    .map((code): HubRoundTripSummary | null => {
      const rows = facts.filter((f) => f.hubServiceCode === code);
      if (rows.length === 0) return null;
      return { hubServiceCode: code, ...statsRow(rows, mode) };
    })
    .filter((s): s is HubRoundTripSummary => s !== null);
}

/** The single combined row across every market/hub in the filtered set — the "global monitor"
 * strip the client always shows above the tabs, independent of which tab is active. */
export function overallRoundTripSummary(facts: LatencyFact[], mode: AggregationMode = 'raw'): RoundTripStats | null {
  if (facts.length === 0) return null;
  return statsRow(facts, mode);
}

// ---- Historical daily trend — a bonus rollup over the selected historical range, computed
// from the same stats logic above applied one day at a time (not a separate fabricated series).
// Only meaningful (and only offered) in Historical mode. ----
export interface DailyTrendPoint {
  businessDate: string;
  totalOrders: number;
  avgTotalRoundTripMs: number;
  maxTotalRoundTripMs: number;
}

export function dailyTrendFor(days: { businessDate: string; facts: LatencyFact[] }[], mode: AggregationMode = 'raw'): DailyTrendPoint[] {
  return days
    .filter((d) => d.facts.length > 0)
    .map((d) => {
      const stats = statsRow(d.facts, mode);
      return {
        businessDate: d.businessDate,
        totalOrders: d.facts.length,
        avgTotalRoundTripMs: stats.avgTotalRoundTripMs,
        maxTotalRoundTripMs: stats.maxTotalRoundTripMs
      };
    });
}

// ---- Minute-bucket AVG total round-trip spine — the intraday time chart on the Round-trip tab.
// Bucketed by minute (not second, like the OPS spine) because round-trip is an average of a
// value, not a count: a per-second bucket for a market with a handful of orders/sec is too noisy
// to read as a trend line, where a per-minute average smooths out to something a reviewer can
// actually eyeball for a widening trend or a step change. ----
export interface RttBucket {
  minuteBucket: string;
  avgTotalRoundTripMs: number;
  avgMarketRoundTripMs: number;
  avgSystemRoundTripMs: number;
}

function bucketByMinute(facts: LatencyFact[]): Map<string, LatencyFact[]> {
  const buckets = new Map<string, LatencyFact[]>();
  for (const f of facts) {
    const key = f.timestampUtc.slice(0, 16) + ':00Z'; // truncate to the minute
    const list = buckets.get(key);
    if (list) list.push(f);
    else buckets.set(key, [f]);
  }
  return buckets;
}

export function rttSeriesOverall(facts: LatencyFact[], mode: AggregationMode = 'raw'): RttBucket[] {
  const buckets = bucketByMinute(facts);
  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([minuteBucket, rows]) => ({
      minuteBucket,
      avgTotalRoundTripMs: statsFor(rows.map((r) => r.totalRoundTrip), mode).avg,
      avgMarketRoundTripMs: statsFor(rows.map((r) => r.marketRoundTrip), mode).avg,
      avgSystemRoundTripMs: statsFor(rows.map((r) => r.systemRoundTrip), mode).avg
    }));
}
