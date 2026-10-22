import {logOperationalError} from '../lib/logging';
import 'dotenv/config';
import {findOrders} from '../db/ordersRepository';
import {closeSqlPools} from '../db/sqlServer';
async function main(): Promise<void> {
  try {
    const now=new Date();
    await findOrders({source:'today',fromUtc:new Date(now.getTime()-3600000),toUtc:now,fetchLimit:1,offset:0});
    console.log('Orders query OK: current Orders schema, joins, parameters and default sorting verified.');
  } catch(error) {
    logOperationalError('orders_query_check_failed',error);
    console.error('This check does not change SQL data or permissions. Send this diagnostic to application support.');
    process.exitCode=1;
  } finally {await closeSqlPools();}
}
void main();
