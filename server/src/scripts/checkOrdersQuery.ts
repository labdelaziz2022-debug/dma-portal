import {logOperationalError} from '../lib/logging';
import 'dotenv/config';
import {findOrders} from '../db/ordersRepository';
import {closeSqlPools,getSqlPool,ordersDatabase} from '../db/sqlServer';
import {etDatabase,quoteIdentityDatabase} from '../db/etIdentitySql';
async function checkDependencies():Promise<void>{
  const live=quoteIdentityDatabase(ordersDatabase());
  const objects=[
    ...['Orders','Executions','Securities','Markets','B2BBrokers','B2BHubs','_OrderStatus','_FIXStatus','_OrderSide','_OrderExpireTerms','_ExecutionTerms','LocalBrokers','LocalBrokerMarkets','SecurityCodes','AccountCodes'].map(name=>`${live}.dma.${name}`),
    ...['ETclients','ETB2bbrokers','ETAccountsBrokers','ETAccountsAdvisers'].map(name=>`${etDatabase()}.dbo.${name}`)
  ];
  const pool=await getSqlPool(ordersDatabase());
  for(const object of objects){
    try{await pool.request().query(`SELECT TOP (0) * FROM ${object};`);}
    catch(error){
      // Only emit identifiers constructed from validated configuration and fixed
      // table names, never SQL exception messages or returned business data.
      console.error(`Orders dependency unavailable: ${object}`);
      logOperationalError('orders_dependency_check_failed',error);
    }
  }
  console.error('Check the reported object on the configured SQL listener using the portal Windows identity. SQL_CLIENTS_LOCAL_DATABASE defaults to BS; its four ET tables must be accessible through that listener.');
}
async function main(): Promise<void> {
  try {
    const now=new Date();
    await findOrders({source:'today',fromUtc:new Date(now.getTime()-3600000),toUtc:now,fetchLimit:1,offset:0});
    console.log('Orders query OK: current Orders schema, joins, parameters and default sorting verified.');
  } catch(error) {
    logOperationalError('orders_query_check_failed',error);
    if(error&&typeof error==='object'&&'number' in error&&error.number===208){
      try{await checkDependencies();}catch(probeError){logOperationalError('orders_dependency_probe_failed',probeError);}
    }
    console.error('This check does not change SQL data or permissions. Send this diagnostic to application support.');
    process.exitCode=1;
  } finally {await closeSqlPools();}
}
void main();
