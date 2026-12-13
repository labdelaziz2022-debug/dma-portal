import type { ApiRejection } from '../api/screens/portalApis';
import { cairoReportingDayRange } from './brokerAnalysisPeriod';

export const rejectionMuteFields = {
  b2BBrokerCode: 'B2B broker',
  marketId: 'Market ID',
  rejectionReason: 'Rejection reason',
  bloombergCode: 'Bloomberg',
  accountCode: 'Account code',
} as const;

type MuteField = keyof typeof rejectionMuteFields;
export type RejectionMuteDuration = 'hour' | 'today' | 'indefinite';
export interface ApiRejectionMute {
  id: string;
  fields: Partial<Record<MuteField, string>>;
  expiresAt: number | null;
}
export function rejectionMuteExpiry(duration: RejectionMuteDuration, now: number): number | null {
  if (duration === 'hour') return now + 3_600_000;
  if (duration === 'indefinite') return null;
  return Date.parse(cairoReportingDayRange(new Date(now)).toUtc);
}
export function isApiRejectionMuted(row: ApiRejection, rules: ApiRejectionMute[], now: number): boolean {
  return rules.some(rule => {
    const fields = Object.entries(rule.fields) as [MuteField, string][];
    return (rule.expiresAt === null || rule.expiresAt > now) &&
      fields.length > 0 && fields.every(([field, value]) => String(row[field] ?? '') === value);
  });
}
