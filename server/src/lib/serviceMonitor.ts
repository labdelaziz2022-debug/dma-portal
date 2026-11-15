import { privateDataFile } from './jsonBackup';
import { randomUUID } from 'crypto';
import { JsonFileStore } from './jsonFile';
import { AppError, badRequest, notFound } from './errors';
import { approvedMetricsUrl, fetchServiceMetric } from './serviceMetrics';
export type ServiceStatus='connected'|'reconnecting'|'disconnected'|'unavailable'|'inactive'|'paused'|'checking';
export interface ServiceConfig {
  sourceType?:'prometheus'|'session-json'|'auto';
  id:string;revision:number;name:string;category:string;url:string;metric:string;selectors:Record<string,string>;tokenEnv:string;
  intervalSeconds:number;reminderSeconds:number;enabled:boolean;allDay:boolean;from:string;to:string;timeZone:string;days:number[];sound:boolean;notifications:boolean;
}
interface Ack {userId:string;displayName:string;atUtc:string}
export interface ServiceRuntime {status:ServiceStatus;value:number|null;checkedAtUtc:string|null;successfulAtUtc:string|null;sinceUtc:string;incidentId:string|null;ack:Ack|null;error:string|null}
export interface ServiceEvent {id:string;serviceId:string;serviceName:string;category:string;atUtc:string;status:ServiceStatus;previous:ServiceStatus;incidentId:string|null;ack:Ack|null}
interface State {version:1;services:ServiceConfig[];runtime:Record<string,ServiceRuntime>;events:ServiceEvent[]}
export function serviceConfig(raw:unknown, previous?:ServiceConfig, checkApproval = true):ServiceConfig {
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('Service configuration must be an object.');
  const r=raw as Record<string,unknown>;
  const text=(key:string,max:number)=>{if(typeof r[key]!=='string'||String(r[key]).length>max)throw badRequest(`Invalid ${key}.`);return String(r[key]).trim();};
  const name=text('name',100),category=text('category',60)||'General',url=text('url',1000),metric=text('metric',200),tokenEnv=text('tokenEnv',100),from=text('from',5),to=text('to',5),timeZone=text('timeZone',100);
  const sourceType=r.sourceType??'prometheus';
  if(sourceType!=='prometheus'&&sourceType!=='session-json'&&sourceType!=='auto')throw badRequest('Choose a supported endpoint format.');
  if(!name)throw badRequest('Enter a service name.');
  if(sourceType==='prometheus'&&!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(metric))throw badRequest('Enter a valid Prometheus metric name, or choose Auto-detect / Session JSON API.');
  approvedMetricsUrl(url,checkApproval);
  if(tokenEnv&&!/^SERVICE_MONITOR_TOKEN_[A-Z0-9_]+$/.test(tokenEnv))throw badRequest('Credential reference must start SERVICE_MONITOR_TOKEN_ and contain uppercase letters, numbers or underscores.');
  if(tokenEnv&&new URL(url).protocol!=='https:')throw badRequest('Bearer credentials require HTTPS.');
  try{new Intl.DateTimeFormat('en-US',{timeZone}).format();}catch{throw badRequest('Choose a valid IANA time zone.');}
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(from)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(to)||(!r.allDay&&from===to))throw badRequest('Choose valid, different monitoring start/end times or enable 24/7.');
  for(const key of ['enabled','allDay','sound','notifications'])if(typeof r[key]!=='boolean')throw badRequest(`Invalid ${key}.`);
  const integer=(key:string,min:number,max:number)=>{const n=r[key];if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw badRequest(`${key} must be ${min}–${max}.`);return n;};
  if(!Array.isArray(r.days)||!r.days.length||r.days.some(n=>!Number.isInteger(n)||n<0||n>6)||new Set(r.days).size!==r.days.length)throw badRequest('Choose at least one valid monitoring day.');
  if(!r.selectors||typeof r.selectors!=='object'||Array.isArray(r.selectors)||Object.keys(r.selectors).length>12||Object.entries(r.selectors).some(([key,value])=>!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)||typeof value!=='string'||value.length>200))throw badRequest('Metric labels must be a JSON object of label names and text values.');
  if(sourceType==='session-json'&&Object.keys(r.selectors).some(key=>!['key','sender','target'].includes(key)))throw badRequest('Session selectors support key, sender and target only.');
  return {sourceType,id:previous?.id??randomUUID(),revision:(previous?.revision??0)+1,name,category,url,metric,tokenEnv,from,to,timeZone,intervalSeconds:integer('intervalSeconds',5,3600),reminderSeconds:integer('reminderSeconds',15,3600),enabled:r.enabled as boolean,allDay:r.allDay as boolean,sound:r.sound as boolean,notifications:r.notifications as boolean,days:r.days as number[],selectors:r.selectors as Record<string,string>};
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
  for(const item of state.services){
    if(!/^[a-f0-9-]{36}$/i.test(item.id)||!Number.isInteger(item.revision)||item.revision<1)throw new Error('Invalid saved service configuration.');
    serviceConfig(item,item,false);
  }
  const statuses=['checking','connected','reconnecting','disconnected','unavailable','inactive','paused'];
  for(const [id,item] of Object.entries(state.runtime))if(!state.services.some(s=>s.id===id)||!item||!statuses.includes(item.status)||![null,0,0.5,1].includes(item.value)||!Number.isFinite(Date.parse(item.sinceUtc))||[item.checkedAtUtc,item.successfulAtUtc].some(time=>time!==null&&!Number.isFinite(Date.parse(time))))throw new Error('Invalid saved service state.');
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
  async save(raw:unknown,id?:string):Promise<ServiceConfig>{
    return this.store.update(state=>{
      const previous=id?state.services.find(item=>item.id===id):undefined;
      if(id&&!previous)throw notFound('Service no longer exists.');
      if(previous&&(raw as {revision?:unknown})?.revision!==previous.revision)throw new AppError(409,'Service changed. Reload it before saving.');
      if(!previous&&state.services.length>=100)throw badRequest('A maximum of 100 services is supported.');
      const config=serviceConfig(raw,previous);
      if(state.services.some(item=>item.id!==config.id&&item.name.toLowerCase()===config.name.toLowerCase()))throw badRequest('Choose a unique service name.');
      if(previous)state.services[state.services.findIndex(item=>item.id===id)]=config;else state.services.push(config);
      state.runtime[config.id]={status:config.enabled?'checking':'paused',value:null,checkedAtUtc:null,successfulAtUtc:null,sinceUtc:new Date(this.now()).toISOString(),incidentId:null,ack:null,error:null};
      return config;
    });
  }
  async remove(id:string,revision:number):Promise<void>{await this.store.update(state=>{const config=state.services.find(item=>item.id===id);if(!config)throw notFound('Service no longer exists.');if(config.revision!==revision)throw new AppError(409,'Service changed. Reload before deleting.');state.services=state.services.filter(item=>item.id!==id);delete state.runtime[id];});}
  snapshot(manage=false){
    return this.store.read(state=>{
      for(const id of this.saveErrors)if(!state.services.some(service=>service.id===id))this.saveErrors.delete(id);
      const services=state.services.map(config=>{
        const runtime=state.runtime[config.id]??this.initial();
        const inactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
        const saveFailed=this.saveErrors.has(config.id);
        const overdue=!inactive&&runtime.checkedAtUtc&&(this.now()-Date.parse(runtime.checkedAtUtc)>Math.max(config.intervalSeconds*2,15)*1000||Date.parse(runtime.checkedAtUtc)>this.now()+60000);
        const status=inactive??(overdue||saveFailed?'unavailable':runtime.status);
        return {...(manage?config:{id:config.id,name:config.name,category:config.category,intervalSeconds:config.intervalSeconds,reminderSeconds:config.reminderSeconds,enabled:config.enabled,allDay:config.allDay,from:config.from,to:config.to,timeZone:config.timeZone,days:config.days,sound:config.sound,notifications:config.notifications}),...runtime,status,error:saveFailed?'Monitoring state could not be saved. Contact support.':overdue?'Check overdue; displayed value is stale.':runtime.error,history:state.events.filter(e=>e.serviceId===config.id).slice(-10)};
      });
      return {monitorError:this.saveErrors.size?'Some service checks could not save state. Contact application support.':null,services,events:state.events.slice(-200).reverse(),categories:[...new Set(state.services.map(s=>s.category))].sort(),lastUpdatedUtc:new Date(this.now()).toISOString()};
    });
  }
  private initial():ServiceRuntime{return {status:'checking',value:null,checkedAtUtc:null,successfulAtUtc:null,sinceUtc:new Date(this.now()).toISOString(),incidentId:null,ack:null,error:null};}
  async acknowledge(id:string,incidentId:string,actor:{userId:string;displayName:string}):Promise<void>{
    await this.store.update(state=>{
      const runtime=state.runtime[id];if(!runtime||runtime.incidentId!==incidentId||!['disconnected','unavailable','reconnecting'].includes(runtime.status))throw new AppError(409,'This incident changed or recovered. Refresh the dashboard.');
      if(!runtime.ack){runtime.ack={...actor,atUtc:new Date(this.now()).toISOString()};for(const event of state.events)if(event.incidentId===incidentId)event.ack=runtime.ack;}
    });
  }
  async test(raw:unknown){
    const config=serviceConfig(raw);
    if(this.testing>=2)throw new AppError(429,'Two endpoint tests are already running. Try again shortly.');
    this.testing++;
    try{const value=await this.fetchMetric(config);return {value,status:value===null?'inactive':value===1?'connected':value===0?'disconnected':'reconnecting'};}
    catch(error){if(error instanceof AppError&&error.status===422)throw error;throw new AppError(422,'Endpoint check failed: verify approved host, connectivity, TLS, credential reference and endpoint format and session/metric selectors.');}
    finally{this.testing--;}
  }
  private async check(config:ServiceConfig):Promise<void>{
    const inactive=!config.enabled?'paused':!withinServiceHours(config,this.now())?'inactive':null;
    let value:number|null=null,status:ServiceStatus=inactive??'unavailable',error:string|null=null;
    if(!inactive){try{value=await this.fetchMetric(config);status=value===null?'inactive':value===1?'connected':value===0?'disconnected':'reconnecting';}catch{error='Endpoint check failed or selected data is missing, ambiguous or invalid.';}}
    await this.store.update(state=>{
      if(state.services.find(item=>item.id===config.id)?.revision!==config.revision)return;
      const previous=state.runtime[config.id]??this.initial(),at=new Date(this.now()).toISOString();
      // A window may have ended while the HTTP request was in flight.
      if(!config.enabled||!withinServiceHours(config,this.now())){status=config.enabled?'inactive':'paused';value=null;error=null;}
      const changed=status!==previous.status;
      const unhealthy=['disconnected','reconnecting','unavailable'].includes(status);
      const incidentId=unhealthy?(changed?randomUUID():previous.incidentId??randomUUID()):null;
      state.runtime[config.id]={status,value,checkedAtUtc:inactive?previous.checkedAtUtc:at,successfulAtUtc:!inactive&&error===null?at:previous.successfulAtUtc,sinceUtc:changed?at:previous.sinceUtc,incidentId,ack:changed?null:previous.ack,error};
      if(changed){state.events.push({id:randomUUID(),serviceId:config.id,serviceName:config.name,category:config.category,atUtc:at,status,previous:previous.status,incidentId,ack:null});state.events=state.events.slice(-2000);}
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
