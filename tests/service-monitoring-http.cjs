const assert=require('node:assert/strict'),express=require('../server/node_modules/express'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs'),{EventEmitter}=require('node:events');
(async()=>{
 const old=process.env.SERVICE_MONITOR_ALLOWED_HOSTS;process.env.SERVICE_MONITOR_ALLOWED_HOSTS='fds.internal';
 const secretName='SERVICE_MONITOR_TOKEN_FIXTURE',oldSecret=process.env[secretName];process.env[secretName]='fixture-not-in-output';
 let requestOptions,networkCalls=0;
 const transport={request(options,callback){requestOptions=options;networkCalls++;const req=new EventEmitter();req.destroy=err=>{if(err)req.emit('error',err);req.emit('close');};req.end=()=>process.nextTick(()=>{const res=new EventEmitter();res.statusCode=200;res.resume=()=>{};callback(res);res.emit('data',Buffer.from('Status{instance="one"} 0\n'));res.emit('end');req.emit('close')});return req;}};
 const transportMetrics=load('server/src/lib/serviceMetrics.ts',{'dns/promises':{lookup:async()=>[{address:'10.2.3.4',family:4}]},http:transport,https:transport});
 assert.equal(await transportMetrics.fetchServiceMetric({url:'https://fds.internal/metrics',metric:'Status',selectors:{instance:'one'},tokenEnv:secretName}),0);
 assert.equal(requestOptions.hostname,'10.2.3.4');assert.equal(requestOptions.servername,'fds.internal');assert.equal(requestOptions.rejectUnauthorized,true);assert.equal(requestOptions.headers.Host,'fds.internal');assert.equal(requestOptions.headers.Authorization,'Bearer fixture-not-in-output');assert.equal(requestOptions.agent,false);
 const unsafe=load('server/src/lib/serviceMetrics.ts',{'dns/promises':{lookup:async()=>[{address:'169.254.169.254',family:4}]},http:transport,https:transport});
 await assert.rejects(unsafe.fetchServiceMetric({url:'https://fds.internal/metrics',metric:'Status',selectors:{},tokenEnv:''}));assert.equal(networkCalls,1);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'service-api-'));let value=1,calls=0;
 const shared=new Map();
 const {ServiceMonitor}=load('server/src/lib/serviceMonitor.ts',{},shared);const monitor=new ServiceMonitor(path.join(dir,'state.json'),async()=>{calls++;return value});
 const raw={name:'FDS Router',category:'Routers',url:'https://fds.internal/metrics',metric:'Status',selectors:{},tokenEnv:secretName,intervalSeconds:5,reminderSeconds:60,enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'Africa/Cairo',days:[0,1,2,3,4,5,6],sound:true,notifications:true};
 const {serviceMonitorRouter}=load('server/src/routes/serviceMonitor.ts',{'../lib/serviceMonitor':{getServiceMonitor:()=>monitor}},shared);
 const app=express();app.use(express.json());app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={userId:'actor',displayName:'Trusted Actor',role:req.headers['x-role']||'admin',entitlements:{desks:['egypt'],canRevealNin:false}};next()});app.use('/api/screens',serviceMonitorRouter);app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.on('listening',resolve));
 const request=(suffix='',method='GET',body,role='admin',auth=true)=>fetch(`http://127.0.0.1:${server.address().port}/api/screens/${suffix}`,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'fixture','x-role':role}:{})},...(body?{body:JSON.stringify(body)}:{})});
 try{
  assert.equal((await request('service-monitoring','GET',null,'admin',false)).status,401);
  assert.equal((await request('service-management','GET',null,'et_member')).status,403);
  assert.equal((await request('service-management/test','POST',raw,'et_member')).status,403);assert.equal(calls,0);
  assert.equal((await request('service-management','POST',{...raw,url:'https://unapproved.internal/metrics'})).status,400);
  const test=await request('service-management/test','POST',raw);assert.equal(test.status,200);assert.equal((await test.json()).value,1);assert.equal(monitor.snapshot().services.length,0,'test does not save or create alerts');
  const created=await request('service-management','POST',raw);assert.equal(created.status,201);const config=await created.json();assert.equal(config.category,'Routers');
  const publicResponse=await request('service-monitoring','GET',null,'et_member');assert.equal(publicResponse.status,200);const publicBody=await publicResponse.json();assert.equal(publicBody.services[0].url,undefined);assert(!JSON.stringify(publicBody).includes(secretName));
  const managed=await(await request('service-management')).json();assert.equal(managed.services[0].url,raw.url);assert(!JSON.stringify(managed).includes('fixture-not-in-output'));
  value=0;await monitor.tick();const incident=monitor.snapshot().services[0].incidentId;assert(incident);
  const ack=await request(`service-monitoring/${config.id}/acknowledge`,'POST',{incidentId:incident,userId:'forged',displayName:'Forged'},'et_member');assert.equal(ack.status,204);assert.equal(monitor.snapshot().services[0].ack.displayName,'Trusted Actor');assert.equal(monitor.snapshot().services[0].status,'disconnected');
  assert.equal((await request(`service-management/${config.id}`,'PUT',{...config,category:'Gateways'})).status,200);
  assert.equal((await request(`service-management/${config.id}`,'PUT',config)).status,409);
  assert.equal((await request(`service-monitoring/${config.id}/acknowledge`,'POST',{incidentId:incident},'et_member')).status,409);
  assert.equal((await request(`service-management/${config.id}`,'DELETE',{revision:config.revision})).status,409);
  assert.equal((await request(`service-management/${config.id}`,'DELETE',{revision:2})).status,204);
  const review=load('client/src/lib/changeReview.ts');assert.equal(review.describeChange('/api/screens/service-management/test','POST',raw),null);assert.equal(review.describeChange('/api/screens/service-monitoring/x/acknowledge','POST',{}),null);assert.equal(review.describeChange('/api/screens/service-management','POST',raw).action,'Insert');assert(review.describeChange('/api/screens/service-management/x','PUT',raw));
 }finally{await new Promise(resolve=>server.close(resolve));await monitor.stop();await fs.rm(dir,{recursive:true,force:true});if(old===undefined)delete process.env.SERVICE_MONITOR_ALLOWED_HOSTS;else process.env.SERVICE_MONITOR_ALLOWED_HOSTS=old;if(oldSecret===undefined)delete process.env[secretName];else process.env[secretName]=oldSecret;}
 console.log('Passed: pinned approved-host fetch, TLS verification, metadata/DNS denial, private credentials, viewer/admin API boundaries, category CRUD, dry-run test, revisions, trusted acknowledgement and confirmation exemptions.');
})().catch(error=>{console.error(error);process.exitCode=1});
