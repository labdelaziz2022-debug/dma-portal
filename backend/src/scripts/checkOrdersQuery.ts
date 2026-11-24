import {logOperationalError} from '../lib/logging';
import 'dotenv/config';
import {findOrders} from '../db/ordersRepository';
import {closeSqlPools,getSqlPool,ordersDatabase,orderHistoryDatabase} from '../db/sqlServer';
import {etDatabase,quoteIdentityDatabase} from '../db/etIdentitySql';
const source=process.argv.includes('--historical')?'historical':'today';
async function checkDependencies():Promise<void>{
  const live=quoteIdentityDatabase(ordersDatabase());
  const target=source==='historical'?orderHistoryDatabase(source):ordersDatabase();
  const objects=[
    ...['Orders','Executions'].map(name=>`${quoteIdentityDatabase(target)}.dma.${name}`),
    ...['Securities','Markets','B2BBrokers','B2BHubs','_OrderStatus','_FIXStatus','_OrderSide','_OrderExpireTerms','_ExecutionTerms','LocalBrokers','LocalBrokerMarkets','SecurityCodes','AccountCodes'].map(name=>`${live}.dma.${name}`),
    ...['ETclients','ETB2bbrokers','ETAccountsBrokers','ETAccountsAdvisers'].map(name=>`${etDatabase()}.dbo.${name}`)
  ];
  const pool=await getSqlPool(target);
  const context=await pool.request().query<{server:string;database:string}>(`SELECT CONVERT(nvarchar(128), SERVERPROPERTY('ServerName')) AS server, DB_NAME() AS [database];`);
  const connection=context.recordset[0];
  console.error(JSON.stringify({event:'orders_dependency_connection',server:connection?.server,database:connection?.database,identityDatabase:etDatabase()}));
  for(const object of objects){
    try{await pool.request().query(`SELECT TOP (0) * FROM ${object};`);}
    catch(error){
      // Only emit identifiers constructed from validated configuration and fixed
      // table names, never SQL exception messages or returned business data.
      console.error(`Orders dependency unavailable: ${object}`);
      logOperationalError('orders_dependency_check_failed',error);
    }
  }
  console.error('Compare orders_dependency_connection with the SSMS server/database. The four ET tables must be accessible through this connection using the portal Windows identity. Windows environment settings take precedence over backend/.env; the Windows setup launcher also uses its saved SqlServer setting. No data was changed.');
}
async function main(): Promise<void> {
  try {
    const now=new Date();
    const dateArgument=process.argv.find(arg=>arg.startsWith('--date='))?.slice(7);
    if(dateArgument&&(!/^\d{4}-\d{2}-\d{2}$/.test(dateArgument)||!Number.isFinite(Date.parse(dateArgument))||new Date(dateArgument).toISOString().slice(0,10)!==dateArgument))throw new Error('Use --date=YYYY-MM-DD.');
    const fromUtc=dateArgument?new Date(`${dateArgument}T00:00:00Z`):new Date(now.getTime()-(source==='historical'?86400000:3600000));
    const toUtc=dateArgument?new Date(fromUtc.getTime()+86400000):now;
    const started=Date.now();
    await findOrders({source,fromUtc,toUtc,fetchLimit:1,offset:0});
    console.log(`Orders query OK: ${source} schema, joins, parameters and default sorting verified in ${Date.now()-started} ms.`);
  } catch(error) {
    logOperationalError('orders_query_check_failed',error);
    if(error&&typeof error==='object'&&('number' in error||'code' in error)){
      try{await checkDependencies();}catch(probeError){logOperationalError('orders_dependency_probe_failed',probeError);}
    }
    console.error('This check does not change SQL data or permissions. Send this diagnostic to application support.');
    process.exitCode=1;
  } finally {await closeSqlPools();}
}
void main();
