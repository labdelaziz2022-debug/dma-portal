import { startServiceMonitor, stopServiceMonitor } from './lib/serviceMonitor';
import 'dotenv/config';
import { startAtdlReferenceScheduler, stopAtdlReferenceScheduler } from './lib/atdlReferenceScheduler';
import { createApp } from './app';
import { closeSqlPools, warmConfiguredSqlPools } from './db/sqlServer';
import { startMonitoringScheduler, stopMonitoringScheduler } from './lib/monitoringService';
import { startTaskFollowUpScheduler, stopTaskFollowUpScheduler, flushTaskState } from './lib/taskService';
import {cache} from './lib/cache';
import { flushUserSettings } from './lib/userSettingsService';

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535.');
const host = process.env.HOST?.trim() || '127.0.0.1';
const server = createApp().listen(port, host, () => {
  console.log(`EFG ET Portal API listening on http://${host}:${port}`);
  void warmConfiguredSqlPools().catch(() => console.warn('SQL warm-up failed; requests may retry.'));
  startMonitoringScheduler(); startTaskFollowUpScheduler(); startAtdlReferenceScheduler(); startServiceMonitor();
});
let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return; shuttingDown = true;
  stopTaskFollowUpScheduler();
  const monitoringStopped = stopMonitoringScheduler();
  const referencesStopped = stopAtdlReferenceScheduler();
  const servicesStopped = stopServiceMonitor();
  const deadline = setTimeout(() => { console.error('Shutdown deadline exceeded.'); process.exit(1); }, 120_000);
  deadline.unref();
  try {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await Promise.all([monitoringStopped, referencesStopped, servicesStopped]);
    await Promise.all([flushTaskState(), flushUserSettings(), cache.flush()]);
    await closeSqlPools();
  } catch { console.error('Shutdown cleanup failed.'); process.exitCode = 1; }
  finally { clearTimeout(deadline); }
}
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

// A Windows Service cannot deliver POSIX signals to its Node child. The
// supervisor owns this pipe, so closing it also stops an orphaned child.
if (process.env.DMA_WINDOWS_SUPERVISED === '1') {
  process.stdin.once('end', () => void shutdown());
  process.stdin.resume();
}
