import { rejectionBroker, rejectionSecurity, rejectionSide, rejectionValue } from './rejectionOrders';
export const rejectionMarket = (row: Record<string, unknown>) => rejectionValue(row, ['marketname', 'market', 'exchange', 'venue', 'marketid']);
export const rejectionReason = (row: Record<string, unknown>) => rejectionValue(row, ['rejectreason', 'rejectionreason', 'rejecttext', 'rejection', 'reason', 'tag58', 'text']);
export const rejectionDimensions = { broker: rejectionBroker, market: rejectionMarket, security: rejectionSecurity, side: rejectionSide, reason: rejectionReason };
export type RejectionFilters = Record<keyof typeof rejectionDimensions, string> & { search: string };
export const emptyRejectionFilters: RejectionFilters = { broker: '', market: '', security: '', side: '', reason: '', search: '' };
export function matchesRejection(row: Record<string, unknown>, filters: RejectionFilters,brokerMatches?:(code:string,term:string)=>boolean): boolean {
  return Object.entries(rejectionDimensions).every(([key, get]) => !filters[key as keyof typeof rejectionDimensions] || get(row) === filters[key as keyof typeof rejectionDimensions])
    && (!filters.search.trim() || filters.search.trim().toLowerCase().split(/\s+/).every(term => Object.values(row).some(value => String(typeof value === 'object' ? JSON.stringify(value) : value ?? '').toLowerCase().includes(term))||brokerMatches?.(rejectionBroker(row),term)));
}
export function rowTime(row: Record<string, unknown>): number | null {
  const entries = Object.entries(row).filter(([key]) => /^(datetime|timestamp|operationdate|operationtime|sendingtime|receivedtime|createdat(?:utc)?|updatedat(?:utc)?|alerttime|rejecttime|date|time|transacttime)$/i.test(key.replace(/[^a-z0-9]/gi, '')));
  for (const [, value] of entries) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'string') continue;
    const fix = /^(\d{4})(\d{2})(\d{2})-(\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(value);
    const text = value.trim();
    const naive = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(text);
    const parsed = Date.parse(fix ? `${fix[1]}-${fix[2]}-${fix[3]}T${fix[4]}Z` : naive ? `${naive[1]}T${naive[2]}Z` : /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00Z` : text);
    if (Number.isFinite(parsed)) return parsed;
    const clock = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value.trim());
    if (clock) return Number(clock[1]) * 3600000 + Number(clock[2]) * 60000 + Number(clock[3] ?? 0) * 1000 + Number((clock[4] ?? '0').padEnd(3, '0'));
  }
  return null;
}
export function newestRows(rows: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((row, index) => ({ row, index, time: rowTime(row) })).sort((a, b) => (b.time ?? -Infinity) - (a.time ?? -Infinity) || a.index - b.index).map(item => item.row);
}
export function defaultCardColumns(columns: readonly string[]): string[] {
  const priority = (key: string) => {
    const k = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (/broker|clientcode/.test(k)) return 0;
    if (/reject|reason|tag58/.test(k)) return 1;
    if (/market|exchange|venue/.test(k)) return 2;
    if (/security|bloomberg|symbol/.test(k)) return 3;
    if (/side|buysell/.test(k)) return 4;
    return 5;
  };
  return columns.map((key, index) => ({ key, index })).sort((a, b) => priority(a.key) - priority(b.key) || a.index - b.index).map(item => item.key);
}
