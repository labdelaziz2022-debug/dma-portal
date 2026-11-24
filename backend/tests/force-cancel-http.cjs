const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),load=require('./helpers/load-ts.cjs');
(async()=>{
 let calls=0,scope;
 const repo=load('backend/server/src/db/forceCancelRepository.ts');
 const {forceCancelRouter}=load('backend/server/src/routes/forceCancel.ts',{'../db/etClientNames':{loadClientNamesForOrders:async()=>new Map()},'../db/forceCancelRepository':{forceCancelSelection:repo.forceCancelSelection,forceCancelReference:async excluded=>{scope=excluded;return{brokers:[],markets:[]}},findForceCancelOrders:async(b,m,excluded)=>{calls++;scope=excluded;assert.equal(b,123);assert.equal(m,7);return[{orderID:1,account:'SECRET12345',newOrderFIXMessage:'1=SECRET12345'}]}},'../db/ordersRepository':{asOrdersDatabaseError:e=>e}});
 const app=express();app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={userId:'fixture',email:'fixture@example.test',role:req.headers['x-role']||'admin',entitlements:{desks:req.headers['x-saudi']?['saudi']:['egypt'],canRevealNin:!!req.headers['x-reveal']}};next()});app.use('/api/screens',forceCancelRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const get=(suffix,headers={Authorization:'fixture'})=>fetch(`http://127.0.0.1:${server.address().port}/api/screens/force-cancel/${suffix}`,{headers});
 try{
  assert.equal((await get('orders?brokerId=123&marketId=7',{})).status,401);assert.equal((await get('orders?brokerId=123&marketId=7',{Authorization:'fixture','x-role':'brokerage_support'})).status,403);assert.equal(calls,0);
  assert.equal((await get('orders?brokerId=bad&marketId=7')).status,400);assert.equal(calls,0);
  const masked=await get('orders?brokerId=123&marketId=7');assert.equal(masked.status,200);assert.equal(masked.headers.get('cache-control'),'no-store');const body=await masked.json();assert.equal(body.totalCount,1);assert(!JSON.stringify(body).includes('SECRET12345'));assert.equal(body.data[0].newOrderFIXMessage,null);assert.equal(scope,true);
  const full=await(await get('orders?brokerId=123&marketId=7',{Authorization:'fixture','x-reveal':'1','x-saudi':'1'})).json();assert.equal(full.data[0].account,'SECRET12345');assert.equal(full.data[0].newOrderFIXMessage,'1=SECRET12345');assert.equal(scope,false);
  assert.equal((await get('reference')).status,200);const post=await fetch(`http://127.0.0.1:${server.address().port}/api/screens/force-cancel/orders`,{method:'POST',headers:{Authorization:'fixture'}});assert.equal(post.status,404);
 }finally{await new Promise(r=>server.close(r));}
 console.log('Force cancel preview HTTP: session/screen checks before SQL, account/raw-FIX privacy, Saudi scope, validation and read-only orders route passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
