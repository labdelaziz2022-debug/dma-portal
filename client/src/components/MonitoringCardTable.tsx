import { useEffect, useMemo, useState } from 'react';
import type { MonitoringCardSnapshot } from '../api/types';
import { rejectionBroker, rejectionValue } from '../lib/rejectionOrders';
import { rejectionReason, rowTime } from '../lib/monitoringView';
export function isRejectionCard(card: MonitoringCardSnapshot): boolean {
 if (card.displayMode==='table') return false;
 if (card.displayMode==='rejection') return true;
 if (/pending\s*orders?|allocation|\badx\b|\bdfm\b/i.test(card.title) && !/reject/i.test(card.title)) return false;
 return /reject/i.test(card.title) || card.columns.some(column=>/reject|reason|tag58/i.test(column));
}
export function rejectionAge(row:Record<string,unknown>,firstSeen:string|undefined,now=Date.now()):string {
 let time=rowTime(row);
 if(time!==null&&time<86400000) { const date=new Date(now);date.setUTCHours(0,0,0,0);time=date.getTime()+time;if(time>now)time-=86400000; }
 if(time===null) {
  const interval=Object.entries(row).find(([key])=>/^(interval|intervalminutes|ageminutes|elapsedminutes)$/i.test(key.replace(/[^a-z0-9]/gi,'')));
  const minutes=interval?Number(String(interval[1]).replace(/m(?:in(?:utes)?)?$/i,'')):NaN;
  if(Number.isFinite(minutes)&&minutes>=0) return minutes<1?'<1m':`${Math.floor(minutes)}m`;
  time=firstSeen?Date.parse(firstSeen):null;
 }
 if(time===null||!Number.isFinite(time))return'—';
 const minutes=Math.max(0,Math.floor((now-time)/60000));return minutes<1?'<1m':`${minutes}m`;
}
const cell=(value:unknown)=>value===null||value===undefined?'—':typeof value==='object'?JSON.stringify(value):String(value);
export function MonitoringCardTable({card,rows,columns}:{card:MonitoringCardSnapshot;rows:Record<string,unknown>[];columns:{key:string;label:string;width:number}[]}) {
 const [limit,setLimit]=useState(100);const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),15000);return()=>window.clearInterval(timer);},[]);
 const firstSeenByRow=useMemo(()=>new Map(card.rows.map((row,index)=>[row,card.rowFirstSeenAtUtc?.[index]])),[card.rows,card.rowFirstSeenAtUtc]);
 const summary=isRejectionCard(card);const visible=rows.slice(0,limit);
 return <><div className="monitor-alert-card__preview"><table>
  <thead><tr>{summary?<><th className="monitor-rejection-age">Age (GMT)</th><th>Broker - Bloomberg code - Rejection</th></>:columns.map(column=><th key={column.key} style={{minWidth:column.width,width:column.width}}>{column.label||column.key}</th>)}</tr></thead>
  <tbody>{visible.map((row,index)=><tr key={index}>{summary?<><td className="monitor-rejection-age" title="Elapsed age calculated from GMT (UTC) timestamps; first detection is used if no timestamp is returned">{rejectionAge(row,firstSeenByRow.get(row),now)}</td><td>{[rejectionBroker(row),rejectionValue(row, ['bloombergcode', 'bloomberg']) || 'Bloomberg code unavailable',rejectionReason(row)].filter(Boolean).join(' - ')||Object.entries(row).map(([key,value])=>`${key}: ${cell(value)}`).join(' · ')}</td></>:columns.map(column=><td key={column.key} style={{minWidth:column.width,width:column.width,maxWidth:column.width}}>{cell(row[column.key])}</td>)}</tr>)}</tbody>
 </table></div>{rows.length>limit&&<button type="button" className="btn btn--secondary" onClick={event=>{event.stopPropagation();setLimit(current=>current+100);}}>Show 100 more ({limit} of {rows.length})</button>}</>;
}
