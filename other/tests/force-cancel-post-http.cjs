const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'cancel-post-http-')),file=path.join(dir,'state.json'),shared=new Map();
 const deliveryModule=load('backend/server/src/lib/forceCancelDelivery.ts',{},shared);let posts=0,sqlCalls=0,ids=[23023020],captured;
 const service=new deliveryModule.ForceCancelDelivery(file,async(endpoint,payload)=>{posts++;captured={endpoint,payload};return{httpStatus:200,details:'OK',body:JSON.stringify([{orderID:23023020,actionsResults:{3:{failureReason:3,notificationMessage:'OrderStatus is cancelled'}}}])}});
 const repo=load('backend/server/src/db/forceCancelRepository.ts');
 const {forceCancelRouter}=load('backend/server/src/routes/forceCancel.ts',{'../lib/forceCancelDelivery':{...deliveryModule,getForceCancelDelivery:()=>service},'../db/forceCancelRepository':{forceCancelSelection:repo.forceCancelSelection,findForceCancelOrders:async(broker,market,excluded)=>{sqlCalls++;assert.equal(broker,123);assert.equal(market,7);assert.equal(excluded,true);return ids.map(orderID=>({orderID}))}},'../db/ordersRepository':{asOrdersDatabaseError:e=>e}},shared);
 const matrix=load('backend/server/src/mockData/accessControl.ts',{},shared).roleMatrixState,oldAccess=matrix.et_member['access-control'];matrix.et_member['access-control']=true;
 const oldEnabled=process.env.FORCE_CANCEL_POST_ENABLED;delete process.env.FORCE_CANCEL_POST_ENABLED;
 const app=express();app.use(express.json());app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={userId:'trusted-actor',role:req.headers['x-role']||'admin',entitlements:{desks:['egypt'],canRevealNin:false}};next()});app.use('/api/screens',forceCancelRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({error:e.message}));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const request=(suffix,method='GET',body,role='admin',authenticated=true)=>fetch(`http://127.0.0.1:${server.address().port}/api/screens/force-cancel/${suffix}`,{method,headers:{'Content-Type':'application/json',...(authenticated?{Authorization:'fixture','x-role':role}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const input={attemptId:'a'.repeat(32),endpointRevision:1,brokerId:'123',marketId:'7',mode:'market',orderIDs:[23023020],url:'http://untrusted.invalid',userId:'forged',actions:[999]};
 try{
  assert.equal((await request('configuration','GET',null,'admin',false)).status,401);
  for(const role of ['et_member','brokerage_support']){assert.equal((await request('configuration','GET',null,role)).status,403);assert.equal((await request('send','POST',input,role)).status,403);}assert.equal(sqlCalls,0);assert.equal(posts,0);
  const configured=await request('configuration','PUT',{url:'http://cancel.internal/actions',tokenEnv:'',revision:0});assert.equal(configured.status,200);assert.equal((await configured.json()).revision,1);assert.equal(posts,0);
  assert.equal((await request('configuration','PUT',{url:'http://cancel.internal/actions',tokenEnv:'',revision:0})).status,409);
  process.env.FORCE_CANCEL_POST_ENABLED='false';assert.equal((await request('send','POST',input)).status,403);assert.equal(sqlCalls,0);delete process.env.FORCE_CANCEL_POST_ENABLED;
  ids=[23023021];assert.equal((await request('send','POST',input)).status,409);assert.equal(posts,0);ids=[23023020];
  const response=await request('send','POST',input);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const result=await response.json();assert.equal(result.httpStatus,200);assert.equal(result.outcome,'response-received');assert.equal(JSON.parse(result.body)[0].actionsResults['3'].failureReason,3);assert.equal(posts,1);
  assert.equal(captured.endpoint.url,'http://cancel.internal/actions');assert.deepEqual(captured.payload,[{orderID:23023020,actions:[3],repeatPerformedActions:true}]);assert.equal((await request('send','POST',input)).status,409);assert.equal(posts,1);
  const state=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(state.attempts[0].actor,'trusted-actor');assert(!JSON.stringify(state).includes('OrderStatus is cancelled'));
 }finally{await new Promise(r=>server.close(r));matrix.et_member['access-control']=oldAccess;if(oldEnabled===undefined)delete process.env.FORCE_CANCEL_POST_ENABLED;else process.env.FORCE_CANCEL_POST_ENABLED=oldEnabled;await fs.rm(dir,{recursive:true,force:true});}
 console.log('Cancellation POST HTTP: administrator/screen/session boundary, manual endpoint revision, backend disable switch, fresh SQL scope, exact saved-target dispatch, response body and replay rejection passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
