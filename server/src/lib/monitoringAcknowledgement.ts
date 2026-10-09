export interface Acknowledgement {
  userId: string;
  displayName: string;
  atUtc: string;
}
export interface AcknowledgableEvent {
  acknowledgementMode?: 'shared' | 'individual';
  acknowledgements?: Acknowledgement[];
  acknowledgedAtUtc: string | null;
  muted: boolean;
}
export function acknowledgedFor(event: AcknowledgableEvent, userId: string): string | null {
  if (event.acknowledgementMode !== 'individual') return event.acknowledgedAtUtc;
  return event.acknowledgements?.find((item) => item.userId === userId)?.atUtc ?? null;
}
export function recordAcknowledgement(event: AcknowledgableEvent, user: { userId: string; displayName: string }, now: string): void {
  if (acknowledgedFor(event, user.userId)) return;
  event.acknowledgements ??= [];
  event.acknowledgements.push({ ...user, atUtc: now });
  if (event.acknowledgementMode !== 'individual') event.acknowledgedAtUtc = now;
}
