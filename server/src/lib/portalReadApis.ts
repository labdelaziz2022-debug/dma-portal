import { JsonFileStore } from './jsonFile';
import { privateDataFile } from './jsonBackup';
import { AppError, badRequest } from './errors';
import { blockedAddress } from './serviceMetrics';
export const PORTAL_READ_API_IDS=['order-fix-messages','rejected-orders','rejected-orders-count'] as const;
export type PortalReadApiId=typeof PORTAL_READ_API_IDS[number];
export interface PortalReadApi {id:PortalReadApiId;revision:number;url:string;method:'GET'|'POST';tokenEnv:string;enabled:boolean;orderIdLocation:'query'|'path'|'body';orderIdKey:string}
export function readApiId(value:unknown):PortalReadApiId {if(typeof value!=='string'||!PORTAL_READ_API_IDS.includes(value as PortalReadApiId))throw badRequest('Choose a registered portal API.');return value as PortalReadApiId;}
export function validateReadApi(raw:unknown,approval=true):PortalReadApi {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('API settings are required.');const r=raw as PortalReadApi,id=readApiId(r.id);
 if(!Number.isSafeInteger(r.revision)||r.revision<0||typeof r.url!=='string'||typeof r.tokenEnv!=='string'||typeof r.enabled!=='boolean'||!['GET','POST'].includes(r.method)||!['query','path','body'].includes(r.orderIdLocation)||typeof r.orderIdKey!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(r.orderIdKey))throw badRequest('Enter valid API method, parameter and revision settings.');
 const url=r.url.trim(),tokenEnv=r.tokenEnv.trim();if(tokenEnv&&!/^PORTAL_API_TOKEN_[A-Z0-9_]{1,80}$/.test(tokenEnv))throw badRequest('Use a PORTAL_API_TOKEN_* environment-variable name, never a token value.');
 if(!url){if(r.enabled||tokenEnv)throw badRequest('Set an endpoint before enabling the API, or clear the credential reference.');}
 else{
  let parsed:URL;try{parsed=new URL(url.replace('{orderId}','1'));}catch{throw badRequest('Enter a full HTTP(S) endpoint URL.');}
  if(url.length>2000||!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash||blockedAddress(parsed.hostname))throw badRequest('Use an HTTP(S) endpoint without credentials, query strings, fragments or unsafe addresses.');
  if(tokenEnv&&parsed.protocol!=='https:')throw badRequest('Bearer credentials require HTTPS.');
  const hosts=(process.env.PORTAL_API_ALLOWED_HOSTS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);if(approval&&hosts.length&&!hosts.includes(parsed.hostname.toLowerCase()))throw badRequest('This host is outside PORTAL_API_ALLOWED_HOSTS.');
  const placeholders=url.match(/\{[^}]*\}/g)??[];
  if(id==='order-fix-messages'&&r.orderIdLocation==='path'){if(placeholders.length!==1||placeholders[0]!=='{orderId}'||!new URL(url.replace('{orderId}','__order__')).pathname.includes('__order__'))throw badRequest('Put exactly one {orderId} placeholder in the endpoint path.');}
  else if(placeholders.length)throw badRequest('Placeholders are supported only for the order-ID path parameter.');
 }
 if(id==='order-fix-messages'&&r.orderIdLocation==='body'&&r.method!=='POST')throw badRequest('A JSON body parameter requires POST.');
 return{id,revision:r.revision,url,tokenEnv,enabled:r.enabled,method:r.method,orderIdLocation:r.orderIdLocation,orderIdKey:r.orderIdKey};
}
interface State {version:1;apis:PortalReadApi[]}
function parseState(raw:unknown):State{const state=raw as State;if(!state||state.version!==1||!Array.isArray(state.apis)||state.apis.length!==3||new Set(state.apis.map(a=>a.id)).size!==3)throw Error('Invalid portal API settings.');return{version:1,apis:state.apis.map(a=>validateReadApi(a,false))};}
export class PortalReadApis {
 private store:JsonFileStore<State>;
 constructor(file:string){this.store=new JsonFileStore(file,()=>({version:1,apis:PORTAL_READ_API_IDS.map(id=>({id,revision:0,url:'',tokenEnv:'',enabled:false,method:'GET',orderIdLocation:'query',orderIdKey:'orderId'}))}),parseState);}
 list(){return this.store.read(s=>s.apis);}
 get(id:PortalReadApiId){return this.list().find(a=>a.id===id)!;}
 async save(raw:unknown){const next=validateReadApi(raw);return this.store.update(s=>{const index=s.apis.findIndex(a=>a.id===next.id);if(s.apis[index].revision!==next.revision)throw new AppError(409,'API settings changed. Reload before saving.');s.apis[index]={...next,revision:next.revision+1};return s.apis[index];});}
}
let apis:PortalReadApis|undefined;
export function getPortalReadApis(){return apis??=new PortalReadApis(privateDataFile(process.env.PORTAL_API_STATE_FILE,'portal-apis.json'));}
