const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs'),express=require('../../backend/server/node_modules/express'),{EventEmitter}=require('node:events');
(async()=>{
 const previous=process.env.SERVICE_MONITOR_ALLOWED_HOSTS;process.env.SERVICE_MONITOR_ALLOWED_HOSTS='';
 const shared=new Map();let networkCalls=0;
 const transport={request(options,callback){networkCalls++;assert.equal(options.rejectUnauthorized,true);assert.equal(options.headers.Authorization,undefined);const request=new EventEmitter();request.destroy=()=>request.emit('close');request.end=()=>process.nextTick(()=>{const response=new EventEmitter();response.statusCode=200;callback(response);response.emit('data',Buffer.from(JSON.stringify([{key:'Market',sender:'208',target:'ADX',isSessionTime:true,state:.5}])));response.emit('end');request.emit('close');});return request;}};
 const metrics=load('backend/server/src/lib/serviceMetrics.ts',{'dns/promises':{lookup:async()=>[{address:'10.2.3.4',family:4}]},https:transport},shared);
 const {ServiceMonitor}=load('backend/server/src/lib/serviceMonitor.ts',{},shared);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'endpoint-approval-')),file=path.join(dir,'state.json');
 const monitor=new ServiceMonitor(file,metrics.fetchServiceMetric);
 const {serviceMonitorRouter}=load('backend/server/src/routes/serviceMonitor.ts',{'../lib/serviceMonitor':{getServiceMonitor:()=>monitor}},shared);
 const app=express();app.use(express.json());app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={userId:req.headers['x-test-super']==='yes'?'local-superadmin':'ordinary-admin',isSuperAdmin:req.headers['x-test-super']==='yes',role:req.headers['x-role']??'admin',displayName:'Fixture',entitlements:{desks:['egypt'],canRevealNin:false}};next();});app.use('/api/screens',serviceMonitorRouter);app.use((e,_req,res,_next)=>res.status(e.status||500).json({error:e.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const request=(suffix,body,superAdmin=false,auth=true)=>fetch(`http://127.0.0.1:${server.address().port}/api/screens/service-management${suffix}`,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(auth?{Authorization:'fixture'}:{}),'x-test-super':superAdmin?'yes':'no'},...(body?{body:JSON.stringify(body)}:{})});
 const url='https://session.internal/status',raw={sourceType:'session-json',name:'ADX',category:'Markets',url,metric:'',selectors:{},tokenEnv:'',enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'UTC',days:[0,1,2,3,4,5,6],sound:true,notifications:true,intervalSeconds:5,reminderSeconds:60};
 try{
  assert.equal((await request('/endpoints/approve',{url},false,false)).status,401);
  assert.equal((await request('/endpoints/approve',{url})).status,403);
  for(const forbidden of ['http://127.0.0.1/status','http://169.254.169.254/status','https://*.internal/status','https://u:p@session.internal/status'])assert.equal((await request('/endpoints/approve',{url:forbidden},true)).status,400);
  assert.equal((await request('/test',{...raw,approvedEndpoints:[url],approved:true})).status,400);assert.equal(networkCalls,0,'approval cannot be supplied by the client');
  const response=await request('/endpoints/approve',{url,actorId:'forged'},true);assert.equal(response.status,200);const approval=await response.json();assert.equal(approval.actorId,'local-superadmin');
  assert.equal((await request('/test',raw)).status,200);assert.equal(networkCalls,1);
  for(const other of ['https://session.internal/other','https://session.internal:8443/status','http://session.internal/status'])assert.equal((await request('/test',{...raw,url:other})).status,400);
  assert.equal((await request('',raw)).status,201);
  const restarted=new ServiceMonitor(file,metrics.fetchServiceMetric);assert.equal((await restarted.test(raw)).value,.5);await restarted.stop();
  assert.equal(monitor.snapshot().approvedEndpoints,undefined);assert.equal(monitor.snapshot(true).approvedEndpoints.length,1);
  assert.equal((await request('/endpoints/revoke',{url,revision:'stale'},true)).status,409);
  assert.equal((await request('/endpoints/revoke',{url,revision:approval.revision})).status,403);
  assert.equal((await request('/endpoints/revoke',{url,revision:approval.revision},true)).status,204);
  assert.equal((await request('/test',raw)).status,400);assert.equal(monitor.snapshot(true).approvedEndpoints.length,0);
  const revokedRestart=new ServiceMonitor(file,metrics.fetchServiceMetric);await assert.rejects(revokedRestart.test(raw),/not approved/);await revokedRestart.stop();
  let finishProbe,probeStarted;const started=new Promise(resolve=>probeStarted=resolve);
  const race=new ServiceMonitor(path.join(dir,'race.json'),async()=>{probeStarted();return new Promise(resolve=>finishProbe=resolve);});
  const raceApproval=await race.approveEndpoint(url,'local-superadmin');await race.save(raw);const checking=race.tick();await started;await race.revokeEndpoint(url,raceApproval.revision,'local-superadmin');finishProbe(1);await checking;
  assert.equal(race.snapshot().services[0].status,'unavailable','revocation wins against an in-flight healthy response');await race.stop();
  assert.equal(process.env.SERVICE_MONITOR_ALLOWED_HOSTS,'','no environment changes');
 }finally{await new Promise(resolve=>server.close(resolve));await monitor.stop();await fs.rm(dir,{recursive:true,force:true});if(previous===undefined)delete process.env.SERVICE_MONITOR_ALLOWED_HOSTS;else process.env.SERVICE_MONITOR_ALLOWED_HOSTS=previous;}
 console.log('Passed: in-portal exact URL approval, super-admin enforcement, blocked destinations, persisted approvals, probe TLS, no env edits, path/port/scheme isolation and revocation.');
})().catch(e=>{console.error(e);process.exitCode=1});
