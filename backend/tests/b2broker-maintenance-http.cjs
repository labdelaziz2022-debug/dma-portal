const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),load=require('./helpers/load-ts.cjs');
(async()=>{
 let writes=0,reads=0,enabled=true,live=true;
 const {b2brokerRouter}=load('backend/server/src/routes/b2broker.ts',{'../db/b2brokerMaintenance':{brokerInteger:v=>{if(!/^\d+$/.test(v)||Number(v)<1)throw Object.assign(Error('Invalid ID'),{status:400});return Number(v)},brokerMaintenanceView:async()=>{reads++;return{rows:[]}},changeBrokerConfiguration:async(id,section,operation)=>{assert.equal(id,123);assert.equal(section,'behavior');assert.equal(operation,'create');writes++;}},'../db/sqlServer':{ordersUseSqlServer:()=>live},'../db/routingRulesRepository':{routingWritesEnabled:()=>enabled},'../db/dmaReferenceRepository':{asDmaReferenceDatabaseError:()=>Object.assign(Error('Database unavailable'),{status:503})}});
 const app=express();app.use(express.json());app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={userId:'fixture-admin',role:req.headers['x-role']||'admin',entitlements:{desks:['egypt','saudi','gcc'],canRevealNin:false}};next()});app.use('/api/screens',b2brokerRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const request=(method='POST',role='admin',auth=true)=>fetch(`http://127.0.0.1:${server.address().port}/api/screens/b2broker/123/manage/behavior${method==='POST'?'/create':''}`,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'fixture','x-role':role}:{})},...(method==='POST'?{body:JSON.stringify({after:{marketId:'3',keyId:'1'}})}:{})});
 try{assert.equal((await request('POST','admin',false)).status,401);for(const role of ['et_member','brokerage_support']){assert.equal((await request('POST',role)).status,403);assert.equal((await request('GET',role)).status,403);}assert.equal(writes,0);assert.equal(reads,0);
 enabled=false;assert.equal((await request()).status,403);assert.equal(writes,0);const read=await request('GET');assert.equal(read.status,200);assert.equal((await read.json()).data[0].writesEnabled,false);
 enabled=true;live=false;assert.equal((await request()).status,400);assert.equal(writes,0);live=true;assert.equal((await request()).status,204);assert.equal(writes,1);
 }finally{await new Promise(r=>server.close(r));}
 console.log('Broker maintenance HTTP: authenticated screen/admin boundaries, read-only switch and live-SQL guard passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
