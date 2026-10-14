// Workstation-only diagnostic. No passwords, queries against trading rows or schema changes.
import 'dotenv/config';
import { closeSqlPools, describeSqlConnection, ordersDatabase } from '../db/sqlServer';
async function main(): Promise<void> {
  try {
    const result = await describeSqlConnection(ordersDatabase());
    console.log(`SQL OK: ${result.database}; Windows identity: ${result.windowsIdentity}`);
  } catch (error) {
    // This CLI runs interactively under the operator account; web responses remain generic.
    const detail = error as {message?: string; code?: unknown};
    console.error(`SQL connection failed (${String(detail.code ?? 'unknown')}): ${detail.message ?? 'Unknown error'}`);
    console.error('Compare the exact server/instance/port and certificate options with SSMS. Check Windows login and SQL database access.');
    process.exitCode = 1;
  } finally { await closeSqlPools(); }
}
void main();
