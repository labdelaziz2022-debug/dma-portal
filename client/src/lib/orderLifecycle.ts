import type {OrderRow,OrderExecutionRow} from '../api/types';
import type {OrderApiFixMessage} from '../api/screens/portalApis';
import {parseFixTags,FIX_MESSAGE_TYPES,type FixTagDetail} from './fixParser';
export type LifecycleCategory='order'|'fix'|'execution'|'rejection'|'cancel'|'amendment';
export interface LifecycleEvent {id:string;category:LifecycleCategory;source:'Orders'|'Executions'|'FIX API';title:string;summary:string;timestamp:string|null;elapsedMs:number|null;raw:string|null;fields:{label:string;value:string}[];tags:FixTagDetail[]}
export function orderJourneyRange(source:'today'|'historical',date?:string,now=new Date()) {
 const valid=date&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 const day=valid?date!:new Date(now.getTime()-(source==='historical'?86400000:0)).toISOString().slice(0,10);
 return {date:day,fromUtc:`${day}T00:00:00.000Z`,toUtc:new Date(Date.parse(day)+86400000).toISOString()};
}
export function orderJourneyPath(orderId:string,source:'today'|'historical',orderTime:string){
 const params=new URLSearchParams({source,date:orderTime.slice(0,10)});
 return `/orders/${encodeURIComponent(orderId)}/journey?${params}`;
}
export function buildOrderLifecycle(order:OrderRow,fills:readonly OrderExecutionRow[],messages:readonly OrderApiFixMessage[]):LifecycleEvent[]{
 const timestamp=(value:string)=>Number.isFinite(Date.parse(value))?value:null;
 const events:LifecycleEvent[]=[{id:'order-created',category:'order',source:'Orders',title:'Order recorded',summary:`${order.orderType} · ${order.quantity.toLocaleString()} @ ${order.price} · ${order.b2bBroker}`,timestamp:timestamp(order.orderTime),elapsedMs:null,raw:null,tags:[],fields:[{label:'Order ID',value:order.orderId},{label:'Broker',value:order.b2bBroker},{label:'Security',value:order.bloombergCode??order.stock}]}];
 if(order.rejectReason)events.push({id:'order-rejection-snapshot',category:'rejection',source:'Orders',title:'Rejection reason recorded',summary:order.rejectReason,timestamp:null,elapsedMs:null,raw:null,tags:[],fields:[{label:'Evidence',value:'Reason from the current Orders record; rejection timestamp is not supplied.'}]});
 for(const fill of fills)events.push({id:`fill:${fill.executionId}`,category:'execution',source:'Executions',title:`Fill ${fill.fillNumber}`,summary:`${fill.lastShares.toLocaleString()} @ ${fill.price} · cumulative ${fill.cumulativeQuantity.toLocaleString()}`,timestamp:timestamp(fill.operationTime),elapsedMs:null,raw:null,tags:[],fields:[{label:'Execution ID',value:fill.executionId},{label:'Operation',value:fill.operationNumber},{label:'Quantity',value:String(fill.lastShares)},{label:'Price',value:String(fill.price)},{label:'Cumulative quantity',value:String(fill.cumulativeQuantity)}]});
 for(const message of messages){
  const tags=message.fixMessage?parseFixTags(message.fixMessage):[],tag=(key:string)=>tags.find(item=>item.tag===key)?.value;
  let title=FIX_MESSAGE_TYPES[message.messageType]??`FIX ${message.messageType}`,category:LifecycleCategory='fix';
  if(['3','9','j'].includes(message.messageType)||tag('150')==='8'||tag('39')==='8'){title=message.messageType==='9'?'Cancel rejected':'Rejection';category='rejection';}
  else if(message.messageType==='F'){title='Cancel request';category='cancel';}
  else if(message.messageType==='G'){title='Replace request';category='amendment';}
  else if(message.messageType==='8'){
   if(tag('150')==='4'){title='Cancellation confirmed';category='cancel';}
   else if(tag('150')==='5'){title='Replacement confirmed';category='amendment';}
   else if(['1','2','F'].includes(tag('150')??'')){title='Execution report · fill';category='execution';}
   else if(tag('150')==='0')title='New order accepted';
  }
  const replay=tag('43')==='Y'||tag('97')==='Y';
  events.push({id:`fix:${message.id}`,category,source:'FIX API',title:replay?`${title} · replay`:title,summary:[message.direction==='In'?'Inbound to EFG':'Outbound from EFG',tag('58'),tag('11')?`ClOrdID ${tag('11')}`:null].filter(Boolean).join(' · '),timestamp:timestamp(message.timestamp),elapsedMs:null,raw:message.fixMessage,tags,fields:[{label:'Message type',value:message.messageType},{label:'Direction',value:message.direction},{label:'Broker',value:message.b2BBrokerCode},{label:'ClOrdID',value:message.clOrdID??'Restricted'}]});
 }
 events.sort((a,b)=>(a.timestamp?Date.parse(a.timestamp):Infinity)-(b.timestamp?Date.parse(b.timestamp):Infinity)||a.id.localeCompare(b.id));
 const first=events.find(event=>event.timestamp)?.timestamp;
 return events.map(event=>({...event,elapsedMs:first&&event.timestamp?Date.parse(event.timestamp)-Date.parse(first):null}));
}
