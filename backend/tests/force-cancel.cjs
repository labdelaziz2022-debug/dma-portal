const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {forceCancelPayload:payload}=load('frontend/client/src/lib/forceCancel.ts');
 for(const[mode,actions]of [['market',[3]],['client',[4]],['both',[3,4]]]){const result=payload([23023020,23023021],mode);assert.deepEqual(result,[{orderID:23023020,actions,repeatPerformedActions:true},{orderID:23023021,actions,repeatPerformedActions:true}]);}
 assert.deepEqual(payload([],'market'),[]);for(const ids of [[1,1],[0],[-1],[Number.MAX_SAFE_INTEGER+1],[1.1]])assert.throws(()=>payload(ids,'both'));assert.throws(()=>payload([1],'invalid'));
 let rows=[{orderID:'23023020',marketId:7,quantity:'100',executedQuantity:'25'}],queryText,args,live=true;
 const sql={Int:'Int'},repo=load('backend/server/src/db/forceCancelRepository.ts',{mssql:sql,'./sqlServer':{ordersUseSqlServer:()=>live,ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request(){args={};return{input(k,_t,v){args[k]=v;return this},async query(text){queryText=text;return{recordset:rows}}}}})}});
 assert.equal((await repo.findForceCancelOrders(123,7,false))[0].orderID,23023020);assert.equal(args.Broker,123);assert.equal(args.Market,7);assert.equal(args.Limit,5001);
 rows=[{orderID:'23023020'}];await repo.findForceCancelOrders(null,null,false,null,null,null,[23023020,23023021]);assert.equal(args.SelectedOrder0,23023020);assert.equal(args.SelectedOrder1,23023021);assert(queryText.includes('o.OrderID IN (@SelectedOrder0,@SelectedOrder1)'));
 assert(queryText.includes("os.NameE=N'Active'"));assert(queryText.includes('ISNULL(ex.executedQuantity,0)<>o.Quantity'));assert(queryText.includes('SUM(e.LastShares)'));assert(queryText.includes('COUNT(DISTINCT sc.SecurityCodeTypeID)=4'));assert(queryText.includes('ORDER BY s.MarketID,o.OrderID DESC'));assert(!/OrderDateTime\s*[<>]=?/.test(queryText));assert(!/\b(INSERT|UPDATE|DELETE|EXEC)\b/i.test(queryText));
 await repo.findForceCancelOrders(123,7,false,null,23023020,null,null,false);assert(!queryText.includes("os.NameE=N'Active'"),'exact and all-order scopes must not require Active status');assert(!queryText.includes('ISNULL(ex.executedQuantity,0)<>o.Quantity'),'all statuses includes fully executed orders');
 await repo.findForceCancelOrders(123,7,false,null,null,null,null,true);assert(queryText.includes("os.NameE=N'Active'"));assert(queryText.includes('ISNULL(ex.executedQuantity,0)<>o.Quantity'));
 await assert.rejects(repo.findForceCancelOrders(123,14,true),e=>e.status===403);live=false;await assert.rejects(repo.findForceCancelOrders(123,7,false),e=>e.status===503);live=true;
 rows=Array.from({length:5001},(_,i)=>({orderID:String(i+1)}));await assert.rejects(repo.findForceCancelOrders(123,7,false),e=>e.status===422);
 for(const bad of [[{orderID:'9007199254740993'}],[{orderID:'1'},{orderID:'1'}],[{orderID:'1.5'}]]){rows=bad;await assert.rejects(repo.findForceCancelOrders(123,7,false),e=>e.status===422);}
 for(const bad of ['7 OR 1=1','0','-1','1.2','2147483648',['7']])assert.throws(()=>repo.forceCancelId(bad));
 const policy=load('backend/server/src/lib/forceCancelPolicy.ts');assert.deepEqual(policy.forceCancelOrderIds('23023020,23023021','selected'),[23023020,23023021]);for(const bad of ['', '1,1', '1,x', Array.from({length:101},(_,i)=>i+1)])assert.throws(()=>policy.forceCancelOrderIds(bad,'selected'));
 assert.equal(policy.forceCancelActiveOnly(undefined,'batch'),true);assert.equal(policy.forceCancelActiveOnly('active','batch'),true);assert.equal(policy.forceCancelActiveOnly('all','batch'),false);assert.equal(policy.forceCancelActiveOnly('active','single'),false);assert.equal(policy.forceCancelActiveOnly('active','selected'),false);assert.throws(()=>policy.forceCancelActiveOnly('inactive','batch'));
 console.log('Force cancel: exact action payloads, Active/All batch scope, status-independent exact selections, not-fully-executed SQL, nonduplicated fills and no partial batch passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
