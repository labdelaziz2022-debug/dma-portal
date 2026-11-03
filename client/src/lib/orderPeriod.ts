/** Reporting API periods use inclusive start and exclusive end, both UTC. */
export function exactOrderDay(date: string): { fromUtc: string; toUtc: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Choose a valid archive date.');
  const start = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) throw Error('Choose a valid archive date.');
  return { fromUtc: start.toISOString(), toUtc: new Date(start.getTime() + 86400000).toISOString() };
}
export function validOrderPeriod(fromUtc: string, toUtc: string, source: 'today' | 'historical'): boolean {
  const duration = Date.parse(toUtc) - Date.parse(fromUtc);
  return Number.isFinite(duration) && duration > 0 && duration <= (source === 'historical' ? 31 : 7) * 86400000;
}
