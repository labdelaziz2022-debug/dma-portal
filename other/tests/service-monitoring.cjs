const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const before=process.env.SERVICE_MONITOR_ALLOWED_HOSTS;process.env.SERVICE_MONITOR_ALLOWED_HOSTS='fds.internal,blp.internal,router.internal,127.0.0.1,169.254.169.254';
 const {serviceAlertKind}=load('frontend/client/src/lib/serviceAlertPolicy.ts');
 const incident={status:'disconnected',incidentId:'incident-1',ack:null,reminderSeconds:60};
 assert.equal(serviceAlertKind(incident,undefined,undefined,0),'incident','first observation has no grace delay');
 assert.equal(serviceAlertKind(incident,'disconnected',1000,60999),null);
 assert.equal(serviceAlertKind(incident,'disconnected',1000,61000),'incident');
 assert.equal(serviceAlertKind({...incident,ack:{userId:'operator'}},'disconnected',1000,100000),null);
 assert.equal(serviceAlertKind({...incident,status:'connected',incidentId:null},'disconnected',1000,100000),'recovery');
 assert.equal(serviceAlertKind({...incident,status:'connected',incidentId:null},'connected',1000,100000),null);
 for(const status of ['paused','inactive','checking'])assert.equal(serviceAlertKind({...incident,status},'disconnected',undefined,100000),null);
 const metrics=load('backend/server/src/lib/serviceMetrics.ts');
 assert.equal(metrics.metricValue('# HELP X status\nX 0.5\nhttp_count 10','X',{}),.5);
 assert.equal(metrics.metricValue('X{instance="a",route="one"} 1\nX{instance="b"} 0','X',{instance:'a'}),1);
 assert.equal(metrics.metricValue('X{note="a\\"b"} 1','X',{note:'a"b'}),1);
 assert.throws(()=>metrics.metricValue('X 1\nX 0','X',{}));assert.throws(()=>metrics.metricValue('X NaN','X',{}));assert.throws(()=>metrics.metricValue('X 0x0','X',{}));assert.throws(()=>metrics.metricValue('Y 1','X',{}));
 assert.throws(()=>metrics.approvedMetricsUrl('http://evil.internal/metrics'));assert.throws(()=>metrics.approvedMetricsUrl('http://127.0.0.1/metrics'));assert.throws(()=>metrics.approvedMetricsUrl('http://169.254.169.254/metrics'));assert.throws(()=>metrics.approvedMetricsUrl('https://u:p@fds.internal/metrics'));assert.throws(()=>metrics.approvedMetricsUrl('https://fds.internal/metrics?token=x'));assert.throws(()=>metrics.approvedMetricsUrl('file:///metrics'));
 for(const ip of ['127.0.0.1','0.0.0.0','169.254.169.254','::1','0:0:0:0:0:0:0:1','::ffff:127.0.0.1','::ffff:7f00:1','fe80::1','ff02::1','100.100.100.200'])assert(metrics.blockedAddress(ip),ip);
 assert(!metrics.blockedAddress('10.1.2.3'));assert(!metrics.blockedAddress('fd00::1'));
 const {ServiceMonitor,serviceConfig,withinServiceHours}=load('backend/server/src/lib/serviceMonitor.ts');
 const raw={name:'FDS Router',category:'Routers',url:'https://fds.internal/metrics',metric:'FDSInBoundRouter_ConnectionStatus',selectors:{},tokenEnv:'',intervalSeconds:10,reminderSeconds:60,enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'UTC',days:[0,1,2,3,4,5,6],sound:true,notifications:true};
 assert.throws(()=>serviceConfig({...raw,tokenEnv:'SQL_PASSWORD'}));assert.throws(()=>serviceConfig({...raw,url:'http://fds.internal/metrics',tokenEnv:'SERVICE_MONITOR_TOKEN_FDS'}));assert.throws(()=>serviceConfig({...raw,intervalSeconds:0}));assert.throws(()=>serviceConfig({...raw,timeZone:'Invalid/Zone'}));assert.throws(()=>serviceConfig({...raw,days:[]}));
 const overnight=serviceConfig({...raw,allDay:false,from:'23:00',to:'02:00',days:[1]});
 assert(withinServiceHours(overnight,Date.parse('2026-10-19T23:30:00Z')));assert(withinServiceHours(overnight,Date.parse('2026-10-20T01:30:00Z')));assert(!withinServiceHours(overnight,Date.parse('2026-10-20T02:00:00Z')));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'service-monitor-')),file=path.join(dir,'state.json');let now=Date.parse('2026-10-25T09:00:00Z'),value=1,fail=false,calls=0;
 const fetchMetric=async()=>{calls++;if(fail)throw Error('secret transport details');return value};
 const monitor=new ServiceMonitor(file,fetchMetric,()=>now);
 try{
  let saved=await monitor.save(raw);assert.equal(monitor.snapshot().services[0].url,undefined);assert.equal(monitor.snapshot(true).services[0].url,raw.url);assert.deepEqual(monitor.snapshot().categories,['Routers']);
  await monitor.tick();assert.equal(monitor.snapshot().services[0].status,'connected');assert.equal(calls,1);
  now+=10000;value=0;await monitor.tick();let service=monitor.snapshot().services[0];assert.equal(service.status,'disconnected');assert(service.incidentId,'first observed zero immediately opens an incident');const incident=service.incidentId;
  await monitor.acknowledge(saved.id,incident,{userId:'operator',displayName:'Operator'});assert.equal(monitor.snapshot().services[0].status,'disconnected');assert(monitor.snapshot().services[0].ack);
  const restored=new ServiceMonitor(file,fetchMetric,()=>now);assert(restored.snapshot().services[0].ack,'acknowledgement survives restart');await restored.stop();
  now+=10000;await monitor.tick();service=monitor.snapshot().services[0];assert.equal(service.incidentId,incident);assert(service.ack);
  now+=10000;value=.5;await monitor.tick();service=monitor.snapshot().services[0];assert.equal(service.status,'reconnecting');assert.equal(service.ack,null);assert.notEqual(service.incidentId,incident);
  await assert.rejects(monitor.acknowledge(saved.id,incident,{userId:'operator',displayName:'Operator'}),/changed or recovered/);
  now+=10000;fail=true;await monitor.tick();service=monitor.snapshot().services[0];assert.equal(service.status,'unavailable');assert.equal(service.value,null);assert(!JSON.stringify(service).includes('secret transport'));
  now+=10000;fail=false;value=1;await monitor.tick();assert.equal(monitor.snapshot().services[0].status,'connected');assert.equal(monitor.snapshot().services[0].incidentId,null);assert.equal(monitor.snapshot().events[0].previous,'unavailable');
  now+=31000;assert.equal(monitor.snapshot().services[0].status,'unavailable','overdue cached green is marked unavailable');
  saved=await monitor.save({...saved,category:'Trading routers'},saved.id);assert.deepEqual(monitor.snapshot().categories,['Trading routers']);
  await assert.rejects(monitor.save({...saved,revision:1},saved.id),/changed/);
  saved=await monitor.save({...saved,enabled:false},saved.id);const count=calls;await monitor.tick();assert.equal(calls,count);assert.equal(monitor.snapshot().services[0].status,'paused');
  await assert.rejects(monitor.remove(saved.id,1),/changed/);await monitor.remove(saved.id,saved.revision);assert.equal(monitor.snapshot().services.length,0);assert(monitor.snapshot().events.length>0,'history retained');
  await monitor.stop();
  // Persistence failure is visible immediately, without retaining a misleading green state.
  const json=load('backend/server/src/lib/jsonFile.ts');let writeFails=false;
  const disk=new ServiceMonitor(path.join(dir,'disk.json'),async()=>0,()=>now,async(file,snapshot)=>{if(writeFails)throw Error('private disk detail');await json.writeJsonFile(file,snapshot)});
  await disk.save(raw);writeFails=true;await disk.tick();assert(disk.snapshot().monitorError);assert.equal(disk.snapshot().services[0].status,'unavailable');assert(!JSON.stringify(disk.snapshot()).includes('private disk detail'));
  writeFails=false;now+=15000;await disk.tick();assert.equal(disk.snapshot().monitorError,null);assert.equal(disk.snapshot().services[0].status,'disconnected');await disk.stop();
  // A response from a prior configuration cannot overwrite a new configuration.
  let release;const delayed=new ServiceMonitor(path.join(dir,'delayed.json'),()=>new Promise(resolve=>{release=resolve}),()=>now);
  let config=await delayed.save(raw);const ticking=delayed.tick();await new Promise(resolve=>setImmediate(resolve));config=await delayed.save({...config,enabled:false},config.id);release(0);await ticking;assert.equal(delayed.snapshot().services[0].status,'paused');await delayed.stop();
  // Concurrency is bounded and unpolled services are preferred on the next tick.
  let active=0,maximum=0;const waiting=[];
  const bounded=new ServiceMonitor(path.join(dir,'bounded.json'),async()=>{active++;maximum=Math.max(maximum,active);await new Promise(resolve=>waiting.push(resolve));active--;return 1},()=>now);
  for(let i=0;i<6;i++)await bounded.save({...raw,name:'Router '+i});
  const tick=bounded.tick();await new Promise(resolve=>setImmediate(resolve));assert.equal(active,4);waiting.splice(0).forEach(resolve=>resolve());await tick;
  const next=bounded.tick();await new Promise(resolve=>setImmediate(resolve));assert.equal(active,2);waiting.splice(0).forEach(resolve=>resolve());await next;assert.equal(maximum,4);await bounded.stop();
 }finally{await monitor.stop();await fs.rm(dir,{recursive:true,force:true});if(before===undefined)delete process.env.SERVICE_MONITOR_ALLOWED_HOSTS;else process.env.SERVICE_MONITOR_ALLOWED_HOSTS=before;}
 console.log('Passed: strict Prometheus selection, SSRF guards, categories, immediate outage/reconnection/recovery, shared acknowledgement, stale checks, restart persistence, schedule boundaries, revisions and bounded polling.');
})().catch(error=>{console.error(error);process.exitCode=1});
