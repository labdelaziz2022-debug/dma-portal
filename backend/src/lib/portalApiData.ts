import {utcTimestamp} from './utcTimestamp';
import {AppError} from './errors';
const text=(value:unknown,max=500)=>{if(typeof value!=='string'||value.length>max)throw new AppError(503,'API returned invalid report fields.');return value;};
export function fixTag(raw:string,tag:string){return raw.split('\x01').map(p=>p.split(/=(.*)/s)).filter(p=>p[0]===tag).map(p=>p[1]);}
export function fixMessages(raw:unknown,orderId:number){
 if(!Array.isArray(raw)||raw.length>5000)throw new AppError(503,'OrderFIXMessages must return an array of at most 5,000 messages.');
 return raw.map((item,index)=>{if(!item||typeof item!=='object')throw new AppError(503,'Invalid FIX message record.');const r=item as Record<string,unknown>,fixMessage=text(r.fixMessage,64000),timestamp=utcTimestamp(text(r.timestamp,80));
  if(!Number.isFinite(Date.parse(timestamp))||fixTag(fixMessage,'37').some(id=>id!==String(orderId)))throw new AppError(503,'FIX message response does not match this order or has invalid timestamps.');
  const direction=text(r.direction,20);if(!['In','Out'].includes(direction))throw new AppError(503,'FIX message direction must be In or Out.');
  return{id:String(index),fixMessage,b2BBrokerCode:text(r.b2BBrokerCode,200),clOrdID:text(r.clOrdID,300),direction,messageType:text(r.messageType,10),timestamp};
 }).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)||Number(a.id)-Number(b.id));
}
export function rejectedOrders(raw:unknown){
 if(!Array.isArray(raw)||raw.length>5000)throw new AppError(503,'RejectedOrders must return an array of at most 5,000 records.');const seen=new Set<number>();
 return raw.map(item=>{if(!item||typeof item!=='object')throw new AppError(503,'Invalid rejection record.');const r=item as Record<string,unknown>,id=r.dmaServiceMessageID;
  if(!Number.isSafeInteger(id)||Number(id)<1||seen.has(Number(id))||typeof r.quantity!=='number'||!Number.isFinite(r.quantity)||typeof r.price!=='number'||!Number.isFinite(r.price))throw new AppError(503,'Rejections contain invalid or duplicate identifiers, quantities or prices.');seen.add(Number(id));
  const rejectionFIXMessage=text(r.rejectionFIXMessage,64000),ids=fixTag(rejectionFIXMessage,'37'),orderID=ids.length===1&&/^\d+$/.test(ids[0])&&Number.isSafeInteger(Number(ids[0]))&&Number(ids[0])>0&&Number(ids[0])<=2147483647?Number(ids[0]):null;
  let orderDateTime:string;try{orderDateTime=utcTimestamp(text(r.orderDateTime,80));}catch{throw new AppError(503,'Invalid rejection time.');}
  return{dmaServiceMessageID:Number(id),orderID,senderSubId:fixTag(rejectionFIXMessage,'50')[0]??null,side:fixTag(rejectionFIXMessage,'54')[0]??null,rejectionFIXMessage,b2BBrokerCode:text(r.b2BBrokerCode,200),rejectionReason:text(r.rejectionReason,2000),accountCode:text(r.accountCode,200),isinCode:text(r.isinCode,100),bloombergCode:text(r.bloombergCode,100),ricCode:text(r.ricCode,100),quantity:r.quantity,price:r.price,orderDateTime};
 });
}
export function rejectionCount(raw:unknown){if(typeof raw!=='number'||!Number.isSafeInteger(raw)||raw<0)throw new AppError(503,'Rejection count must be a nonnegative JSON integer.');return raw;}
