import {logOperationalError} from '../lib/logging';
// Workstation-only diagnostic. No passwords, queries against trading rows or schema changes.
import 'dotenv/config';
import { closeSqlPools, describeSqlConnection, ordersDatabase } from '../db/sqlServer';
async function main(): Promise<void> {
  const started=Date.now();
  console.log('Checking Windows-integrated SQL connectivity (read-only). This includes network, TLS and Windows login.');
  const progress=setInterval(()=>console.log(`SQL connection check still waiting (${Math.round((Date.now()-started)/1000)}s).`),10000);
  progress.unref();
  // Bound this standalone diagnostic even if the native ODBC call or pool
  // cleanup never returns. Never bypass startup checks after a timeout.
  const deadline=setTimeout(()=>{
    console.error('SQL connection check timed out after 60s. Startup stopped. Verify the configured SQL server is reachable from this machine, its SQL instance/port, TLS certificate and Windows login using SSMS.');
    process.exit(1);
  },60000);
  deadline.unref();
  try {
    await describeSqlConnection(ordersDatabase());
    console.log('SQL OK: Windows-integrated reporting connection verified.');
  } catch (error) {
    logOperationalError('sql_connection_check_failed',error);
    console.error('Compare the exact server/instance/port and certificate options with SSMS. Check Windows login and SQL database access.');
    process.exitCode = 1;
  } finally {
    try{await closeSqlPools();}finally{clearInterval(progress);clearTimeout(deadline);}
  }
}
void main();
