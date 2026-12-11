// Timestamps follow the viewer's OS/browser timezone. Reporting-day boundaries
// remain explicitly Africa/Cairo in the reporting/date-filter modules.
const DISPLAY_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
export function timestampMilliseconds(value:string):number {
 const raw=value.trim();return Date.parse(/^\d{4}-\d{2}-\d{2}T/.test(raw)&&!/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw+'Z':raw);
}
const localDateTimeFormatter=new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZoneName:'shortOffset'});
export function formatLocalDateTime(value:string|null|undefined):string {
 if(!value)return '—';const time=timestampMilliseconds(value);if(!Number.isFinite(time))return '—';
 return localDateTimeFormatter.format(new Date(time));
}

const lastUpdatedFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TZ,
  year: "numeric",
  month: "short",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const timeOnlyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/** Formats an ISO UTC timestamp as "last updated" text in the viewer’s local time. */
export function formatLastUpdated(isoUtc: string | null | undefined): string {
  if (!isoUtc) return "—";
  const date = new Date(timestampMilliseconds(isoUtc));
  if (Number.isNaN(date.getTime())) return "—";
  return formatLocalDateTime(isoUtc);
}

/** Formats an ISO UTC timestamp as a time-of-day string in the viewer’s local time. */
export function formatCairoTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return "—";
  const date = new Date(timestampMilliseconds(isoUtc));
  if (Number.isNaN(date.getTime())) return "—";
  return timeOnlyFormatter.format(date);
}

const dateOnlyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DISPLAY_TZ,
  year: "numeric",
  month: "short",
  day: "2-digit",
});

export function formatCairoDate(isoUtc: string | null | undefined): string {
  if (!isoUtc) return "—";
  const date = new Date(timestampMilliseconds(isoUtc));
  if (Number.isNaN(date.getTime())) return "—";
  return dateOnlyFormatter.format(date);
}

export function formatCairoDateTime(isoUtc: string | null | undefined): string {
  if (!isoUtc) return "—";
  const date = new Date(timestampMilliseconds(isoUtc));
  if (Number.isNaN(date.getTime())) return "—";
  return lastUpdatedFormatter.format(date);
}

/** Today's date bounds in UTC as an ISO half-open [start, end) range, for
 * default order-screen filters. */
export function todayUtcRange(): { fromUtc: string; toUtc: string } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { fromUtc: start.toISOString(), toUtc: end.toISOString() };
}

/** Elapsed time in the table, using the same timestamp interpretation as its clock. */
export function formatElapsedTime(timestamp: string, now: number): string {
  const seconds = Math.floor((now - timestampMilliseconds(timestamp)) / 1000);
  if (!Number.isFinite(seconds)) return '';
  if (seconds < -5) return 'Upcoming';
  if (seconds < 5) return 'Just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
