import { ordersUseSqlServer, tradeAnalysisUseSqlServer } from '../db/sqlServer';
import { loadAtdlReferences } from '../db/atdlReferenceRepository';
import { AtdlReferenceCache, atdlReferenceCacheFile } from './atdlReferenceCache';

let cache: AtdlReferenceCache | null = null;
let timer: NodeJS.Timeout | null = null;
let pending: Promise<void> | null = null;
export function getAtdlReferenceCache(): AtdlReferenceCache {
  cache ??= new AtdlReferenceCache(atdlReferenceCacheFile(), loadAtdlReferences);
  return cache;
}
export function startAtdlReferenceScheduler(): void {
  const configured = process.env.ATDL_REFERENCE_CACHE_ENABLED?.trim().toLowerCase();
  const enabled = configured === undefined ? ordersUseSqlServer() || tradeAnalysisUseSqlServer() : configured === 'true';
  if (!enabled || timer) return;
  const tick = () => {
    if (pending) return;
    try {
      pending = getAtdlReferenceCache().refreshIfDue()
        .catch(() => console.warn('ATDL reference refresh failed; cached references may be stale.'))
        .finally(() => { pending = null; });
    } catch { console.warn('ATDL reference cache configuration is invalid.'); }
  };
  tick();
  timer = setInterval(tick, 60_000);
  timer.unref();
}
export async function stopAtdlReferenceScheduler(): Promise<void> {
  if (timer) clearInterval(timer);
  timer = null;
  await pending;
  await cache?.stop();
}
