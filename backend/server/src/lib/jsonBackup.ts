import { createHash, randomUUID } from 'crypto';
import { promises as fs, realpathSync, existsSync, constants } from 'fs';
import path from 'path';

export const JSON_MAX_BYTES = 64 * 1024 * 1024;
const BACKUP_NAME = /^(rolling|daily)-(\d{4}-\d{2}-\d{2})(?:T[\d-]+Z-[a-f\d-]+)?-([a-f\d]{64})\.json$/;
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** Check real ancestors too, so a symlink cannot hide storage under static assets. */
export function assertPrivateJsonPath(file: string): void {
  const absolute = path.resolve(file);
  let ancestor = absolute;
  while (!existsSync(ancestor) && path.dirname(ancestor) !== ancestor) ancestor = path.dirname(ancestor);
  for (const candidate of [absolute, realpathSync(ancestor)]) {
    if (/(?:^|\/)(?:public|wwwroot|dist)(?:\/|$)/i.test(candidate.replace(/\\/g, '/'))) {
      throw new Error('JSON storage must be outside static website directories.');
    }
  }
}

export function privateDataFile(override: string | undefined, name: string): string {
  if (!override?.trim() && process.env.PORTAL_DATA_DIR?.trim() && !path.isAbsolute(process.env.PORTAL_DATA_DIR.trim())) throw new Error('PORTAL_DATA_DIR must be an absolute private directory.');
  const file = path.resolve(override?.trim() || path.join(process.env.PORTAL_DATA_DIR?.trim() || path.join(process.cwd(), 'data'), name));
  assertPrivateJsonPath(file);
  return file;
}

function validateBytes(bytes: Buffer): void {
  if (bytes.length > JSON_MAX_BYTES) throw new Error('JSON storage exceeds the 64 MB limit.');
  // Existing Windows UTF-16 state files remain readable/backed up byte-for-byte.
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = bytes.subarray(2).toString('utf16le');
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = Buffer.from(bytes.subarray(2)).swap16().toString('utf16le');
  else text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  JSON.parse(text);
}

export function jsonBackupDirectory(file: string): string { return `${path.resolve(file)}.backups`; }

async function durableCreate(file: string, bytes: Buffer): Promise<void> {
  const handle = await fs.open(file, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
}

/** Back up the previous committed bytes before permitting replacement. Backup
 * failure fails the write; retention cleanup failure leaves extra backups. */
export async function backupJsonBeforeWrite(file: string): Promise<void> {
  let bytes: Buffer;
  try {
    if ((await fs.stat(file)).size > JSON_MAX_BYTES) throw new Error('JSON storage exceeds the 64 MB limit.');
    bytes = await fs.readFile(file);
  } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  validateBytes(bytes);
  const directory = jsonBackupDirectory(file);
  assertPrivateJsonPath(directory);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const names = await fs.readdir(directory);
  const hash = digest(bytes);
  const now = new Date().toISOString();
  if (!names.some(name => name.startsWith('rolling-') && name.endsWith(`-${hash}.json`))) {
    await durableCreate(path.join(directory, `rolling-${now.replace(/[:.]/g, '-')}-${randomUUID()}-${hash}.json`), bytes);
  }
  if (!names.some(name => name.startsWith(`daily-${now.slice(0, 10)}-`) && BACKUP_NAME.test(name))) {
    await durableCreate(path.join(directory, `daily-${now.slice(0, 10)}-${hash}.json`), bytes);
  }
}

export async function pruneJsonBackups(file: string): Promise<void> {
  const directory = jsonBackupDirectory(file);
  try {
    const names = (await fs.readdir(directory)).filter(name => BACKUP_NAME.test(name)).sort().reverse();
    for (const [prefix, keep] of [['rolling-', 10], ['daily-', 14]] as const) {
      for (const name of names.filter(name => name.startsWith(prefix)).slice(keep)) await fs.unlink(path.join(directory, name));
    }
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('JSON backup retention cleanup failed; existing backups were retained.'); }
}

export async function listJsonBackups(file: string): Promise<string[]> {
  assertPrivateJsonPath(file);
  const directory = jsonBackupDirectory(file);
  assertPrivateJsonPath(directory);
  try { return (await fs.readdir(directory)).filter(name => BACKUP_NAME.test(name)).sort().reverse(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error; }
}

/** Offline operator restore only. Do not expose this through a public API. The
 * application's schema parser must accept the restored file on restart. */
export async function restoreJsonBackup(file: string, name: string): Promise<void> {
  if (!BACKUP_NAME.test(name) || path.basename(name) !== name) throw new Error('Invalid backup name.');
  assertPrivateJsonPath(file);
  const source = path.join(jsonBackupDirectory(file), name);
  assertPrivateJsonPath(source);
  if ((await fs.stat(source)).size > JSON_MAX_BYTES) throw new Error('JSON backup exceeds the 64 MB limit.');
  const bytes = await fs.readFile(source);
  if (digest(bytes) !== BACKUP_NAME.exec(name)![3]) throw new Error('Backup integrity check failed.');
  validateBytes(bytes);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await durableCreate(temporary, bytes);
    const preserved = `${file}.before-restore-${randomUUID()}.bak`;
    try { await fs.copyFile(file, preserved, constants.COPYFILE_EXCL); await fs.chmod(preserved, 0o600); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    await fs.rename(temporary, file);
  } finally { await fs.unlink(temporary).catch(() => undefined); }
}
