import {archiveRequest} from './archiveQueryPolicy';
import {analysisQueryError} from './analysisQueryPolicy';
import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import type { LatencyFact } from '../mockData/performance';
import { dmaStreamEtViewEnabled, getSqlPool, orderHistoryDatabase, ordersDatabase, streamAnalysisDatabase } from './sqlServer';

export type PerformanceSqlSource = 'today' | 'historical';

interface UnknownRow {
  [key: string]: unknown;
}

export interface PerformanceSqlResult {
  facts: LatencyFact[];
  truncated: boolean;
}

export interface PerformanceSqlReference {
  hubServiceCodes: string[];
  marketServiceCodes: string[];
  msgTypes: string[];
  historicalBusinessDates: string[];
}

function numberValue(value: unknown): number {
  const converted = Number(value ?? 0);
  return Number.isFinite(converted) ? converted : 0;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function isoValue(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function quotedDatabase(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`Invalid SQL Server database identifier '${name}'.`);
  }
  return `[${name}]`;
}

/**
 * Parameterized, range-safe form of the supplied DMA Performance query. The
 * source query pairs inbound and market request/response legs, keeps the
 * fastest match per B2B ClOrdID, and derives total, market, and system RTT.
 * Range predicates replace CAST([Timestamp] AS date) filters so SQL Server can
 * use the timestamp index. Business date is included in partitions/joins so a
 * historical multi-day request remains equivalent to running the supplied
 * one-day query once per day.
 */
