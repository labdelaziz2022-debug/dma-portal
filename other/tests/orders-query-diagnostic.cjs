const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
(async()=>{
 const queries=[],lines=[],events=[];
 const originalError=console.error,originalExitCode=process.exitCode;
 let finish;
 const closed=new Promise(resolve=>{finish=resolve;});
 console.error=value=>lines.push(String(value));
 try{
  load('backend/server/src/other/scripts/checkOrdersQuery.ts',{
   'dotenv/config':{},
   '../lib/logging':{logOperationalError:(event)=>events.push(event)},
   '../db/ordersRepository':{findOrders:async()=>{throw Object.assign(new Error('SECRET CONNECTION DETAIL'),{number:208});}},
   '../db/sqlServer':{ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({query:async sql=>{queries.push(sql);if(sql.includes('.dbo.ETclients'))throw Object.assign(new Error('SECRET DATA'),{number:208});return {recordset:[{server:'actual-listener',database:'DMA'}]};}})}),closeSqlPools:async()=>finish()}
  });
  await closed;
  assert.equal(queries.length,20);
  assert(queries.slice(1).every(sql=>/^SELECT TOP \(0\) \* FROM \[[A-Za-z0-9_]+\]\.(dma|dbo)\.\w+;$/.test(sql)));
  assert(lines.some(line=>line.includes('"server":"actual-listener"')));
  assert(lines.some(line=>line.includes('Orders dependency unavailable: [BS].dbo.ETclients')));
  assert(!lines.join('\n').includes('SECRET'));
  assert(events.includes('orders_dependency_check_failed'));
 }finally{console.error=originalError;process.exitCode=originalExitCode;}
 console.log('Passed: error 208 identifies unavailable Orders dependencies with zero-row read-only probes and no raw error disclosure.');
})().catch(error=>{console.error(error);process.exitCode=1;});
