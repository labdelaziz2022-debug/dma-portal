import {randomUUID} from 'crypto';
import {JsonFileStore} from './jsonFile';
import {privateDataFile} from './jsonBackup';
import {AppError,badRequest} from './errors';
import {validateReadApi} from './portalReadApis';
export interface ApiMonitorCard {id:string;revision:number;title:string;url:string;tokenEnv:string;enabled:boolean;refreshSeconds:number}
export function monitorEndpoint(card:ApiMonitorCard){return validateReadApi({id:'rejected-orders',revision:card.revision,url:card.url,tokenEnv:card.tokenEnv,enabled:card.enabled,method:'GET',orderIdLocation:'query',orderIdKey:'orderId'});}
export function validateMonitorCard(raw:unknown):ApiMonitorCard{
 const c=raw as ApiMonitorCard;
 if(!c||typeof c.id!=='string'||!/^([a-f0-9-]{36})?$/.test(c.id)||typeof c.title!=='string'||!c.title.trim()||c.title.length>100||!Number.isSafeInteger(c.revision)||c.revision<0||!Number.isInteger(c.refreshSeconds)||c.refreshSeconds<30||c.refreshSeconds>3600)throw badRequest('Set a title and refresh interval between 30 and 3,600 seconds.');
 const endpoint=monitorEndpoint(c);
 return {id:c.id,revision:c.revision,title:c.title.trim(),url:endpoint.url,tokenEnv:endpoint.tokenEnv,enabled:endpoint.enabled,refreshSeconds:c.refreshSeconds};
}
interface State {version:1;cards:ApiMonitorCard[]}
export class ApiMonitorCards{
 private store:JsonFileStore<State>;
 constructor(file:string){this.store=new JsonFileStore(file,()=>({version:1,cards:[]}),raw=>{const s=raw as State;if(!s||s.version!==1||!Array.isArray(s.cards)||s.cards.length>30)throw Error('Invalid API card state.');const cards=s.cards.map(validateMonitorCard);if(new Set(cards.map(c=>c.id)).size!==cards.length||cards.some(c=>!c.id))throw Error('Invalid API card identities.');return {version:1,cards};});}
 list(){return this.store.read(s=>s.cards);}
 get(id:string){const card=this.list().find(c=>c.id===id);if(!card)throw new AppError(404,'API card not found.');return card;}
 async save(raw:unknown){const card=validateMonitorCard(raw);return this.store.update(s=>{if(!card.id){if(card.revision!==0||s.cards.length>=30)throw badRequest('Up to 30 API cards may be configured.');const added={...card,id:randomUUID(),revision:1};s.cards.push(added);return added;}const index=s.cards.findIndex(c=>c.id===card.id);if(index<0||s.cards[index].revision!==card.revision)throw new AppError(409,'API card changed. Reload before saving.');return s.cards[index]={...card,revision:card.revision+1};});}
}
export function monitorResponse(raw:unknown):{count:number;rows:Record<string,string|number|boolean|null>[]} {
 if(typeof raw==='number'){if(!Number.isSafeInteger(raw)||raw<0)throw new AppError(503,'Count must be a nonnegative integer.');return {count:raw,rows:[]};}
 const data=Array.isArray(raw)?raw:(raw as {data?:unknown})?.data;
 if(!Array.isArray(data)||data.length>5000)throw new AppError(503,'Return a JSON count, an array or {data: [...]} with at most 5,000 rows.');
 const rows=data.map(item=>{if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length>50)throw new AppError(503,'Each row must be an object with at most 50 fields.');const result:Record<string,string|number|boolean|null>=Object.create(null);for(const [key,value] of Object.entries(item)){if(key.length>100||!(value===null||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&value.length<=64000))throw new AppError(503,'API fields must be scalar values.');result[key]=value as string|number|boolean|null;}return result;});
 return {count:rows.length,rows};
}
let cards:ApiMonitorCards|undefined;
export function getApiMonitorCards(){return cards??=new ApiMonitorCards(privateDataFile(process.env.API_MONITOR_CARDS_STATE_FILE,'api-monitor-cards.json'));}
