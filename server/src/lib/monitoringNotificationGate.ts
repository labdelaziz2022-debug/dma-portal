interface Event {cardId:string;priority?:string;severity:string;newRowCount:number;b2bBroker?:string|null;rejectionReason?:string|null;newRows?:Record<string,unknown>[];rowPreview?:Record<string,unknown>|null}
export function nativeIssueKey(event:Event):string {
 const keys=/^(b2bbroker|b2broker|brokercode|broker|clientcode|bloombergcode|securityid|symbol|security|marketid|market|marketname|side|orderside|ordersideid|buysell|rejectreason|rejectionreason|reason|text|tag58)$/;
 const rows=event.newRows?.length?event.newRows:event.rowPreview?[event.rowPreview]:[];
 const combos=rows.map(row=>JSON.stringify(Object.entries(row).filter(([key])=>keys.test(key.toLowerCase().replace(/[^a-z0-9]/g,''))).sort(([a],[b])=>a.localeCompare(b))));
 return JSON.stringify([event.cardId,event.priority??'standard',event.b2bBroker,event.rejectionReason,[...new Set(combos)].sort()]);
}
export class MonitoringNotificationGate {
 private receipts=new Map<string,{at:number;rows:number;lastRows:number;critical:boolean}>();
 allow(event:Event,now=Date.now()):boolean {
  const key=nativeIssueKey(event),previous=this.receipts.get(key),critical=event.severity==='critical'||event.priority==='star';
  const rows=(previous?.rows??0)+event.newRowCount;
  const allow=!previous||critical&&!previous.critical||now-previous.at>=60000||rows>=previous.lastRows+Math.max(5,Math.ceil(previous.lastRows*.5));
  this.receipts.set(key,{rows,at:allow?now:previous!.at,lastRows:allow?rows:previous!.lastRows,critical});
  if(this.receipts.size>1000){const oldest=this.receipts.keys().next().value;if(oldest)this.receipts.delete(oldest);}
  return allow;
 }
 retain(keys:Set<string>):void {for(const key of this.receipts.keys())if(!keys.has(key))this.receipts.delete(key);}
}
