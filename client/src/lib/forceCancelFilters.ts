export interface ForceCancelScope {hubId:string;brokerId:string;marketId:string;securityId?:string;orderId?:string;selectionMode?:'batch'|'single'}
export interface ForceCancelAvailability {hubId:number|null;hub:string;brokerId:number;broker:string;marketId:number;securityId?:string;bloomberg?:string;orderCount:number}
export function forceCancelOptions(availability:ForceCancelAvailability[],scope:ForceCancelScope){
 const permitted=availability.filter(row=>row.brokerId!==40333);
 const hubRows=permitted.filter(row=>scope.hubId==='all'||String(row.hubId)===scope.hubId);
 const brokerRows=scope.brokerId?hubRows.filter(row=>scope.brokerId==='all'||String(row.brokerId)===scope.brokerId):[];
 const brokers=[...new Map(hubRows.map(row=>[row.brokerId,{id:row.brokerId,code:row.broker}])).values()].sort((a,b)=>a.code.localeCompare(b.code)||a.id-b.id);
 const marketIds=[...new Set(brokerRows.map(row=>row.marketId))].sort((a,b)=>a-b);
 const marketRows=brokerRows.filter(row=>scope.marketId==='all'||String(row.marketId)===scope.marketId);
 const securities=[...new Map(marketRows.filter(row=>row.securityId&&row.bloomberg).map(row=>[String(row.securityId),{id:String(row.securityId),bloomberg:row.bloomberg!,marketId:row.marketId}])).values()].sort((a,b)=>a.bloomberg.localeCompare(b.bloomberg)||a.id.localeCompare(b.id));
 const securityValid=!scope.securityId||scope.securityId==='all'||securities.some(item=>item.id===scope.securityId);
 const valid=(scope.hubId==='all'||permitted.some(row=>String(row.hubId)===scope.hubId))&&brokers.length>0&&(scope.brokerId==='all'||brokers.some(row=>String(row.id)===scope.brokerId))&&marketIds.length>0&&(scope.marketId==='all'||marketIds.some(id=>String(id)===scope.marketId));
 return{brokers,marketIds,securities,valid:scope.selectionMode==='single'?forceCancelSingleOrderValid(scope.orderId):valid&&securityValid,orderCount:marketRows.filter(row=>!scope.securityId||scope.securityId==='all'||String(row.securityId)===scope.securityId).reduce((sum,row)=>sum+row.orderCount,0)};
}
export function forceCancelSingleOrderValid(value:unknown){return typeof value==='string'&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))&&Number(value)>0;}
export function forceCancelScopeMatches(a:ForceCancelScope|null,b:ForceCancelScope){return !!a&&a.hubId===b.hubId&&a.brokerId===b.brokerId&&a.marketId===b.marketId&&(a.securityId??'all')===(b.securityId??'all')&&(a.orderId??'')===(b.orderId??'')&&(a.selectionMode??'batch')===(b.selectionMode??'batch');}
