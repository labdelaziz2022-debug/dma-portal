const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const calls=[];let empty=false;
 const pool={request(){const params={};return{input(key,_type,value){params[key]=value;return this},async query(text){calls.push({text,params});return {recordset:empty&&params.Offset>0?[]:[{orderId:1,marketId:1,quantity:10,executedQuantity:3,totalCount:300,totalOrderedQuantity:9000,totalExecutedQuantity:4000,totalExecutionCount:450,totalCompletedOrders:25}]}}}}};
 const {findOrders}=load('backend/server/src/db/ordersRepository.ts',{'./sqlServer':{getSqlPool:async()=>pool,ordersDatabase:()=> 'DMA',orderHistoryDatabase:()=> 'DMA'}});
 const filters={source:'today',fromUtc:new Date('2026-10-21T00:00:00Z'),toUtc:new Date('2026-10-22T00:00:00Z'),fetchLimit:100,offset:0};
 const page=await findOrders(filters);assert.equal(page.rows.length,1);assert.equal(page.summary.orderedQuantity,9000);assert.equal(page.summary.executedQuantity,4000);assert.equal(page.totalCount,300);
 assert(calls[0].text.indexOf('SUM(CONVERT(bigint, ISNULL(o.Quantity, 0))) OVER ()')<calls[0].text.indexOf('OFFSET @Offset'));
 empty=true;const beyond=await findOrders({...filters,offset:500});assert.equal(beyond.rows.length,0);assert.equal(beyond.summary.orderedQuantity,9000);assert.equal(beyond.totalCount,300);assert.equal(calls.at(-1).params.Offset,0);
 const captured=[];
 const router=load('backend/server/src/routes/orders.ts',{
  '../middleware/requireScreen':{requireScreen:()=>()=>{}},
  '../lib/entitlements':{requireAuthenticatedUser:()=>({userId:'tester',role:'admin',entitlements:{desks:['saudi']}}),describeScope:()=>({}),canSeeSaudiIb12:()=>true},
  '../db/sqlServer':{ordersUseSqlServer:()=>true},
  '../db/ordersRepository':{findOrders:async filters=>{captured.push(filters);return{rows:[{orderId:1,quantity:10,executedQuantity:3}],summary:{}}},asOrdersDatabaseError:e=>e}
 }).ordersRouter;
 const handler=router.stack.find(layer=>layer.route?.path==='/orders/export.csv').route.stack.at(-1).handle;
 let csv;const response={setHeader(){},send(text){csv=text}};
 await handler({query:{source:'today',columns:'orderId,executedQuantity'}},response,e=>{throw e});assert.equal(csv,'orderId,executedQuantity\n1,3');
 await assert.rejects(handler({query:{source:'today',columns:'orderId,password'}},response,e=>{throw e}),/valid export columns/);
 await assert.rejects(handler({query:{source:'today',columns:'orderId,orderId'}},response,e=>{throw e}),/valid export columns/);
 console.log('Passed: aggregate quantities use all matching orders, retain totals on empty later pages, and CSV export follows the validated column selection.');
})().catch(e=>{console.error(e);process.exitCode=1});
