import {createHmac,randomBytes} from 'node:crypto';
import type {ExecutionAnalysisRecord} from '../db/brokerClientAnalysisRepository';
import {reportNinResolver} from './entitlements';
import type {User} from '../mockData/users';
import {executionInsights} from './executionInsights';
const secret=randomBytes(32);
export type ClientAnalysisTab='clients'|'securities'|'brokers'|'trades';
export interface SafeAnalysisRecord extends ExecutionAnalysisRecord {id:string;clientKey:string;ninMasked:boolean;buyQuantity:number;sellQuantity:number;netQuantity:number}
export interface AnalysisTotals {buyUsd:number|null;sellUsd:number|null;grossUsd:number|null;netUsd:number|null;quantity:number;buyQuantity:number;sellQuantity:number;netQuantity:number;recordCount:number;clients:number;securities:number;brokers:number;activeDays:number;localTotals:Record<string,number>}
export interface ClientAnalysisGroup extends AnalysisTotals {clientName?:string|null;id:string;clientKey:string;nin:string;broker:string;bloomberg:string;market:string}
const uniqueClientName=(rows:SafeAnalysisRecord[])=>rows.length&&rows.every(r=>r.clientName&&r.clientName===rows[0].clientName)?rows[0].clientName:null;
const token=(user:User,value:unknown)=>createHmac('sha256',secret).update(JSON.stringify([user.userId,value])).digest('hex');
export function protectAnalysisRecords(rows:ExecutionAnalysisRecord[],user:User,reveal:boolean):SafeAnalysisRecord[]{
 const resolve=reportNinResolver(user,reveal,'broker-client-analysis');
 const labels=new Map<string,ReturnType<typeof resolve>>();
 return rows.map((row,index)=>{
  if(row.nin&&!labels.has(row.nin))labels.set(row.nin,resolve(row.nin));
  const label=labels.get(row.nin);
  return {...row,clientName:label&&!label.masked?row.clientName??null:null,buyQuantity:row.direction==='Buy'?row.quantity:0,sellQuantity:row.direction==='Sell'?row.quantity:0,netQuantity:row.direction==='Buy'?row.quantity:-row.quantity,id:token(user,[row,index]),clientKey:row.nin?token(user,['client',row.nin]):'',nin:label?.value||'Not supplied',ninMasked:label?.masked??true};
 });
}
export function analysisTotals(rows:SafeAnalysisRecord[]):AnalysisTotals {
 const valid=rows.every(row=>row.usdAmount!==null);
 const buy=rows.filter(row=>row.direction==='Buy').reduce((sum,row)=>sum+(row.usdAmount??0),0);
 const sell=rows.filter(row=>row.direction==='Sell').reduce((sum,row)=>sum+(row.usdAmount??0),0);
 const buyQuantity=rows.filter(row=>row.direction==='Buy').reduce((sum,row)=>sum+row.quantity,0),sellQuantity=rows.filter(row=>row.direction==='Sell').reduce((sum,row)=>sum+row.quantity,0);
 const localTotals:Record<string,number>=Object.create(null);
 for(const row of rows)localTotals[row.currency||'Unknown']=(localTotals[row.currency||'Unknown']??0)+row.localAmount;
 return {buyUsd:valid?buy:null,sellUsd:valid?sell:null,grossUsd:valid?buy+sell:null,netUsd:valid?buy-sell:null,quantity:rows.reduce((sum,row)=>sum+row.quantity,0),buyQuantity,sellQuantity,netQuantity:buyQuantity-sellQuantity,recordCount:rows.length,clients:new Set(rows.map(row=>row.clientKey).filter(Boolean)).size,securities:new Set(rows.filter(row=>row.bloomberg).map(row=>JSON.stringify([row.market,row.bloomberg]))).size,brokers:new Set(rows.map(row=>row.broker).filter(Boolean)).size,activeDays:new Set(rows.map(row=>row.orderDate)).size,localTotals};
}
export function clientAnalysisInsights(rows:SafeAnalysisRecord[]){
 const clients=new Map<string,SafeAnalysisRecord[]>();for(const row of rows){if(!row.clientKey)continue;const items=clients.get(row.clientKey)??[];items.push(row);clients.set(row.clientKey,items);}
 return{...executionInsights(rows.map(row=>({date:row.orderDate,broker:row.broker,security:row.bloomberg?JSON.stringify([row.market,row.bloomberg]):'',client:row.clientKey,value:row.usdAmount}))),topClients:[...clients].map(([clientKey,items])=>({clientKey,nin:items[0].nin,clientName:uniqueClientName(items),...analysisTotals(items)})).sort((a,b)=>(b.grossUsd??-Infinity)-(a.grossUsd??-Infinity)||a.clientKey.localeCompare(b.clientKey)).slice(0,8)};
}
export function groupClientAnalysis(rows:SafeAnalysisRecord[],tab:Exclude<ClientAnalysisTab,'trades'>):ClientAnalysisGroup[]{
 const groups=new Map<string,SafeAnalysisRecord[]>();
 for(const row of rows){
  const key=JSON.stringify(tab==='clients'?[row.clientKey,row.broker,row.bloomberg,row.market]:tab==='securities'?[row.bloomberg,row.market]:[row.broker]);
  const values=groups.get(key)??[];values.push(row);groups.set(key,values);
 }
 return [...groups].map(([key,items])=>({id:token({userId:'group'} as User,[tab,key]),clientName:tab==='clients'?uniqueClientName(items):null,clientKey:tab==='clients'?items[0].clientKey:'',nin:tab==='clients'?items[0].nin:'',broker:tab==='securities'?'':items[0].broker,bloomberg:tab==='brokers'?'':items[0].bloomberg,market:tab==='brokers'?'':items[0].market,...analysisTotals(items)})).sort((a,b)=>(b.grossUsd??-Infinity)-(a.grossUsd??-Infinity)||a.id.localeCompare(b.id));
}
export function analysisProfile(rows:SafeAnalysisRecord[],key:string){
 const matches=rows.filter(row=>row.clientKey===key);
 if(!matches.length)return null;
 return {clientName:uniqueClientName(matches),clientKey:key,nin:matches[0].nin,ninMasked:matches[0].ninMasked,...analysisTotals(matches),securitiesTraded:groupClientAnalysis(matches,'securities'),brokersUsed:groupClientAnalysis(matches,'brokers'),recent:[...matches].sort((a,b)=>b.orderDate.localeCompare(a.orderDate)||a.id.localeCompare(b.id)).slice(0,10)};
}
export function analysisExportRows(rows:(SafeAnalysisRecord|ClientAnalysisGroup)[]):Record<string,unknown>[] {
 return rows.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>!['id','clientKey','ninMasked'].includes(key))));
}

/** Full-match breakdowns, independent of table pagination and selected analysis tab. */
export function analysisBreakdown(rows: SafeAnalysisRecord[], dimension: 'broker'|'market'|'orderDate') {
 const groups=new Map<string,SafeAnalysisRecord[]>();
 for(const row of rows){const label=row[dimension]||'Not supplied';const items=groups.get(label)??[];items.push(row);groups.set(label,items);}
 return [...groups].map(([label,items])=>({label,...analysisTotals(items)})).sort((a,b)=>dimension==='orderDate'?a.label.localeCompare(b.label):(b.grossUsd??-Infinity)-(a.grossUsd??-Infinity)||a.label.localeCompare(b.label));
}
