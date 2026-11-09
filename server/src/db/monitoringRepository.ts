import sql from 'mssql';
import { AppError } from '../lib/errors';
import { assertReadOnlyMonitoringQuery } from '../lib/readOnlySql';
export { assertReadOnlyMonitoringQuery } from '../lib/readOnlySql';
import { getSqlPool, ordersDatabase,reportingViewsEnabled } from './sqlServer';
import { filterRowsToEnabledDmaMarkets, getEnabledDmaMarkets } from './enabledMarketsRepository';

export interface MonitoringCardDefinition {
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  isFrequentlyScheduled: boolean;
  scheduleFrequencySeconds: number | null;
  frequentFromUtc: string | null;
  frequentToUtc: string | null;
  scheduleDateTimeUtc: string | null;
  scheduleQuery: string;
  detailedQuery: string;
}

export interface DynamicQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
}

interface MonitoringCardRow {
  Id: string | number;
  CardTitle: string;
  Threshold: number;
  StatusId: number;
  IsFrequentlySchedule: boolean;
  ScheduleFrequency: number | null;
  FrequantlyFromDateTime: Date | null;
  FrequantlyToDateTime: Date | null;
  ScheduleDateTime: Date | null;
  ScheduleQuery: string;
  DetailedQuery: string;
}

function toIso(value: Date | null): string | null {
  return value instanceof Date ? value.toISOString() : null;
}

function mapDefinition(row: MonitoringCardRow): MonitoringCardDefinition {
  return {
    id: String(row.Id),
    title: row.CardTitle,
    threshold: row.Threshold,
    statusId: row.StatusId,
    isFrequentlyScheduled: Boolean(row.IsFrequentlySchedule),
    scheduleFrequencySeconds: row.ScheduleFrequency,
    frequentFromUtc: toIso(row.FrequantlyFromDateTime),
    frequentToUtc: toIso(row.FrequantlyToDateTime),
    scheduleDateTimeUtc: toIso(row.ScheduleDateTime),
    scheduleQuery: row.ScheduleQuery,
    detailedQuery: row.DetailedQuery
  };
}

export async function listMonitoringCardDefinitions(): Promise<MonitoringCardDefinition[]> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<MonitoringCardRow>(`
    SELECT
      Id,
      CardTitle,
      Threshold,
      StatusId,
      IsFrequentlySchedule,
      ScheduleFrequency,
      FrequantlyFromDateTime,
      FrequantlyToDateTime,
      ScheduleDateTime,
      ScheduleQuery,
      DetailedQuery
    FROM ${reportingViewsEnabled?.()?'reporting.vw_MonitoringCardDefinition':'Monitoring.Cards'}
    ORDER BY CardTitle, Id
  `);
  return result.recordset.map(mapDefinition);
}

export async function findMonitoringCardDefinitions(ids: readonly string[]): Promise<MonitoringCardDefinition[]> {
  if (ids.length === 0) return [];
  const requested = new Set(ids);
  const definitions = await listMonitoringCardDefinitions();
  return definitions.filter((definition) => requested.has(definition.id));
}

function jsonSafeValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function jsonSafeRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, jsonSafeValue(value)]));
}

/** Some legacy Monitoring.Cards queries select Bloomberg.Value but omitted the
 * SecurityCodes join that supplied the Bloomberg alias in the desktop monitor.
 * Keep the database table read-only and restore that legacy join at execution. */
function applyLegacyCardCompatibility(query: string): string {
  let executableQuery = query;
  if (/\bBloomberg\s*\.\s*Value\b/i.test(executableQuery)
    && !/\bSecurityCodes\b[^\r\n]*\b(?:AS\s+)?Bloomberg\b/i.test(executableQuery)) {
    const securitiesJoin = /(\b(?:INNER|LEFT)\s+JOIN\s+(?:\[?DMA\]?\.)?\[?Securities\]?\s+(?:AS\s+)?\[?s\]?\s+ON[^\r\n]*)/i;
    executableQuery = executableQuery.replace(
      securitiesJoin,
      `$1\n    LEFT JOIN DMA.SecurityCodes AS Bloomberg\n        ON Bloomberg.SecurityID = o.SecurityID\n        AND Bloomberg.SecurityCodeTypeID = 1`
    );
  }

  const tag109Expression = 'dbo.ExtractFIXProtocolTag(o.NewOrderFIXMessage, 109)';
  const tag109Pattern = /dbo\s*\.\s*ExtractFIXProtocolTag\s*\(\s*o\s*\.\s*NewOrderFIXMessage\s*,\s*109\s*\)/i;
  const groupByMatch = /\bGROUP\s+BY\b/i.exec(executableQuery);
  if (tag109Pattern.test(executableQuery) && groupByMatch) {
    const groupStart = groupByMatch.index + groupByMatch[0].length;
    const groupedColumns = executableQuery.slice(groupStart);
    if (!tag109Pattern.test(groupedColumns)) {
      const nextClause = /\b(?:HAVING|ORDER\s+BY|OPTION)\b/i.exec(groupedColumns);
      const insertAt = nextClause ? groupStart + nextClause.index : executableQuery.search(/\s*;?\s*$/);
      executableQuery = `${executableQuery.slice(0, insertAt).trimEnd()},\n        ${tag109Expression}\n    ${executableQuery.slice(insertAt).trimStart()}`;
    }
  }

  return executableQuery;
}