async function queryPerformanceFacts(
  source: PerformanceSqlSource,
  fromUtc: Date,
  toUtc: Date,
  factLimit = 250_000
): Promise<PerformanceSqlResult> {
  const pool = await getSqlPool(streamAnalysisDatabase(source));
  const messages = source === 'today' && dmaStreamEtViewEnabled?.()
    ? 'dbo.ET_vw_DmaMessagePerformanceFact'
    : 'DMAStream.DMAServicesMessages';
  const ordersDb = quotedDatabase(orderHistoryDatabase(source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const result = await archiveRequest(pool.request(),source)
    .input('FromUtc', sql.VarChar(33), fromUtc.toISOString())
    .input('ToUtc', sql.VarChar(33), toUtc.toISOString())
    .input('FactLimit', sql.Int, factLimit + 1)
    .query<UnknownRow>(`
      ;WITH FullData_Total AS (
        SELECT
          CONVERT(date, t1.[Timestamp]) AS businessDate,
          CAST(t1.ReceivedClOrdID AS varchar(510)) COLLATE SQL_Latin1_General_CP1_CS_AS AS b2bClOrdId,
          m.ReceivedClOrdID AS mktClOrdId,
          t1.ReceivedMessageType AS msgType,
          t2.OrderID AS orderId,
          t1.ServiceName AS hubServiceCode,
          t1.[Timestamp] AS timestampUtc,
          DATEDIFF(millisecond, t1.[Timestamp], t2.[Timestamp]) + t1.ProcessingTime AS totalRoundTrip,
          ROW_NUMBER() OVER (
            PARTITION BY CONVERT(date, t1.[Timestamp]), CAST(t1.ReceivedClOrdID AS varchar(510))
            ORDER BY DATEDIFF(millisecond, t1.[Timestamp], t2.[Timestamp]) + t1.ProcessingTime ASC
          ) AS rn
        FROM ${messages} t1
        INNER JOIN ${messages} m
          ON m.MessageCorrelationID = t1.MessageCorrelationID
          AND m.ReceivedMsgDirection = 'Request'
          AND m.ServiceSequenece = 3
          AND m.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND m.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
        INNER JOIN ${messages} t2
          ON t1.ReceivedClOrdID COLLATE SQL_Latin1_General_CP1_CS_AS = t2.ReceivedClOrdID COLLATE SQL_Latin1_General_CP1_CS_AS
          AND t2.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND t2.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
          AND t2.ServiceName LIKE '%inbound%'
          AND t2.ReceivedMsgDirection = 'Response'
          AND t2.GeneratedExecutionType IN ('NewOrderAccepted', 'EditOrderAccepted', 'CancelOrderAccepted')
        WHERE t1.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND t1.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
          AND t1.ServiceSequenece = 1
          AND t1.ReceivedMsgDirection = 'Request'
      ),
      FullData_Market AS (
        SELECT
          CONVERT(date, t1.[Timestamp]) AS businessDate,
          CAST(t1.ReceivedClOrdID AS varchar(510)) COLLATE SQL_Latin1_General_CP1_CS_AS AS b2bClOrdId,
          m.ServiceName AS marketServiceCode,
          CASE
            WHEN m.[Timestamp] = t2.[Timestamp] THEN t2.ProcessingTime
            ELSE DATEDIFF(millisecond, m.[Timestamp], t2.[Timestamp]) - t2.ProcessingTime
          END AS marketRoundTrip,
          ROW_NUMBER() OVER (
            PARTITION BY CONVERT(date, t1.[Timestamp]), CAST(t1.ReceivedClOrdID AS varchar(510))
            ORDER BY DATEDIFF(millisecond, m.[Timestamp], t2.[Timestamp]) - t2.ProcessingTime ASC
          ) AS rn
        FROM ${messages} t1
        INNER JOIN ${messages} m
          ON m.MessageCorrelationID = t1.MessageCorrelationID
          AND m.ReceivedMsgDirection = 'Request'
          AND m.ServiceSequenece = 3
          AND m.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND m.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
        INNER JOIN ${messages} t2
          ON m.ReceivedClOrdID COLLATE SQL_Latin1_General_CP1_CS_AS = t2.ReceivedClOrdID COLLATE SQL_Latin1_General_CP1_CS_AS
          AND t2.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND t2.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
          AND t2.ReceivedMsgDirection = 'Response'
          AND t2.GeneratedExecutionType IN ('NewOrderAccepted', 'EditOrderAccepted', 'CancelOrderAccepted')
          AND t2.ServiceSequenece = 1
        WHERE t1.[Timestamp] >= CONVERT(datetime2, @FromUtc, 127)
          AND t1.[Timestamp] < CONVERT(datetime2, @ToUtc, 127)
          AND t1.ServiceSequenece = 1
          AND t1.ReceivedMsgDirection = 'Request'
      )
      SELECT
        filteredSecurity.MarketID AS marketId,
        T.b2bClOrdId,
        T.mktClOrdId,
        T.orderId,
        T.msgType,
        T.hubServiceCode,
        M.marketServiceCode,
        T.timestampUtc,
        T.totalRoundTrip,
        M.marketRoundTrip,
        T.totalRoundTrip - M.marketRoundTrip AS systemRoundTrip
      INTO #PerformanceFacts
      FROM FullData_Total T
      INNER JOIN FullData_Market M
        ON T.businessDate = M.businessDate
        AND T.b2bClOrdId = M.b2bClOrdId
      INNER JOIN ${ordersDb}.DMA.Orders filteredOrder ON filteredOrder.OrderID = T.orderId
      INNER JOIN ${liveReferenceDb}.DMA.Securities filteredSecurity
        ON filteredSecurity.SecurityID = filteredOrder.SecurityID
      INNER JOIN ${liveReferenceDb}.DMA.Markets enabledMarket
        ON enabledMarket.MarketID = filteredSecurity.MarketID AND enabledMarket.IsDMAEnabled = 1
      WHERE T.rn = 1 AND M.rn = 1
      OPTION (RECOMPILE);

      SELECT TOP (@FactLimit)
        marketId, b2bClOrdId, mktClOrdId, orderId, msgType, hubServiceCode,
        marketServiceCode, timestampUtc, totalRoundTrip, marketRoundTrip, systemRoundTrip
      FROM #PerformanceFacts
      ORDER BY timestampUtc DESC;

      DROP TABLE #PerformanceFacts;
    `);

  const truncated = result.recordset.length > factLimit;
  const rows = truncated ? result.recordset.slice(0, factLimit) : result.recordset;
  return {
    truncated,
    facts: rows.map((row) => {
      const databaseOrderId = numberValue(row.orderId);
      return {
        marketId: numberValue(row.marketId),
        marketRoundTripValid: row.marketRoundTrip!==null && row.marketRoundTrip!==undefined && Number.isFinite(Number(row.marketRoundTrip)) && Number(row.marketRoundTrip)>=0,
        b2bClOrdId: textValue(row.b2bClOrdId, '—'),
        mktClOrdId: textValue(row.mktClOrdId, '—'),
        orderId: databaseOrderId,
        msgType: textValue(row.msgType, '—'),
        hubServiceCode: textValue(row.hubServiceCode, 'Unknown hub'),
        marketServiceCode: textValue(row.marketServiceCode, 'Unknown market'),
        timestampUtc: isoValue(row.timestampUtc),
        totalRoundTrip: numberValue(row.totalRoundTrip),
        marketRoundTrip: numberValue(row.marketRoundTrip),
        systemRoundTrip: numberValue(row.systemRoundTrip)
      };
    })
  };
}

const performanceReadsInFlight = new Map<string, Promise<PerformanceSqlResult>>();

/** Coalesces identical first-load requests. The dashboard and its reference
 * endpoint start together, so this prevents the same expensive paired-leg
 * query from running twice against the read-only production database. */
export function findPerformanceFacts(
  source: PerformanceSqlSource,
  fromUtc: Date,
  toUtc: Date,
  factLimit = 250_000
): Promise<PerformanceSqlResult> {
  const key = `${source}:${fromUtc.toISOString()}:${toUtc.toISOString()}:${factLimit}`;
  const current = performanceReadsInFlight.get(key);
  if (current) return current;
  const request = queryPerformanceFacts(source, fromUtc, toUtc, factLimit);
  performanceReadsInFlight.set(key, request);
  void request.finally(() => performanceReadsInFlight.delete(key)).catch(() => undefined);
  return request;
}

async function findLatestHistoricalDates(): Promise<string[]> {
  const pool = await getSqlPool(streamAnalysisDatabase('historical'));
  const result = await archiveRequest(pool.request(),'historical').query<UnknownRow>(`
    SELECT TOP (1) CONVERT(varchar(10), [Timestamp], 23) AS businessDate
    FROM DMAStream.DMAServicesMessages
    ORDER BY [Timestamp] DESC;
  `);
  const latest = textValue(result.recordset[0]?.businessDate);
  if (!latest) return [];
  const latestDate = new Date(`${latest}T00:00:00.000Z`);
  return Array.from({ length: 31 }, (_, index) => {
    const date = new Date(latestDate);
    date.setUTCDate(date.getUTCDate() - (30 - index));
    return date.toISOString().slice(0, 10);
  });
}

export async function loadPerformanceSqlReference(): Promise<PerformanceSqlReference> {
  const historicalBusinessDates = await findLatestHistoricalDates();
  const todayText = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const rangeFor = (dateText: string): { from: Date; to: Date } => {
    const from = new Date(`${dateText}T00:00:00.000Z`);
    return { from, to: new Date(from.getTime() + 24 * 60 * 60 * 1000) };
  };
  const todayRange = rangeFor(todayText);
  const latestHistorical = historicalBusinessDates.at(-1);
  const historicalRange = latestHistorical ? rangeFor(latestHistorical) : undefined;
  const [todayFacts, historicalFacts] = await Promise.all([
    findPerformanceFacts('today', todayRange.from, todayRange.to),
    historicalRange
      ? findPerformanceFacts('historical', historicalRange.from, historicalRange.to)
      : Promise.resolve({ facts: [], truncated: false })
  ]);
  const facts = [...todayFacts.facts, ...historicalFacts.facts];

  const hubServiceCodes = new Set<string>();
  const marketServiceCodes = new Set<string>();
  const msgTypes = new Set<string>();
  for (const row of facts) {
    const hub = textValue(row.hubServiceCode);
    if (hub) hubServiceCodes.add(hub);
    const market = textValue(row.marketServiceCode);
    if (market) marketServiceCodes.add(market);
    const msgType = textValue(row.msgType);
    if (msgType) msgTypes.add(msgType);
  }

  return {
    hubServiceCodes: [...hubServiceCodes].sort(),
    marketServiceCodes: [...marketServiceCodes].sort(),
    msgTypes: [...msgTypes].sort(),
    historicalBusinessDates
  };
}

export function asPerformanceDatabaseError(error: unknown): AppError {
  logOperationalError('DMA Performance SQL Server query failed:', error);
  return analysisQueryError(error,'DMA Performance');
}
