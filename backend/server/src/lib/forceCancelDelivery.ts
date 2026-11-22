import {assertForceCancelBroker,forceCancelActiveOnly,forceCancelOrderFilter,forceCancelOrderIds} from './forceCancelPolicy';
import { createHash } from 'crypto';
import { JsonFileStore } from './jsonFile';
import { privateDataFile } from './jsonBackup';
import { AppError, badRequest } from './errors';
import { CancelDeliveryError, postCancelPayload, validateCancelEndpoint, type CancelEndpoint } from './forceCancelTransport';

type Outcome='dispatching'|'response-received'|'unknown'|'not-sent';
interface Attempt {id:string;actor:string;hash:string;startedAtUtc:string;outcome:Outcome;httpStatus:number|null}
interface State {version:1;endpoint:CancelEndpoint;attempts:Attempt[]}
export interface CancelSubmission {attemptId:string;endpointRevision:number;brokerId:string;marketId:string;hubId?:string;securityId?:string;orderScope?:'active'|'all';selectionMode?:'batch'|'single'|'selected';orderId?:string;selectedOrderIds?:number[];mode:'market'|'client'|'both';orderIDs:number[]}
function parseState(raw:unknown):State{
  const state=raw as State;
  if(!state||state.version!==1||!state.endpoint||!Number.isSafeInteger(state.endpoint.revision)||state.endpoint.revision<0||!Array.isArray(state.attempts)||state.attempts.length>2000)throw Error('Invalid force-cancel API state.');
  validateCancelEndpoint(state.endpoint,false);
  if(new Set(state.attempts.map(a=>a?.id)).size!==state.attempts.length||state.attempts.some(a=>!a||!/^[a-f\d]{32}$/.test(a.id)||!['dispatching','response-received','unknown','not-sent'].includes(a.outcome)||typeof a.actor!=='string'||!/^[a-f\d]{64}$/.test(a.hash)||!Number.isFinite(Date.parse(a.startedAtUtc))||(a.httpStatus!==null&&(!Number.isInteger(a.httpStatus)||a.httpStatus<100||a.httpStatus>599))))throw Error('Invalid force-cancel attempt state.');
  return state;
}
export function cancelSubmission(raw:unknown):CancelSubmission{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('Cancellation request is required.');
  const value=raw as CancelSubmission;
  if(typeof value.attemptId!=='string'||!/^[a-f\d]{32}$/.test(value.attemptId)||!Number.isSafeInteger(value.endpointRevision)||value.endpointRevision<1||!['market','client','both'].includes(value.mode))throw badRequest('Refresh the API configuration and cancellation preview.');
  if(!Array.isArray(value.orderIDs)||!value.orderIDs.length||value.orderIDs.length>5000||value.orderIDs.some(id=>!Number.isSafeInteger(id)||id<1)||new Set(value.orderIDs).size!==value.orderIDs.length)throw badRequest('Submit a complete, unique list of up to 5000 valid order IDs.');
  assertForceCancelBroker(typeof value.brokerId==='string'&&/^\d+$/.test(value.brokerId)?Number(value.brokerId):null);
  forceCancelActiveOnly(value.orderScope,value.selectionMode);
  const orderId=forceCancelOrderFilter(value.orderId,value.selectionMode);
  if(orderId!==null&&(value.orderIDs.length!==1||value.orderIDs[0]!==orderId))throw badRequest('A single-order request must contain exactly its reviewed order ID.');
  const selected=forceCancelOrderIds(value.selectedOrderIds,value.selectionMode);
  if(selected&&(selected.length!==value.orderIDs.length||selected.some((id,index)=>id!==value.orderIDs[index])))throw badRequest('Selected orders must exactly match the reviewed eligible order IDs.');
  return value;
}
export class ForceCancelDelivery {
  private store:JsonFileStore<State>;
  private busy=false;
  constructor(file:string,private readonly transport=postCancelPayload,write?:(file:string,snapshot:string)=>Promise<void>){
    this.store=new JsonFileStore(file,()=>({version:1,endpoint:{url:'',tokenEnv:'',revision:0},attempts:[]}),parseState,write);
  }
  configuration(){return this.store.read(s=>s.endpoint);}
  async configure(raw:unknown){
    const next=validateCancelEndpoint(raw),revision=(raw as {revision?:unknown}).revision;
    if(!Number.isSafeInteger(revision)||Number(revision)<0)throw badRequest('Refresh the API configuration.');
    return this.store.update(state=>{if(revision!==state.endpoint.revision)throw new AppError(409,'API configuration changed. Refresh before saving.');state.endpoint={...next,revision:state.endpoint.revision+1};return state.endpoint;});
  }
  async send(raw:unknown,actor:string,eligible:()=>Promise<number[]>){
    const input=cancelSubmission(raw);
    if(this.busy)throw new AppError(409,'Another cancellation submission is in progress. No second request was sent.');
    this.busy=true;
    try{
      const endpoint=this.configuration();if(!endpoint.url)throw badRequest('Configure and save the internal API URL first.');
      validateCancelEndpoint(endpoint);
      if(endpoint.revision!==input.endpointRevision)throw new AppError(409,'API configuration changed. Refresh before posting.');
      if(this.store.read(s=>s.attempts.some(a=>a.id===input.attemptId)))throw new AppError(409,'This submission ID has already been recorded. Check its outcome; it will not be sent again.');
      const current=await eligible(),ids=new Set(current);
      if(ids.size!==current.length||current.length!==input.orderIDs.length||input.orderIDs.some(id=>!ids.has(id)))throw new AppError(409,'Eligible orders changed. Refresh the preview and review the new payload. Nothing was sent.');
      const actions=input.mode==='both'?[3,4]:[input.mode==='market'?3:4];
      const payload=input.orderIDs.map(orderID=>({orderID,actions,repeatPerformedActions:true}));
      const hash=createHash('sha256').update(JSON.stringify({url:endpoint.url,payload})).digest('hex');
      await this.store.update(state=>{
        if(state.endpoint.revision!==endpoint.revision||state.attempts.some(a=>a.id===input.attemptId))throw new AppError(409,'Configuration or submission changed. No request was sent.');
        state.attempts.push({id:input.attemptId,actor,hash,startedAtUtc:new Date().toISOString(),outcome:'dispatching',httpStatus:null});state.attempts=state.attempts.slice(-2000);
      });
      let result:{outcome:Exclude<Outcome,'dispatching'>;httpStatus:number|null;details:string;body:string};
      try{const response=await this.transport(endpoint,payload);result={outcome:'response-received',...response};}
      catch(error){result={outcome:error instanceof CancelDeliveryError&&!error.dispatched?'not-sent':'unknown',httpStatus:error instanceof CancelDeliveryError?error.httpStatus:null,details:error instanceof CancelDeliveryError?error.message:'Delivery outcome is unknown. Check the API before submitting again. No retry was attempted.',body:''};}
      let recordingWarning=false;
      try{await this.store.update(state=>{const attempt=state.attempts.find(a=>a.id===input.attemptId)!;attempt.outcome=result.outcome;attempt.httpStatus=result.httpStatus;});}
      catch{recordingWarning=true;console.warn('Force-cancel result metadata could not be saved; the dispatch record remains.');}
      return{...result,attemptId:input.attemptId,submittedCount:input.orderIDs.length,brokerId:input.brokerId,marketId:input.marketId,hubId:input.hubId??'all',actions,receivedAtUtc:new Date().toISOString(),recordingWarning};
    }finally{this.busy=false;}
  }
}
let delivery:ForceCancelDelivery|undefined;
export function getForceCancelDelivery(){return delivery??=new ForceCancelDelivery(privateDataFile(process.env.FORCE_CANCEL_STATE_FILE,'force-cancel-api.json'));}
