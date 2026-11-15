import { privateDataFile } from './jsonBackup';
import {translationSettings,type StateTranslations,type SessionObservation} from './serviceSessions';
import { createHash,randomUUID } from 'crypto';
import { JsonFileStore } from './jsonFile';
import { AppError, badRequest, notFound } from './errors';
import { approvedMetricsUrl, fetchServiceMetric } from './serviceMetrics';
export type ServiceStatus='connected'|'reconnecting'|'disconnected'|'unavailable'|'inactive'|'paused'|'checking';
export interface ServiceConfig {
  stateMappings?:StateTranslations;typeMappings?:Record<string,string>;
  sourceType?:'prometheus'|'session-json'|'auto';
  id:string;revision:number;name:string;category:string;url:string;metric:string;selectors:Record<string,string>;tokenEnv:string;
  intervalSeconds:number;reminderSeconds:number;enabled:boolean;allDay:boolean;from:string;to:string;timeZone:string;days:number[];sound:boolean;notifications:boolean;
}
interface Ack {userId:string;displayName:string;atUtc:string}
export type SessionRuntime=SessionObservation & {id:string;value:number|null;checkedAtUtc:string|null;successfulAtUtc:string|null;sinceUtc:string;incidentId:string|null;ack:Ack|null};
export interface ServiceRuntime {sessions?:SessionRuntime[];status:ServiceStatus;value:number|null;checkedAtUtc:string|null;successfulAtUtc:string|null;sinceUtc:string;incidentId:string|null;ack:Ack|null;error:string|null}
export interface ServiceEvent {id:string;serviceId:string;serviceName:string;category:string;atUtc:string;status:ServiceStatus;previous:ServiceStatus;incidentId:string|null;ack:Ack|null}
export interface EndpointApproval {url:string;actorId:string;atUtc:string;revision:string}
type SnapshotService=Partial<ServiceConfig>&ServiceRuntime&Omit<Partial<SessionObservation>,'status'>&{id:string;name:string;category:string;history:ServiceEvent[];parentServiceId?:string;apiName?:string};
interface State {approvedEndpoints?:EndpointApproval[];version:1;services:ServiceConfig[];runtime:Record<string,ServiceRuntime>;events:ServiceEvent[]}
export function serviceConfig(raw:unknown, previous?:ServiceConfig, checkApproval = true,approvedEndpoints:readonly string[]=[]):ServiceConfig {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('Service configuration must be an object.');
  const r=raw as Record<string,unknown>;
  const text=(key:string,max:number)=>{if(typeof r[key]!=='string'||String(r[key]).length>max)throw badRequest(`Invalid ${key}.`);return String(r[key]).trim();};
  const name=text('name',100),category=text('category',60)||'General',url=text('url',1000),metric=text('metric',200),tokenEnv=text('tokenEnv',100),from=text('from',5),to=text('to',5),timeZone=text('timeZone',100);
  const sourceType=r.sourceType??'prometheus';
  if(sourceType!=='prometheus'&&sourceType!=='session-json'&&sourceType!=='auto')throw badRequest('Choose a supported endpoint format.');
  if(!name)throw badRequest('Enter a service name.');
  if(sourceType==='prometheus'&&!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(metric))throw badRequest('Enter a valid Prometheus metric name, or choose Auto-detect / Session JSON API.');
  approvedMetricsUrl(url,checkApproval,approvedEndpoints);
  if(tokenEnv&&!/^SERVICE_MONITOR_TOKEN_[A-Z0-9_]+$/.test(tokenEnv))throw badRequest('Credential reference must start SERVICE_MONITOR_TOKEN_ and contain uppercase letters, numbers or underscores.');
  if(tokenEnv&&new URL(url).protocol!=='https:')throw badRequest('Bearer credentials require HTTPS.');
  try{new Intl.DateTimeFormat('en-US',{timeZone}).format();}catch{throw badRequest('Choose a valid IANA time zone.');}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(from)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(to)||(!r.allDay&&from===to))throw badRequest('Choose valid, different monitoring start/end times or enable 24/7.');
  for(const key of ['enabled','allDay','sound','notifications'])if(typeof r[key]!=='boolean')throw badRequest(`Invalid ${key}.`);
  const integer=(key:string,min:number,max:number)=>{const n=r[key];if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw badRequest(`${key} must be ${min}–${max}.`);return n;};
  if(!Array.isArray(r.days)||!r.days.length||r.days.some(n=>!Number.isInteger(n)||n<0||n>6)||new Set(r.days).size!==r.days.length)throw badRequest('Choose at least one valid monitoring day.');
  if(!r.selectors||typeof r.selectors!=='object'||Array.isArray(r.selectors)||Object.keys(r.selectors).length>12||Object.entries(r.selectors).some(([key,value])=>!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)||typeof value!=='string'||value.length>200))throw badRequest('Metric labels must be a JSON object of label names and text values.');
  if(sourceType==='session-json'&&Object.keys(r.selectors).some(key=>!['key','sender','target'].includes(key)))throw badRequest('Session selectors support key, sender and target only.');
  const translations=translationSettings(r.stateMappings,r.typeMappings);
  return {...translations,sourceType,id:previous?.id??randomUUID(),revision:(previous?.revision??0)+1,name,category,url,metric,tokenEnv,from,to,timeZone,intervalSeconds:integer('intervalSeconds',5,3600),reminderSeconds:integer('reminderSeconds',15,3600),enabled:r.enabled as boolean,allDay:r.allDay as boolean,sound:r.sound as boolean,notifications:r.notifications as boolean,days:r.days as number[],selectors:r.selectors as Record<string,string>};
}
export function withinServiceHours(config:ServiceConfig, now:number):boolean {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:config.timeZone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const get=(key:string)=>parts.find(p=>p.type===key)?.value??'';
  let day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(get('weekday'));
  const clock=`${get('hour')}:${get('minute')}`;
  if(config.allDay)return config.days.includes(day);
  if(config.from<config.to)return config.days.includes(day)&&clock>=config.from&&clock<config.to;
  if(clock<config.to)day=(day+6)%7;
  return config.days.includes(day)&&(clock>=config.from||clock<config.to);
}
function parseState(raw:unknown):State {
  const state=raw as State;
  if(!state||state.version!==1||!Array.isArray(state.services)||state.services.length>100||!state.runtime||typeof state.runtime!=='object'||!Array.isArray(state.events))throw new Error('Invalid service monitoring state.');
  if(state.approvedEndpoints!==undefined&&(!Array.isArray(state.approvedEndpoints)||state.approvedEndpoints.length>100||state.approvedEndpoints.some(item=>!item||typeof item.url!=='string'||typeof item.actorId!=='string'||typeof item.revision!=='string'||!Number.isFinite(Date.parse(item.atUtc)))))throw new Error('Invalid endpoint approvals.');
  for(const item of state.approvedEndpoints??[])if(approvedMetricsUrl(item.url,false).href!==item.url)throw new Error('Invalid approved endpoint.');
  if(new Set((state.approvedEndpoints??[]).map(item=>item.url)).size!==(state.approvedEndpoints??[]).length)throw new Error('Duplicate endpoint approvals.');
  for(const item of state.services){
    if(!/^[a-f0-9-]{36}$/i.test(item.id)||!Number.isInteger(item.revision)||item.revision<1)throw new Error('Invalid saved service configuration.');
    serviceConfig(item,item,false);
  }
  const statuses=['checking','connected','reconnecting','disconnected','unavailable','inactive','paused'];
  for(const [id,item] of Object.entries(state.runtime))if(!state.services.some(s=>s.id===id)||!item||!statuses.includes(item.status)||![null,0,0.5,1].includes(item.value)||!Number.isFinite(Date.parse(item.sinceUtc))||[item.checkedAtUtc,item.successfulAtUtc].some(time=>time!==null&&!Number.isFinite(Date.parse(time))))throw new Error('Invalid saved service state.');
  for(const runtime of Object.values(state.runtime))if(runtime.sessions!==undefined&&(!Array.isArray(runtime.sessions)||runtime.sessions.length>500||runtime.sessions.some(item=>!item||typeof item.id!=='string'||typeof item.name!=='string'||typeof item.isSessionTime!=='boolean'||!statuses.includes(item.status)||!Number.isFinite(Date.parse(item.sinceUtc)))))throw new Error('Invalid saved session state.');
  for(const [id,runtime] of Object.entries(state.runtime)){
    const ids=new Set<string>();
    for(const session of runtime.sessions??[]){
      const expected=`${id}:session:${createHash('sha256').update(JSON.stringify([session.key,session.sender,session.target])).digest('hex').slice(0,32)}`;
      const validNumber=(value:unknown)=>value===null||(typeof value==='number'&&Number.isFinite(value));
      if(session.id!==expected||ids.has(session.id)||[session.key,session.sender,session.target].some(value=>typeof value!=='string'||!value.trim()||value.length>200)||[session.state,session.type,session.value,session.inSeqNum,session.outSeqNum].some(value=>!validNumber(value))||session.value!==session.state||typeof session.stateLabel!=='string'||session.stateLabel.length>120||typeof session.typeLabel!=='string'||session.typeLabel.length>120||![null,true,false].includes(session.isUsingSchedule)||[session.checkedAtUtc,session.successfulAtUtc].some(value=>value!==null&&!Number.isFinite(Date.parse(value))))throw new Error('Invalid saved session observation.');
      ids.add(session.id);
    }
  }
  if(Object.values(state.runtime).reduce((total,runtime)=>total+(runtime.sessions?.length??0),0)>4000)throw new Error('Saved session limit exceeded.');
  if(state.events.length>2000||state.events.some(item=>!item||!statuses.includes(item.status)||!Number.isFinite(Date.parse(item.atUtc))))throw new Error('Invalid saved service history.');
  if(new Set(state.services.map(s=>s.id)).size!==state.services.length)throw new Error('Duplicate service IDs.');
  return state;
}
const empty=():State=>({version:1,services:[],runtime:{},events:[]});
export class ServiceMonitor {
  private running=new Set<string>();
  private jobs=new Set<Promise<void>>();
  private timer:NodeJS.Timeout|null=null;
  private stopped=false;
  private testing=0;
  private saveErrors=new Set<string>();
  private retryAt=new Map<string,number>();
  private store:JsonFileStore<State>;
  constructor(file:string,private readonly fetchMetric=fetchServiceMetric,private readonly now=Date.now, write?:(file:string,snapshot:string)=>Promise<void>){this.store=new JsonFileStore(file,empty,parseState,write);}
  private approvedEndpoints(){return this.store.read(state=>(state.approvedEndpoints??[]).map(item=>item.url));}
  async approveEndpoint(url:unknown,actorId:string):Promise<EndpointApproval>{
    if(typeof url!=='string'||url.length>1000)throw badRequest('Provide an endpoint URL.');
    const normalized=approvedMetricsUrl(url,false).href;
    const approval=await this.store.update(state=>{
      state.approvedEndpoints??=[];const existing=state.approvedEndpoints.find(item=>item.url===normalized);if(existing)return existing;
      if(state.approvedEndpoints.length>=100)throw badRequest('A maximum of 100 portal endpoint approvals is supported.');
      const next={url:normalized,actorId,atUtc:new Date(this.now()).toISOString(),revision:randomUUID()};state.approvedEndpoints.push(next);return next;
    });
    console.info(JSON.stringify({event:'service_endpoint_approved',actorId,host:new URL(normalized).host}));return approval;
  }
  async revokeEndpoint(url:unknown,revision:unknown,actorId:string):Promise<void>{
    if(typeof url!=='string'||typeof revision!=='string')throw badRequest('Provide the endpoint and current approval revision.');
    const normalized=approvedMetricsUrl(url,false).href;
    await this.store.update(state=>{
      const approval=state.approvedEndpoints?.find(item=>item.url===normalized);if(!approval)throw notFound('Endpoint approval no longer exists.');
      if(approval.revision!==revision)throw new AppError(409,'Endpoint approval changed. Refresh before revoking.');
      state.approvedEndpoints=state.approvedEndpoints!.filter(item=>item!==approval);
      for(const service of state.services.filter(item=>new URL(item.url).href===normalized))state.runtime[service.id]={...this.initial(),status:'unavailable',error:'Endpoint approval was revoked.'};
    });
    console.info(JSON.stringify({event:'service_endpoint_revoked',actorId,host:new URL(normalized).host}));
  }
  async save(raw:unknown,id?:string):Promise<ServiceConfig>{
    return this.store.update(state=>{
      const previous=id?state.services.find(item=>item.id===id):undefined;
      if(id&&!previous)throw notFound('Service no longer exists.');
      if(previous&&(raw as {revision?:unknown})?.revision!==previous.revision)throw new AppError(409,'Service changed. Reload it before saving.');
      if(!previous&&state.services.length>=100)throw badRequest('A maximum of 100 services is supported.');
      const config=serviceConfig(raw,previous,true,(state.approvedEndpoints??[]).map(item=>item.url));
      if(state.services.some(item=>item.id!==config.id&&item.name.toLowerCase()===config.name.toLowerCase()))throw badRequest('Choose a unique service name.');
      if(previous)state.services[state.services.findIndex(item=>item.id===id)]=config;else state.services.push(config);
      const prior=state.runtime[config.id];
      const sameScope=previous&&previous.url===config.url&&JSON.stringify(previous.selectors)===JSON.stringify(config.selectors);
      const sinceUtc=new Date(this.now()).toISOString();
      const sessions=sameScope?prior?.sessions?.map(session=>({...session,status:(config.enabled?'checking':'paused') as ServiceStatus,incidentId:null,ack:null,error:null,sinceUtc})):undefined;
      state.runtime[config.id]={sessions,status:config.enabled?'checking':'paused',value:null,checkedAtUtc:null,successfulAtUtc:null,sinceUtc,incidentId:null,ack:null,error:null};
      return config;
    });
  }
  async remove(id:string,revision:number):Promise<void>{await this.store.update(state=>{const config=state.services.find(item=>item.id===id);if(!config)throw notFound('Service no longer exists.');if(config.revision!==revision)throw new AppError(409,'Service changed. Reload before deleting.');state.services=state.services.filter(item=>item.id!==id);delete state.runtime[id];});}
  snapshot(manage=false){
    return this.store.read(state=>{
      for(const id of this.saveErrors)if(!state.services.some(service=>service.id===id))this.saveErrors.delete(id);
      const services=state.services.flatMap<SnapshotService>(config=>{
        const runtime=state.runtime[config.id]??this.initial();
        const inactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
        const saveFailed=this.saveErrors.has(config.id);
        const overdue=!inactive&&runtime.checkedAtUtc&&(this.now()-Date.parse(runtime.checkedAtUtc)>Math.max(config.intervalSeconds*2,15)*1000||Date.parse(runtime.checkedAtUtc)>this.now()+60000);
        const status=inactive??(overdue||saveFailed?'unavailable':runtime.status);
        const api:SnapshotService={...(manage?config:{id:config.id,name:config.name,category:config.category,intervalSeconds:config.intervalSeconds,reminderSeconds:config.reminderSeconds,enabled:config.enabled,allDay:config.allDay,from:config.from,to:config.to,timeZone:config.timeZone,days:config.days,sound:config.sound,notifications:config.notifications}),...runtime,status,error:saveFailed?'Monitoring state could not be saved. Contact support.':overdue?'Check overdue; displayed value is stale.':runtime.error,history:state.events.filter(e=>e.serviceId===config.id).slice(-10)};
        if(!manage&&runtime.sessions?.length){const base={...api};delete base.sessions;return runtime.sessions.map(session=>({...base,...session,parentServiceId:config.id,apiName:config.name,status:(inactive??(overdue||saveFailed?'unavailable':session.status)) as ServiceStatus,error:saveFailed||overdue?api.error:session.error,history:state.events.filter(event=>event.serviceId===session.id).slice(-10)}));}
        return [api];
      });
      return {...(manage?{approvedEndpoints:state.approvedEndpoints??[]} : {}),monitorError:this.saveErrors.size?'Some service checks could not save state. Contact application support.':null,services,events:state.events.slice(-200).reverse(),categories:[...new Set(state.services.map(s=>s.category))].sort(),lastUpdatedUtc:new Date(this.now()).toISOString()};
    });
  }
  private initial():ServiceRuntime{return {status:'checking',value:null,checkedAtUtc:null,successfulAtUtc:null,sinceUtc:new Date(this.now()).toISOString(),incidentId:null,ack:null,error:null};}
  async acknowledge(id:string,incidentId:string,actor:{userId:string;displayName:string}):Promise<void>{
    await this.store.update(state=>{
      const runtime=state.runtime[id]??Object.values(state.runtime).flatMap(runtime=>runtime.sessions??[]).find(session=>session.id===id);if(!runtime||runtime.incidentId!==incidentId||!['disconnected','unavailable','reconnecting'].includes(runtime.status))throw new AppError(409,'This incident changed or recovered. Refresh the dashboard.');
      if(!runtime.ack){runtime.ack={...actor,atUtc:new Date(this.now()).toISOString()};for(const event of state.events)if(event.incidentId===incidentId)event.ack=runtime.ack;}
    });
  }
  async test(raw:unknown){
    const config=serviceConfig(raw,undefined,true,this.approvedEndpoints());
    if(this.testing>=2)throw new AppError(429,'Two endpoint tests are already running. Try again shortly.');
    this.testing++;
    try{const result=await this.fetchMetric({...config,approvedEndpoints:this.approvedEndpoints(),includeSessions:true});return typeof result==='object'&&result!==null?result:{value:result,status:result===null?'inactive':result===1?'connected':result===0?'disconnected':'reconnecting'};}
    catch(error){if(error instanceof AppError&&error.status===422)throw error;throw new AppError(422,'Endpoint check failed: verify approved host, connectivity, TLS, credential reference and endpoint format and session/metric selectors.');}
    finally{this.testing--;}
  }
  private async check(config:ServiceConfig):Promise<void>{
    const inactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
    let value:number|null=null,status:ServiceStatus=inactive??'unavailable',error:string|null=null,observations:SessionObservation[]|undefined;
    if(!inactive){try{const result=await this.fetchMetric({...config,approvedEndpoints:this.approvedEndpoints(),includeSessions:true});if(typeof result==='object'&&result!==null){value=result.value;status=result.status;observations=result.sessions;}else{value=result;status=value===null?'inactive':value===1?'connected':value===0?'disconnected':'reconnecting';}}catch{error='Endpoint check failed or selected data is missing, ambiguous or invalid.';}}
    await this.store.update(state=>{
      if(state.services.find(item=>item.id===config.id)?.revision!==config.revision)return;
      const previous=state.runtime[config.id]??this.initial(),at=new Date(this.now()).toISOString();
      // Revocation must also win against a probe already in flight.
      if(!inactive){try{approvedMetricsUrl(config.url,true,(state.approvedEndpoints??[]).map(item=>item.url));}catch{status='unavailable';value=null;error='Endpoint approval is required in Manage Services.';}}
      // A window may have ended while the HTTP request was in flight.
      if(!config.enabled||!withinServiceHours(config,this.now())){status=config.enabled?'inactive':'paused';value=null;error=null;}
      let sessions:SessionRuntime[]|undefined;
      if(observations||previous.sessions){
        const prior=new Map((previous.sessions??[]).map(item=>[item.id,item]));
        const current=(observations??[]).map(item=>({...item,id:`${config.id}:session:${createHash('sha256').update(JSON.stringify([item.key,item.sender,item.target])).digest('hex').slice(0,32)}`}));
        const seen=new Set(current.map(item=>item.id));
        for(const old of previous.sessions??[])if(!seen.has(old.id))current.push({...old,status:'unavailable',error:'Session missing from the latest API response.'});
        if(current.length>500||Object.entries(state.runtime).filter(([id])=>id!==config.id).reduce((total,[,runtime])=>total+(runtime.sessions?.length??0),0)+current.length>4000)throw new AppError(422,'Session monitoring limit exceeded; narrow the configured selectors.');
        sessions=current.map(item=>{
          const old=prior.get(item.id),localInactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
          const sessionStatus=localInactive??(error?'unavailable':item.status);
          const changed=sessionStatus!==old?.status,unhealthy=['disconnected','reconnecting','unavailable'].includes(sessionStatus);
          const incidentId=unhealthy?(changed?randomUUID():old?.incidentId??randomUUID()):null;
          const next={...item,status:sessionStatus,error:localInactive?null:error??item.error,value:item.state,checkedAtUtc:inactive?old?.checkedAtUtc??null:at,successfulAtUtc:!inactive&&!error&&seen.has(item.id)?at:old?.successfulAtUtc??null,sinceUtc:changed?at:old!.sinceUtc,incidentId,ack:changed?null:old?.ack??null};
          if(changed)state.events.push({id:randomUUID(),serviceId:item.id,serviceName:item.name,category:config.category,atUtc:at,status:sessionStatus,previous:old?.status??'checking',incidentId,ack:null});
          return next;
        });
      }
      if(sessions?.length&&!inactive){status=(['disconnected','unavailable','reconnecting','connected','inactive','paused'] as const).find(candidate=>sessions.some(session=>session.status===candidate))!;value=status==='connected'?1:status==='disconnected'?0:status==='reconnecting'?.5:null;}
      const changed=status!==previous.status;
      const unhealthy=['disconnected','reconnecting','unavailable'].includes(status);
      const incidentId=unhealthy?(changed?randomUUID():previous.incidentId??randomUUID()):null;
      state.runtime[config.id]={sessions,status,value,checkedAtUtc:inactive?previous.checkedAtUtc:at,successfulAtUtc:!inactive&&error===null?at:previous.successfulAtUtc,sinceUtc:changed?at:previous.sinceUtc,incidentId,ack:changed?null:previous.ack,error};
      if(changed&&!sessions){state.events.push({id:randomUUID(),serviceId:config.id,serviceName:config.name,category:config.category,atUtc:at,status,previous:previous.status,incidentId,ack:null});state.events=state.events.slice(-2000);}
      state.events=state.events.slice(-2000);
    });
  }
  async tick():Promise<void>{
    if(this.stopped)return;
    const configs=this.store.read(state=>state.services.map(config=>({config,runtime:state.runtime[config.id]}))).sort((a,b)=>Date.parse(a.runtime?.checkedAtUtc??'1970-01-01')-Date.parse(b.runtime?.checkedAtUtc??'1970-01-01'));
    for(const {config,runtime} of configs){
      if(this.jobs.size>=4)break;if(this.running.has(config.id)||(this.retryAt.get(config.id)??0)>this.now())continue;
      const inactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
      if(inactive&&runtime?.status===inactive)continue;
      if(!inactive&&runtime?.checkedAtUtc&&this.now()>=Date.parse(runtime.checkedAtUtc)&&this.now()-Date.parse(runtime.checkedAtUtc)<config.intervalSeconds*1000&&(runtime.status!=='inactive'||config.sourceType!=='prometheus')&&runtime.status!=='paused')continue;
      this.running.add(config.id);
      const job=this.check(config).then(()=>{this.saveErrors.delete(config.id);this.retryAt.delete(config.id);}).catch(()=>{this.saveErrors.add(config.id);this.retryAt.set(config.id,this.now()+Math.max(15,config.intervalSeconds)*1000);console.warn('Service monitoring check/state save failed.');}).finally(()=>{this.running.delete(config.id);this.jobs.delete(job);});
      this.jobs.add(job);
    }
    await Promise.all([...this.jobs]);
  }
  start(){if(this.timer)return;this.stopped=false;void this.tick();this.timer=setInterval(()=>void this.tick(),1000);this.timer.unref();}
  async stop(){this.stopped=true;if(this.timer)clearInterval(this.timer);this.timer=null;await Promise.allSettled([...this.jobs]);await this.store.flush().catch(error=>{if(!(error instanceof AppError))throw error;});}
}
let monitor:ServiceMonitor|undefined;
export function getServiceMonitor():ServiceMonitor {
  if(!monitor){const file=privateDataFile(process.env.SERVICE_MONITOR_STATE_FILE, 'service-monitor.json');monitor=new ServiceMonitor(file);}
  return monitor;
}
export function startServiceMonitor(){try{getServiceMonitor().start();}catch{console.warn('Service monitoring state is unavailable. Repair its private state file.');}}
export async function stopServiceMonitor(){await monitor?.stop();}
