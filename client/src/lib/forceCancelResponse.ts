import type { ForceCancelPayload } from './forceCancel';
export interface CancelActionResult {orderID:number;action:number;state:'Reported'|'Missing'|'Ambiguous';failureReason:string;notificationMessage:string}
export type CancelOutcome='succeeded'|'failed'|'unknown';
export interface CancelOutcomeSummary {succeeded:number;failed:number;unknown:number;byOrder:Map<number,CancelOutcome>}
const text=(value:unknown)=>value===undefined||value===null?'Not supplied':typeof value==='string'?value:JSON.stringify(value);
export function cancelActionResults(body:string,payload:ForceCancelPayload[]):{rows:CancelActionResult[];warnings:string[]}{
  let parsed:unknown;const warnings:string[]=[];
  try{parsed=JSON.parse(body);}catch{warnings.push('The API did not return a complete JSON per-order array. Inspect the response body.');}
  if(parsed!==undefined&&!Array.isArray(parsed))warnings.push('The response body is not a per-order array.');
  const entries=new Map<number,Record<string,unknown>[]>(),expected=new Set(payload.map(row=>row.orderID));let unexpected=0;
  if(Array.isArray(parsed))for(const item of parsed){
    if(!item||typeof item!=='object'||!/^\d+$/.test(String(item.orderID))||!Number.isSafeInteger(Number(item.orderID))||!expected.has(Number(item.orderID))){unexpected++;continue;}
    const id=Number(item.orderID);entries.set(id,[...(entries.get(id)??[]),item]);
  }
  if(unexpected)warnings.push(`${unexpected} response entries do not match a submitted order.`);
  const rows=payload.flatMap(order=>order.actions.map(action=>{
    const matches=entries.get(order.orderID)??[],results=matches[0]?.actionsResults;
    const result=results&&typeof results==='object'&&!Array.isArray(results)&&Object.hasOwn(results,String(action))?(results as Record<string,unknown>)[String(action)]:undefined;
    const state=matches.length>1?'Ambiguous':result&&typeof result==='object'&&!Array.isArray(result)?'Reported':'Missing';
    const value=state==='Reported'?result as Record<string,unknown>:undefined;
    return{orderID:order.orderID,action,state,failureReason:value?text(value.failureReason):'Not supplied',notificationMessage:value?text(value.notificationMessage):state==='Ambiguous'?'Multiple entries returned for this order. Inspect the response body.':'No unambiguous result returned for this action.'} as CancelActionResult;
  }));
  const missing=rows.filter(row=>row.state!=='Reported').length;if(missing)warnings.push(`${missing} submitted order/action results are missing or ambiguous.`);
  return{rows,warnings};
}

export function cancelActionOutcome(row:CancelActionResult):CancelOutcome {
  if(row.state!=='Reported')return'unknown';
  const message=`${row.notificationMessage} ${row.failureReason}`.toLowerCase();
  if(/\b(cancelled|canceled|success(?:ful(?:ly)?)?|completed|performed|accepted|done)\b/.test(message))return'succeeded';
  if(/\b(fail(?:ed|ure)?|reject(?:ed|ion)?|error|unable|denied|invalid|not\s+(?:cancelled|canceled|found|allowed))\b/.test(message))return'failed';
  const reason=row.failureReason.trim().toLowerCase();
  if(reason&&!['0','none','null','not supplied',''].includes(reason))return'failed';
  return'unknown';
}

/** One order is successful only when every requested action succeeded; any failed action fails the order. */
export function cancelOrderSummary(rows:readonly CancelActionResult[]):CancelOutcomeSummary {
  const actions=new Map<number,CancelOutcome[]>();
  for(const row of rows)actions.set(row.orderID,[...(actions.get(row.orderID)??[]),cancelActionOutcome(row)]);
  const byOrder=new Map<number,CancelOutcome>();
  for(const [orderID,outcomes] of actions)byOrder.set(orderID,outcomes.some(value=>value==='failed')?'failed':outcomes.length>0&&outcomes.every(value=>value==='succeeded')?'succeeded':'unknown');
  return{succeeded:[...byOrder.values()].filter(value=>value==='succeeded').length,failed:[...byOrder.values()].filter(value=>value==='failed').length,unknown:[...byOrder.values()].filter(value=>value==='unknown').length,byOrder};
}
