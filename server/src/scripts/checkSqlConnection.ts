import {logOperationalError} from '../lib/logging';
// Workstation-only diagnostic. No passwords, queries against trading rows or schema changes.
import 'dotenv/config';
import { closeSqlPools, describeSqlConnection, ordersDatabase } from '../db/sqlServer';
async function main(): Promise<void> {
  try {
    await describeSqlConnection(ordersDatabase());
    console.log('SQL OK: Windows-integrated reporting connection verified.');
  } catch (error) {
    logOperationalError('sql_connection_check_failed',error);
    console.error('Compare the exact server/instance/port and certificate options with SSMS. Check Windows login and SQL database access.');
    process.exitCode = 1;
  } finally { await closeSqlPools(); }
}
void main();
