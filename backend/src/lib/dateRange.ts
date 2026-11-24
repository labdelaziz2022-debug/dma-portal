/**
 * Bounded half-open UTC range parsing/validation, shared by every screen
 * that takes fromUtc/toUtc. Mirrors the `THROW` guard blocks repeated
 * across the attached SQL files, e.g.:
 *   IF @ToUtc <= @FromUtc THROW 50032, 'ToUtc must be greater than FromUtc.', 1;
 *   IF DATEDIFF(day, @FromUtc, @ToUtc) > 7 THROW 50032, '...', 1;
 */
import { badRequest } from './errors';

export interface ResolvedRange {
  fromUtc: Date;
  toUtc: Date;
}

/** "Now" used to compute the default today-window. Mock-fixed so demo data (seeded around 2026-09-02) lines up. */
export function mockNow(): Date {
  return new Date('2026-09-02T14:00:00.000Z');
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function resolveDateRange(
  fromRaw: unknown,
  toRaw: unknown,
  maxDays: number,
  rangeExceededMessage: string
): ResolvedRange {
  const now = mockNow();
  let fromUtc: Date;
  let toUtc: Date;

  if (fromRaw === undefined || fromRaw === null || fromRaw === '') {
    fromUtc = startOfUtcDay(now);
  } else {
    const parsed = new Date(String(fromRaw));
    if (Number.isNaN(parsed.getTime())) throw badRequest('fromUtc is not a valid ISO date-time.');
    fromUtc = parsed;
  }

  if (toRaw === undefined || toRaw === null || toRaw === '') {
    toUtc = new Date(fromUtc.getTime());
    toUtc.setUTCDate(toUtc.getUTCDate() + 1);
  } else {
    const parsed = new Date(String(toRaw));
    if (Number.isNaN(parsed.getTime())) throw badRequest('toUtc is not a valid ISO date-time.');
    toUtc = parsed;
  }

  if (toUtc.getTime() <= fromUtc.getTime()) {
    throw badRequest('ToUtc must be greater than FromUtc.');
  }
  const days = (toUtc.getTime() - fromUtc.getTime()) / (24 * 60 * 60 * 1000);
  if (days > maxDays) {
    throw badRequest(rangeExceededMessage);
  }

  return { fromUtc, toUtc };
}

export function inRange(iso: string, range: ResolvedRange): boolean {
  const t = new Date(iso).getTime();
  return t >= range.fromUtc.getTime() && t < range.toUtc.getTime();
}
