export type ForceCancelMode='market'|'client'|'both';
export interface ForceCancelPayload {orderID:number;actions:number[];repeatPerformedActions:true}
export function forceCancelPayload(ids:number[],mode:ForceCancelMode):ForceCancelPayload[]{
  if(!['market','client','both'].includes(mode))throw Error('Choose a valid cancellation destination.');
  const seen=new Set<number>();
  return ids.map(orderID=>{
    if(!Number.isSafeInteger(orderID)||orderID<1||seen.has(orderID))throw Error('Invalid or duplicate order identifiers. Refresh the matching orders.');
    seen.add(orderID);return{orderID,actions:mode==='both'?[3,4]:[mode==='market'?3:4],repeatPerformedActions:true};
  });
}
