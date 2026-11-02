import type {AnalysisBaseRow} from '../api/types';
export type FlowLens='brokers'|'advisers'|'clients'|'securities'|'markets'|'currencies';
export interface FlowGroup {id:string;label:string;detail:string;buyQuantity:number;sellQuantity:number;quantity:number;buyUsd:number|null;sellUsd:number|null;grossUsd:number|null;netUsd:number|null;localTotals:Record<string,number>;sourceGroups:number;brokers:number;securities:number;markets:number;resolved:boolean;}
const valid=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
function identity(row:AnalysisBaseRow,lens:FlowLens){
 switch(lens){
  case 'brokers':return {id:row.broker,label:row.broker,detail:'Applied broker grouping',resolved:true};
  case 'advisers':return row.accountsBrokerId&&row.accountsAdviserId?{id:JSON.stringify([row.accountsBrokerId,row.accountsAdviserId]),label:row.adviserName||`Adviser ${row.accountsAdviserId}`,detail:`IB ${row.accountsBrokerId} · Adviser ${row.accountsAdviserId}`,resolved:true}:{id:JSON.stringify(['unresolved',row.b2bBrokerId]),label:'Adviser not resolved',detail:row.rawB2BrokerCode,resolved:false};
  case 'clients':return row.accountCode?{id:JSON.stringify([row.marketId,row.accountCode]),label:row.clientName||row.accountCode,detail:`${row.marketName} · Account ${row.accountCode}`,resolved:true}:{id:'unavailable',label:'Client account unavailable',detail:'Restricted or not supplied; no identity inferred',resolved:false};
  case 'securities':return {id:JSON.stringify([row.marketId,row.securityId]),label:row.bloomberg||`Security ${row.securityId}`,detail:`${row.marketName} · Security ID ${row.securityId}`,resolved:Boolean(row.bloomberg)};
  case 'markets':return {id:String(row.marketId),label:row.marketName,detail:`Market ID ${row.marketId}`,resolved:true};
  case 'currencies':return {id:row.currencyCode,label:row.currencyCode||'Currency unavailable',detail:'Local amounts remain separate by currency',resolved:Boolean(row.currencyCode)};
 }
}
export function flowGroupId(row:AnalysisBaseRow,lens:FlowLens){return identity(row,lens).id;}
/** Aggregate every returned matching source group, never the visible table page.
 * Source rows are executed aggregates, not unique orders or individual fills. */
export function aggregateFlow(rows:readonly AnalysisBaseRow[],lens:FlowLens,usdAvailable:boolean):FlowGroup[]{
 const groups=new Map<string,{row:FlowGroup;brokers:Set<number>;securities:Set<string>;markets:Set<number>;complete:boolean}>();
 for(const item of rows){const key=identity(item,lens);let group=groups.get(key.id);if(!group){group={row:{...key,buyQuantity:0,sellQuantity:0,quantity:0,buyUsd:0,sellUsd:0,grossUsd:0,netUsd:0,localTotals:{},sourceGroups:0,brokers:0,securities:0,markets:0},brokers:new Set(),securities:new Set(),markets:new Set(),complete:usdAvailable};groups.set(key.id,group);}const g=group.row,qty=valid(item.quantity)?item.quantity:0;
 g.quantity+=qty;if(item.direction==='Buy')g.buyQuantity+=qty;else if(item.direction==='Sell')g.sellQuantity+=qty;
 g.sourceGroups++;group.brokers.add(item.b2bBrokerId);group.securities.add(JSON.stringify([item.marketId,item.securityId]));group.markets.add(item.marketId);
 if(valid(item.totalAmountLocalCurrency))g.localTotals[item.currencyCode]=(g.localTotals[item.currencyCode]??0)+item.totalAmountLocalCurrency;
 if(valid(item.totalAmountUSD)){g.grossUsd!+=item.totalAmountUSD;if(item.direction==='Buy')g.buyUsd!+=item.totalAmountUSD;else if(item.direction==='Sell')g.sellUsd!+=item.totalAmountUSD;}else group.complete=false;
 }
 return [...groups.values()].map(g=>({...g.row,brokers:g.brokers.size,securities:g.securities.size,markets:g.markets.size,netUsd:g.complete?(g.row.buyUsd??0)-(g.row.sellUsd??0):null,...(!g.complete?{grossUsd:null,buyUsd:null,sellUsd:null}:{})})).sort((a,b)=>usdAvailable?(b.grossUsd??-Infinity)-(a.grossUsd??-Infinity)||a.label.localeCompare(b.label):a.label.localeCompare(b.label));
}
export function flowQuality(rows:readonly AnalysisBaseRow[]){return {sourceGroups:rows.length,brokerParents:rows.filter(r=>r.accountsBrokerId&&r.internationalBrokerName).length,advisers:rows.filter(r=>r.accountsAdviserId&&r.adviserName).length,clientNames:rows.filter(r=>r.accountCode&&r.clientName).length,bloomberg:rows.filter(r=>Boolean(r.bloomberg)).length,currencies:[...new Set(rows.map(r=>r.currencyCode))].sort()};}

export function matchingOrdersPath(row:AnalysisBaseRow,source:'today'|'historical',fromDate:string,toDate:string){const p=new URLSearchParams({source,marketId:String(row.marketId),orderSideId:row.direction==='Sell'?'2':'1',securityId:String(row.securityId),b2bBrokerId:String(row.b2bBrokerId)});if(row.accountCode){p.set('account',row.accountCode);p.set('accountMode','in');}if(source==='historical'){p.set('fromUtc',`${fromDate}T00:00:00Z`);p.set('toUtc',new Date(Date.parse(`${toDate}T00:00:00Z`)+86400000).toISOString());}return `/orders?${p}`;}

export function ordersRangeSupported(source:'today'|'historical',fromDate:string,toDate:string){if(source==='today')return true;const days=(Date.parse(toDate+'T00:00:00Z')-Date.parse(fromDate+'T00:00:00Z'))/86400000+1;return Number.isFinite(days)&&days>=1&&days<=31;}
