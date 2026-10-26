/** Native host notifications need an explicit browser-reachable portal address. */
export function monitoringNotificationUrl(cardId: string, eventId: string, origin: string | undefined): string | null {
  if (!origin?.trim()) return null;
  try {
    const base = new URL(origin.trim());
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return null;
    const url = new URL(`${base.pathname.replace(/\/$/, '')}/monitoring/${encodeURIComponent(cardId)}`, base.origin);
    url.searchParams.set('event', eventId);
    return url.href;
  } catch { return null; }
}
