const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {sessionProbe,translationSettings,defaultStateTranslations}=load('backend/server/src/lib/serviceSessions.ts');
 const {ServiceMonitor}=load('backend/server/src/lib/serviceMonitor.ts');
 const {serviceAlertKind}=load('frontend/client/src/lib/serviceAlertPolicy.ts');
 const original=process.env.SERVICE_MONITOR_ALLOWED_HOSTS;process.env.SERVICE_MONITOR_ALLOWED_HOSTS='session.internal';
 let rows=[['Client','EFGEXE','ATRLON',1],['2','InBoundRouterDMAROR','DMAROR',2],['1','InBoundRouterBrokergeROR','BrokerageROR',2],['4','InBoundRouterSSnCROR','SSnCROR',2],['3','InBoundRouterCareROR','CareROR',2]].map(([key,sender,target,type])=>({key,sender,target,type,state:4,inSeqNum:2416,outSeqNum:8594,isSessionTime:true,isUsingSchedule:true}));
 const mappings={...defaultStateTranslations,'4':{label:'Logged on',status:'connected'}},types={'1':'Client session','2':'Router session'};
 assert.equal(sessionProbe(JSON.stringify(rows),{}).status,'unavailable','state 4 must not be silently classified');
 const parsed=sessionProbe(JSON.stringify(rows),{},mappings,types);assert.equal(parsed.status,'connected');assert.equal(parsed.sessions.length,5);assert.equal(parsed.sessions[0].name,'EFGEXE → ATRLON');assert.equal(parsed.sessions[0].stateLabel,'Logged on');assert.equal(parsed.sessions[0].typeLabel,'Client session');
 assert.throws(()=>translationSettings({'4':{label:'Connected',status:'anything'}},{}));assert.throws(()=>translationSettings({},JSON.parse('{"__proto__":"bad"}')));assert.throws(()=>sessionProbe(JSON.stringify([...rows,rows[0]]),{},mappings,types),/Duplicate/);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'individual-sessions-'));let now=Date.parse('2026-11-15T09:00:00Z');
 const monitor=new ServiceMonitor(path.join(dir,'state.json'),async config=>sessionProbe(JSON.stringify(rows),config.selectors,config.stateMappings,config.typeMappings),()=>now);
 const config={sourceType:'session-json',name:'ROR API',category:'Routers',url:'https://session.internal/status',metric:'',selectors:{},stateMappings:mappings,typeMappings:types,tokenEnv:'',intervalSeconds:5,reminderSeconds:60,enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'UTC',days:[0,1,2,3,4,5,6],sound:true,notifications:true};
 try{
  let saved=await monitor.save(config);await monitor.tick();let snapshot=monitor.snapshot();assert.equal(snapshot.services.length,5);assert(snapshot.services.every(service=>service.status==='connected'&&service.value===4&&!service.incidentId));assert(snapshot.services.every(service=>!service.sessions&&!service.url),'viewer rows cannot repeat sibling arrays or expose endpoint');assert.equal(monitor.snapshot(true).services.length,1);assert.equal(monitor.snapshot(true).services[0].sessions.length,5);
  const first=snapshot.services[0];const events=snapshot.events.length;
  rows.reverse();now+=5000;await monitor.tick();snapshot=monitor.snapshot();assert.equal(snapshot.events.length,events);assert.equal(snapshot.services.find(item=>item.name===first.name).id,first.id);assert.equal(snapshot.services.find(item=>item.name===first.name).sinceUtc,first.sinceUtc);
  rows[0]={...rows[0],state:0};now+=5000;await monitor.tick();snapshot=monitor.snapshot();let bad=snapshot.services.find(service=>service.status==='disconnected');assert(bad?.incidentId);assert.equal(snapshot.services.filter(service=>service.incidentId).length,1);assert.equal(serviceAlertKind(bad,undefined,undefined,now),'incident');
  rows[0]={...rows[0],isSessionTime:false};now+=5000;await monitor.tick();bad=monitor.snapshot().services.find(item=>item.id===bad.id);assert.equal(bad.status,'inactive');assert.equal(bad.incidentId,null);assert.equal(serviceAlertKind(bad,'disconnected',undefined,now),null);
  const gone=rows.pop();now+=5000;await monitor.tick();snapshot=monitor.snapshot();assert.equal(snapshot.services.length,5);assert(snapshot.services.find(item=>item.sender===gone.sender).error.includes('missing'));
  saved=await monitor.save({...saved,enabled:false},saved.id);assert.equal(monitor.snapshot().services.length,5);assert(monitor.snapshot().services.every(item=>item.status==='paused'&&!item.incidentId));
  saved=await monitor.save({...saved,enabled:true},saved.id);await monitor.tick();
  await monitor.save({...config,name:'Second API',selectors:{sender:rows[1].sender}});await monitor.tick();const sameName=monitor.snapshot().services.filter(item=>item.name===`${rows[1].sender} → ${rows[1].target}`);assert.equal(sameName.length,2);assert.notEqual(sameName[0].id,sameName[1].id);
  const restarted=new ServiceMonitor(path.join(dir,'state.json'),async()=>1,()=>now);assert.equal(restarted.snapshot().services.length,6);await restarted.stop();
 }finally{await monitor.stop();await fs.rm(dir,{recursive:true,force:true});if(original===undefined)delete process.env.SERVICE_MONITOR_ALLOWED_HOSTS;else process.env.SERVICE_MONITOR_ALLOWED_HOSTS=original;}
 console.log('Passed: supplied five-session shape, custom state 4/type labels, per-session identity/alerts/history, no inactive alerts, missing-row detection, bounded payload and restart persistence.');
})().catch(error=>{console.error(error);process.exitCode=1});
