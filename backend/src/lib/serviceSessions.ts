import {AppError,badRequest} from './errors';
export type SessionHealth='connected'|'reconnecting'|'disconnected'|'inactive'|'unavailable';
export interface StateTranslation {label:string;status:SessionHealth}
export type StateTranslations=Record<string,StateTranslation>;
export interface SessionObservation {key:string;sender:string;target:string;name:string;state:number|null;type:number|null;stateLabel:string;typeLabel:string;isSessionTime:boolean;isUsingSchedule:boolean|null;inSeqNum:number|null;outSeqNum:number|null;status:SessionHealth|'paused'|'checking';error:string|null}
export interface SessionProbe {value:0|0.5|1|null;status:SessionHealth;sessions:SessionObservation[]}
export const defaultStateTranslations:StateTranslations={'0':{label:'Disconnected',status:'disconnected'},'0.5':{label:'Reconnecting',status:'reconnecting'},'1':{label:'Connected',status:'connected'}};
export function translationSettings(states:unknown,types:unknown):{stateMappings:StateTranslations;typeMappings:Record<string,string>}{
 const validKey=(key:string)=>key.length<=20&&Number.isFinite(Number(key))&&String(Number(key))===key;
 if(states!==undefined&&(!states||typeof states!=='object'||Array.isArray(states)||Object.keys(states).length>64))throw badRequest('Provide up to 64 state translations.');
 if(types!==undefined&&(!types||typeof types!=='object'||Array.isArray(types)||Object.keys(types).length>64))throw badRequest('Provide up to 64 type translations.');
 for(const [key,value] of Object.entries(states??{})){
  const item=value as StateTranslation;
  if(!validKey(key)||!item||typeof item.label!=='string'||!item.label.trim()||item.label.length>80||!['connected','reconnecting','disconnected','inactive','unavailable'].includes(item.status))throw badRequest('Each numeric state needs a name and monitoring behavior.');
 }
 for(const [key,value] of Object.entries(types??{}))if(!validKey(key)||typeof value!=='string'||!value.trim()||value.length>80)throw badRequest('Each numeric type needs a name.');
 return {stateMappings:states===undefined?structuredClone(defaultStateTranslations):states as StateTranslations,typeMappings:(types??{}) as Record<string,string>};
}
export function sessionProbe(body:string,selectors:Record<string,string>,states?:StateTranslations,types?:Record<string,string>):SessionProbe {
 let input:unknown;try{input=JSON.parse(body);}catch{throw new AppError(422,'Session API must return valid JSON.');}
 if(!Array.isArray(input)||input.length>10000)throw new AppError(422,'Session API must return a bounded JSON array.');
 const mapping=translationSettings(states,types),seen=new Set<string>(),sessions:SessionObservation[]=[];
 for(const raw of input){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new AppError(422,'Each session must be a JSON object.');
  const row=raw as Record<string,unknown>;
  if(Object.entries(selectors).some(([key,value])=>String(row[key])!==value))continue;
  if(typeof row.isSessionTime!=='boolean')throw new AppError(422,'isSessionTime must be a JSON boolean: true or false.');
  const text=(key:string)=>{const value=row[key];if(typeof value!=='string'||!value.trim()||value.length>200)throw new AppError(422,`Session ${key} must be nonempty text of at most 200 characters.`);return value;};
  const key=text('key'),sender=text('sender'),target=text('target'),identity=JSON.stringify([key,sender,target]);
  if(seen.has(identity))throw new AppError(422,'Duplicate session identity (key, sender, target).');seen.add(identity);
  const number=(key:string)=>{const value=row[key];if(value==null)return null;if(typeof value!=='number'||!Number.isFinite(value))throw new AppError(422,`Session ${key} must be numeric.`);return value;};
  const state=number('state'),type=number('type'),translation=state===null?undefined:mapping.stateMappings[String(state)];
  const status=!row.isSessionTime?'inactive':translation?.status??'unavailable';
  sessions.push({key,sender,target,name:`${sender} → ${target}`,state,type,stateLabel:translation?.label??`State ${state??'unknown'} (unmapped)`,typeLabel:type===null?'—':mapping.typeMappings[String(type)]??`Type ${type}`,isSessionTime:row.isSessionTime,isUsingSchedule:typeof row.isUsingSchedule==='boolean'?row.isUsingSchedule:null,inSeqNum:number('inSeqNum'),outSeqNum:number('outSeqNum'),status,error:row.isSessionTime&&!translation?'Configure this state in Manage Services.':null});
  if(sessions.length>500)throw new AppError(422,'More than 500 sessions match. Narrow the session selectors. No partial monitoring result was returned.');
 }
 if(!sessions.length)throw new AppError(422,'No sessions match the configured selectors.');
 const status=(['disconnected','unavailable','reconnecting','connected','inactive'] as const).find(status=>sessions.some(session=>session.status===status))!;
 return {status,value:status==='connected'?1:status==='disconnected'?0:status==='reconnecting'?.5:null,sessions};
}
