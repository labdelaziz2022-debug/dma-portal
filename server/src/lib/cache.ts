import {JsonCache} from './jsonCache';
import {privateDataFile} from './jsonBackup';
/** Process-local, bounded TTL cache. Concurrent misses for the same key share
 * one computation; invalidation prevents older work from repopulating a key. */
interface CacheEntry<T> { value: T; expiresAt: number; bytes: number }
export const REFERENCE_TTL_MS = 5 * 60 * 1000;
export const REPORTING_TTL_MS_MIN = 15 * 1000;
export const REPORTING_TTL_MS_MAX = 30 * 1000;
export const REPORTING_TTL_MS = 20 * 1000;

export class TtlCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private inFlight = new Map<string, Promise<unknown>>();
  private bytes = 0;
  constructor(private readonly maxEntries = 128, private readonly maxBytes = 32 * 1024 * 1024, private readonly now = Date.now,private readonly disk?:JsonCache) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1 || maxBytes < 1) throw new Error('Cache limits must be positive.');
  }
  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry){const saved=this.disk?.get<T>(key);if(saved){this.set(key,saved.value,saved.expiresAt-this.now(),false);return saved.value;}return undefined;}
    if (this.now() >= entry.expiresAt) { this.removeValue(key); return undefined; }
    // Touch the entry so capacity eviction removes the least recently read value.
    this.store.delete(key); this.store.set(key, entry);
    return entry.value as T;
  }
  private removeValue(key: string): void {
    const existing = this.store.get(key);
    if (existing) this.bytes -= existing.bytes;
    this.store.delete(key);
  }
  set<T>(key: string, value: T, ttlMs: number,persist=true): void {
    if(persist)this.disk?.delete(key);
    // Explicit refresh supersedes any older cache-miss computation.
    this.inFlight.delete(key);
    this.removeValue(key);
    const now = this.now();
    for (const [expiredKey, entry] of this.store) if (entry.expiresAt <= now) this.removeValue(expiredKey);
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;
    let bytes: number;
    try { bytes = Buffer.byteLength(key) + Buffer.byteLength(JSON.stringify(value) ?? ''); } catch { return; }
    // Oversized responses are still returned to callers, but not retained.
    if (bytes > this.maxBytes) return;
    while (this.store.size >= this.maxEntries || this.bytes + bytes > this.maxBytes) this.removeValue(this.store.keys().next().value!);
    this.store.set(key, { value, expiresAt: now + ttlMs, bytes }); this.bytes += bytes;
    if(persist)this.disk?.set(key,value,now+ttlMs);
  }
  async getOrSet<T>(key: string, ttlMs: number, compute: () => T | Promise<T>): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;
    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const work = Promise.resolve().then(compute);
    this.inFlight.set(key, work);
    try {
      const value = await work;
      if (this.inFlight.get(key) === work) this.set(key, value, ttlMs);
      return value;
    } finally { if (this.inFlight.get(key) === work) this.inFlight.delete(key); }
  }
  async flush():Promise<void>{await this.disk?.flush();}
  delete(key: string): void { this.disk?.delete(key); this.removeValue(key); this.inFlight.delete(key); }
  clear(): void { this.disk?.clear();this.store.clear(); this.inFlight.clear(); this.bytes = 0; }
  get stats(): { entries: number; estimatedBytes: number; inFlight: number } {
    return { entries: this.store.size, estimatedBytes: this.bytes, inFlight: this.inFlight.size };
  }
  static hashFilters(filters: Record<string, unknown>): string {
    return Object.keys(filters).sort().map(key => `${key}=${JSON.stringify(filters[key])}`).join('&');
  }
}
const persisted=process.env.PORTAL_DATA_DIR&&(process.env.SESSION_SIGNING_SECRET?.length??0)>=32?new JsonCache(privateDataFile(process.env.PORTAL_CACHE_FILE,'report-cache.json'),process.env.SESSION_SIGNING_SECRET!):undefined;
export const cache = new TtlCache(128,32*1024*1024,Date.now,persisted);
