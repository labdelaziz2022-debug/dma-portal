import { randomUUID } from 'crypto';
import { promises as fs, readFileSync, copyFileSync, constants, openSync, writeFileSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'fs';
import path from 'path';

/** Windows tools may save JSON with a BOM or in UTF-16. Decode the encoding
 * without stripping content from malformed or partially corrupted documents. */
function decodeJson(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    if ((bytes.length - 2) % 2) throw new Error('Invalid UTF-16 state file.');
    return bytes.subarray(2).toString('utf16le');
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const body = Buffer.from(bytes.subarray(2));
    if (body.length % 2) throw new Error('Invalid UTF-16 state file.');
    return body.swap16().toString('utf16le');
  }
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

/** Empty/null-filled files contain no recoverable JSON. Keep their exact bytes
 * in a unique backup before replacing them atomically with the default state.
 * Other malformed files still fail closed for manual repair. */
function recoverEmptyFile<T>(file: string, defaults: () => T): T {
  const state = defaults();
  const snapshot = JSON.stringify(state, null, 2);
  const suffix = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
  const backup = `${file}.corrupt-${suffix}.bak`;
  const temporary = `${file}.${randomUUID()}.tmp`;
  copyFileSync(file, backup, constants.COPYFILE_EXCL);
  try {
    const handle = openSync(temporary, 'wx');
    try { writeFileSync(handle, snapshot, 'utf8'); fsyncSync(handle); }
    finally { closeSync(handle); }
    renameSync(temporary, file);
  } finally { try { unlinkSync(temporary); } catch { /* Already renamed or not created. */ } }
  console.warn(`Recovered empty/null-filled ${path.basename(file)} with default state. Original bytes saved as ${path.basename(backup)}. Restore configuration from a valid backup if available.`);
  return state;
}

export function readJsonFile<T>(file: string, defaults: () => T, parse: (raw: unknown) => T): T {
  let bytes: Buffer;
  try { bytes = readFileSync(file); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaults();
    throw new Error(`Cannot read ${path.basename(file)}. Check file access before restarting.`, { cause: error });
  }
  try {
    const text = decodeJson(bytes);
    if (/^[\u0000\s]*$/.test(text)) return recoverEmptyFile(file, defaults);
    return parse(JSON.parse(text));
  } catch (error) {
    throw new Error(`Cannot load ${path.basename(file)}. Restore or repair the file before restarting.`, { cause: error });
  }
}
export async function writeJsonFile(file: string, snapshot: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'w');
    try { await handle.writeFile(snapshot, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    await fs.rename(temporary, file);
  } finally { await fs.unlink(temporary).catch(() => undefined); }
}

/** Serializes mutations, commits to memory only after the atomic file write,
 * and lets a failed operation reject without poisoning later writes. Single
 * process only; this is deliberately not a replacement for a shared database. */
export class JsonFileStore<T> {
  private state: T;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly file: string, defaults: () => T, parse: (raw: unknown) => T, private readonly write = writeJsonFile) {
    this.state = readJsonFile(file, defaults, parse);
  }
  read<R>(select: (state: Readonly<T>) => R): R { return structuredClone(select(this.state)); }
  update<R>(mutate: (draft: T) => R): Promise<R> {
    const operation = this.queue.catch(() => undefined).then(async () => {
      const draft = structuredClone(this.state);
      const result = mutate(draft);
      const snapshot = JSON.stringify(draft, null, 2);
      if (snapshot !== JSON.stringify(this.state, null, 2)) {
        await this.write(this.file, snapshot);
        this.state = draft;
      }
      return structuredClone(result);
    });
    this.queue = operation;
    return operation;
  }
  async flush(): Promise<void> { await this.queue; }
}

/** Coalesce background snapshots while a write is in progress. At most one
 * active and one pending snapshot is retained, instead of an unbounded queue. */
export class LatestJsonWriter {
  private pending: { snapshot: string; waiters: { resolve: () => void; reject: (error: unknown) => void }[] } | null = null;
  private running: Promise<void> | null = null;
  private failed = false;
  private lastError: unknown;
  constructor(private readonly file: string, private readonly write = writeJsonFile) {}
  save(value: unknown): Promise<void> {
    const snapshot = JSON.stringify(value, null, 2);
    const result = new Promise<void>((resolve, reject) => {
      const waiters = [...(this.pending?.waiters ?? []), { resolve, reject }];
      this.pending = { snapshot, waiters };
    });
    this.start();
    return result;
  }
  private start(): void {
    if (this.running) return;
    this.running = this.drain().finally(() => { this.running = null; if (this.pending) this.start(); });
  }
  private async drain(): Promise<void> {
    while (this.pending) {
      const batch = this.pending; this.pending = null;
      try { await this.write(this.file, batch.snapshot); this.failed = false;this.lastError = undefined; batch.waiters.forEach(waiter => waiter.resolve()); }
      catch (error) { this.failed = true;this.lastError = error; batch.waiters.forEach(waiter => waiter.reject(error)); }
    }
  }
  async flush(): Promise<void> { while (this.running) await this.running; if (this.failed) throw this.lastError; }
}
