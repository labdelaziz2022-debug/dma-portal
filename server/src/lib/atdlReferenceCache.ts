import { promises as fs } from 'fs';
import path from 'path';
import { writeJsonFile } from './jsonFile';

export const ATDL_REFERENCE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export interface AtdlReferences {
  rates: { currency: string; dollarRate: number }[];
  securities: { securityId: string; marketId: string; isin: string; bloomberg: string }[];
}
export interface AtdlReferenceSnapshot extends AtdlReferences {
  version: 1;
  fetchedAtUtc: string;
  rateBasis: 'latest';
}

/** Validate disk and SQL data alike; never replace good references with a partial refresh. */
export function validateAtdlReferences(raw: unknown): AtdlReferenceSnapshot {
  const value = raw as AtdlReferenceSnapshot;
  if (!value || value.version !== 1 || value.rateBasis !== 'latest' ||
      typeof value.fetchedAtUtc !== 'string' || !Number.isFinite(Date.parse(value.fetchedAtUtc)) ||
      !Array.isArray(value.rates) || !value.rates.length || !Array.isArray(value.securities) || !value.securities.length) {
    throw new Error('Invalid ATDL reference snapshot.');
  }
  const currencies = new Set<string>();
  const rates = value.rates.map(row => {
    if (!row || typeof row.currency !== 'string' || !/^[A-Z]{3}$/.test(row.currency) ||
        typeof row.dollarRate !== 'number' || !Number.isFinite(row.dollarRate) || row.dollarRate <= 0 || currencies.has(row.currency)) {
      throw new Error('Invalid or ambiguous ATDL currency rate.');
    }
    currencies.add(row.currency);
    return { currency: row.currency, dollarRate: row.dollarRate };
  });
  const securities = value.securities.map(row => {
    if (!row || !['securityId', 'marketId', 'isin', 'bloomberg'].every(key =>
      typeof row[key as keyof typeof row] === 'string' && row[key as keyof typeof row].trim().length > 0 && row[key as keyof typeof row].length <= 200) ||
      !/^\d+$/.test(row.securityId) || !/^\d+$/.test(row.marketId)) {
      throw new Error('Invalid ATDL security reference.');
    }
    return { securityId: row.securityId, marketId: row.marketId, isin: row.isin, bloomberg: row.bloomberg };
  });
  return { version: 1, rateBasis: 'latest', fetchedAtUtc: value.fetchedAtUtc, rates, securities };
}

/** One process owns the private file. A failed refresh leaves disk and memory unchanged. */
export class AtdlReferenceCache {
  private snapshot: AtdlReferenceSnapshot | null = null;
  private initialized: Promise<void> | null = null;
  private refreshing: Promise<void> | null = null;
  private lastAttempt = Number.NEGATIVE_INFINITY;
  private error: 'CACHE_READ_FAILED' | 'REFRESH_FAILED' | null = null;
  constructor(private readonly file: string, private readonly load: () => Promise<AtdlReferences>,
    private readonly now = Date.now, private readonly write = writeJsonFile) {}

  private initialize(): Promise<void> {
    this.initialized ??= (async () => {
      try {
        const stat = await fs.stat(this.file);
        if (stat.size > 64 * 1024 * 1024) throw new Error('Reference cache is too large.');
        const snapshot = validateAtdlReferences(JSON.parse((await fs.readFile(this.file, 'utf8')).replace(/^\uFEFF/, '')));
        if (Date.parse(snapshot.fetchedAtUtc) > this.now() + 60_000) throw new Error('Reference timestamp is in the future.');
        this.snapshot = snapshot;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.error = 'CACHE_READ_FAILED';
      }
    })();
    return this.initialized;
  }
  async read(): Promise<{ snapshot: AtdlReferenceSnapshot | null; stale: boolean; error: string | null }> {
    await this.initialize();
    return {
      snapshot: this.snapshot ? structuredClone(this.snapshot) : null,
      stale: !this.snapshot || this.now() - Date.parse(this.snapshot.fetchedAtUtc) >= ATDL_REFERENCE_MAX_AGE_MS,
      error: this.error
    };
  }
  async refreshIfDue(): Promise<void> {
    await this.initialize();
    if (this.refreshing) return this.refreshing;
    // Do not clone the full security catalogue on each scheduler tick.
    const stale = !this.snapshot || this.now() - Date.parse(this.snapshot.fetchedAtUtc) >= ATDL_REFERENCE_MAX_AGE_MS;
    if (!stale || this.now() - this.lastAttempt < 60 * 60 * 1000) return;
    this.lastAttempt = this.now();
    this.refreshing = (async () => {
      try {
        const references = await this.load();
        const next = validateAtdlReferences({ ...references, version: 1, fetchedAtUtc: new Date(this.now()).toISOString(), rateBasis: 'latest' });
        const serialized = JSON.stringify(next, null, 2);
        if (Buffer.byteLength(serialized, 'utf8') > 64 * 1024 * 1024) throw new Error('Reference cache is too large.');
        await this.write(this.file, serialized);
        this.snapshot = next;
        this.error = null;
      } catch {
        this.error = 'REFRESH_FAILED';
        throw new Error('ATDL reference refresh failed; the last successful snapshot was retained.');
      }
    })();
    try { await this.refreshing; }
    finally { this.refreshing = null; }
  }
  async stop(): Promise<void> { await this.refreshing?.catch(() => undefined); }
}

export function atdlReferenceCacheFile(): string {
  const file = path.resolve(process.env.ATDL_REFERENCE_CACHE_FILE?.trim() || path.join(process.cwd(), 'data', 'atdl-reference-cache.json'));
  if (/(?:^|\/)(?:wwwroot|public|dist)(?:\/|$)/i.test(file.replace(/\\/g, '/'))) {
    throw new Error('ATDL_REFERENCE_CACHE_FILE must be outside publicly served directories.');
  }
  return file;
}