/** Absolute ceiling on rows a single monitoring query can return, regardless of what a card
 * requests. This exists only to keep one runaway query from exhausting server memory / the
 * response payload — it is not meant to be a day-to-day limit. Cards that need "no limit" should
 * set maxRows at or above this value (see ImportedMonitoringCard.maxRows). */
export const MONITORING_ROW_CEILING = 50_000;

export async function executeMonitoringQuery(query: string, maxRows = MONITORING_ROW_CEILING): Promise<DynamicQueryResult> {
  const executableQuery = applyLegacyCardCompatibility(query);
  assertReadOnlyMonitoringQuery(executableQuery);
  const boundedRows = Math.min(Math.max(Math.trunc(maxRows), 1), MONITORING_ROW_CEILING);
  const pool = await getSqlPool(ordersDatabase());
  const request = pool.request();
  request.input('MonitoringMaxRows', sql.Int, boundedRows + 1);

  const result = await request.query<Record<string, unknown>>(`
    SET NOCOUNT ON;
    BEGIN TRY
      SET ROWCOUNT @MonitoringMaxRows;
      ${executableQuery.replace(/;\s*$/, '')};
      SET ROWCOUNT 0;
    END TRY
    BEGIN CATCH
      SET ROWCOUNT 0;
      THROW;
    END CATCH
  `);

  const enabledMarkets = await getEnabledDmaMarkets();
  const rawRows = filterRowsToEnabledDmaMarkets(result.recordset ?? [], enabledMarkets);
  const rows = rawRows.slice(0, boundedRows).map(jsonSafeRow);
  const columns = result.recordset?.columns
    ? Object.keys(result.recordset.columns)
    : Object.keys(rows[0] ?? {});
  // Resolve internal Security IDs using the same Bloomberg mapping as Orders.
  const securityIdOf = (row: Record<string, unknown>) => {
    const entry = Object.entries(row).find(([key]) => key.replace(/[^a-z0-9]/gi, '').toLowerCase() === 'securityid');
    const id = Number(entry?.[1]);
    return Number.isSafeInteger(id) && id > 0 && id <= 2147483647 ? id : null;
  };
  const ids = [...new Set(rows.map(securityIdOf).filter((id): id is number => id !== null))];
  const hasBloombergColumn = columns.some(key => /^bloomberg(code)?$/i.test(key.replace(/[^a-z0-9]/gi, '')));
  if (ids.length && !hasBloombergColumn) {
    const codes = new Map<number, string>();
    for (let offset = 0; offset < ids.length; offset += 1000) {
      const lookup = pool.request();
      const parameters = ids.slice(offset, offset + 1000).map((id, index) => {
        lookup.input(`Security${index}`, sql.Int, id);
        return `@Security${index}`;
      });
      const matched = await lookup.query<{ SecurityID: number; BloombergCode: string }>(`
        SELECT SecurityID, MAX(Value) AS BloombergCode FROM dma.SecurityCodes
        WHERE SecurityCodeTypeID = 10 AND SecurityID IN (${parameters.join(',')})
        GROUP BY SecurityID
      `);
      for (const code of matched.recordset ?? []) codes.set(code.SecurityID, code.BloombergCode);
    }
    for (const row of rows) row.BloombergCode = codes.get(securityIdOf(row) ?? -1) ?? null;
    columns.push('BloombergCode');
  }
  return { columns, rows, truncated: rawRows.length > boundedRows };
}

export function asMonitoringDatabaseError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  console.warn('DMA monitoring query failed. Check SQL availability and card configuration.');
  return new AppError(503, 'The DMA monitoring query is temporarily unavailable.');
}
