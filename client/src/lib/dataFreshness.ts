export interface FreshnessInput {updatedAtUtc?:string|null;error?:boolean;fetching?:boolean;offline?:boolean;enabled?:boolean;withinWindow?:boolean;intervalMs?:number;now?:number}
export function dataFreshness(input:FreshnessInput):{label:string;tone:'good'|'warn'|'bad'|'neutral';detail:string} {
 const time=input.updatedAtUtc?Date.parse(input.updatedAtUtc):NaN;
 const age=Number.isFinite(time)?Math.max(0,(input.now??Date.now())-time):null;
 const detail=age===null?'No successful data snapshot yet.':`Last successful snapshot ${input.updatedAtUtc}; ${Math.floor(age/1000)} seconds old.`;
 if(input.offline)return {label:'Disconnected',tone:'bad',detail};
 if(input.error)return {label:'Refresh failed',tone:'bad',detail};
 if(input.fetching)return {label:age===null?'Loading':'Refreshing',tone:'neutral',detail};
 if(input.enabled===false)return {label:'Manual / paused',tone:'neutral',detail};
 if(input.withinWindow===false)return {label:'Outside active hours',tone:'neutral',detail};
 if(age===null)return {label:'Waiting for data',tone:'neutral',detail};
 if(input.intervalMs&&age>Math.max(input.intervalMs*2,30000))return {label:'Delayed',tone:'warn',detail};
 return {label:input.intervalMs?'Updated':'Snapshot',tone:'good',detail};
}
export function inUtcWindow(from:string,to:string,now=new Date()):boolean {const clock=now.toISOString().slice(11,16);return from<=to?clock>=from&&clock<=to:clock>=from||clock<=to;}
