const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {sessionJsonValue:parse}=load('server/src/lib/serviceMetrics.ts');
 const sample={key:'Market',sender:'208',target:'ADX',inSeqNum:1,outSeqNum:1,isSessionTime:false,isUsingSchedule:true,state:0,type:1};
 const value=(rows,selectors={})=>parse(JSON.stringify(rows),selectors);
 for(const state of [0,.5,1,99])assert.equal(value([{...sample,state}]),null);
 for(const state of [0,.5,1])assert.equal(value([{...sample,isSessionTime:true,state}]),state);
 assert.equal(value([sample,{...sample,isSessionTime:true,state:1}]),1);
 assert.equal(value([{...sample,isSessionTime:true,state:.5},{...sample,isSessionTime:true,state:1}]),.5);
 assert.equal(value([{...sample,isSessionTime:true,state:.5},{...sample,isSessionTime:true,state:0}]),0);
 assert.equal(value([{...sample,isSessionTime:true,state:0},{...sample,target:'OTHER',state:1,isSessionTime:true}],{target:'OTHER'}),1);
 for(const rows of [[],{},[null],[{...sample,isSessionTime:'false'}],[{...sample,isSessionTime:true,state:'0'}],[{...sample,isSessionTime:true,state:2}]])assert.throws(()=>value(rows));
 assert.throws(()=>value([sample],{sender:'missing'}));assert.throws(()=>parse('not json',{}));
 const previous=process.env.SERVICE_MONITOR_ALLOWED_HOSTS;process.env.SERVICE_MONITOR_ALLOWED_HOSTS='session.internal';
 const {ServiceMonitor,serviceConfig}=load('server/src/lib/serviceMonitor.ts');
 const config={sourceType:'session-json',name:'ADX sessions',category:'Markets',url:'https://session.internal/status',metric:'',selectors:{key:'Market',sender:'208',target:'ADX'},tokenEnv:'',intervalSeconds:10,reminderSeconds:60,enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'UTC',days:[0,1,2,3,4,5,6],sound:true,notifications:true};
 assert.equal(serviceConfig(config).sourceType,'session-json');assert.throws(()=>serviceConfig({...config,selectors:{state:'0'}}));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'session-json-'));let row=sample,now=Date.parse('2026-11-15T10:00:00Z'),calls=0;
 const monitor=new ServiceMonitor(path.join(dir,'state.json'),async cfg=>{calls++;return value([row],cfg.selectors)},()=>now);
 try{
  await monitor.save(config);await monitor.tick();let current=monitor.snapshot().services[0];assert.equal(current.status,'inactive');assert.equal(current.incidentId,null);assert.equal(current.value,null);assert(current.successfulAtUtc);
  now+=1000;await monitor.tick();assert.equal(calls,1,'outside-session checks still respect refresh interval');
  for(const state of [0,.5,1]){now+=10000;row={...sample,isSessionTime:true,state};await monitor.tick();current=monitor.snapshot().services[0];assert.equal(current.status,state===0?'disconnected':state===.5?'reconnecting':'connected');assert.equal(Boolean(current.incidentId),state!==1);}
  now+=10000;row=sample;await monitor.tick();current=monitor.snapshot().services[0];assert.equal(current.status,'inactive');assert.equal(current.incidentId,null);assert.equal(current.ack,null);
  assert.equal((await monitor.test(config)).status,'inactive');
 }finally{await monitor.stop();await fs.rm(dir,{recursive:true,force:true});if(previous===undefined)delete process.env.SERVICE_MONITOR_ALLOWED_HOSTS;else process.env.SERVICE_MONITOR_ALLOWED_HOSTS=previous;}
 console.log('Passed: session JSON truth table, aggregate active sessions, exact selectors, malformed data, inactive polling, incident lifecycle and endpoint test.');
})().catch(error=>{console.error(error);process.exitCode=1});
