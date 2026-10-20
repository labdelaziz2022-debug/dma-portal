import { useEffect, useMemo, useState } from 'react';
import type { MonitoringCardSnapshot } from '../api/types';
import { Link } from 'react-router-dom';
import { rejectionOrdersPath } from '../lib/rejectionOrders';
import { rowTime } from '../lib/monitoringView';
export function isRejectionCard(card: MonitoringCardSnapshot): boolean {
 if (card.displayMode==='table') return false;
 if (card.displayMode==='rejection') return true;
 if (/pending\s*orders?|allocation|\badx\b|\bdfm\b/i.test(card.title) && !/reject/i.test(card.title)) return false;
 return /reject|tag\s*58/i.test(card.title) || card.columns.some(column=>/reject|reason|tag58/i.test(column));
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
export function MonitoringCardTable({card,rows,columns,previewLimit,compact=false}:{card:MonitoringCardSnapshot;rows:Record<string,unknown>[];columns:{key:string;label:string;width:number}[];previewLimit?:number;compact?:boolean}) {
 const [limit,setLimit]=useState(100);const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),15000);return()=>window.clearInterval(timer);},[]);
 const firstSeenByRow=useMemo(()=>new Map(card.rows.map((row,index)=>[row,card.rowFirstSeenAtUtc?.[index]])),[card.rows,card.rowFirstSeenAtUtc]);
 const summary=isRejectionCard(card)&&!compact;const visible=rows.slice(0,previewLimit ?? limit);
 return <><div className="monitor-alert-card__preview"><table>
  <thead><tr>{summary && <th className="monitor-rejection-age">Age (UTC)</th>}{columns.map(column=><th key={column.key} className={column.key==='__age'?'monitor-rejection-age':undefined} style={compact?undefined:{minWidth:column.width,width:column.width}}>{column.label||column.key}</th>)}{summary && <th>Related orders</th>}</tr></thead>
  <tbody>{visible.map((row,index)=><tr key={index}>{summary && <td className="monitor-rejection-age">{rejectionAge(row,firstSeenByRow.get(row),now)}</td>}{columns.map(column=><td key={column.key} style={compact?undefined:{minWidth:column.width,width:column.width,maxWidth:column.width}} title={cell(row[column.key])}>{column.key==='__age'?rejectionAge(row,firstSeenByRow.get(row),now):cell(row[column.key])}</td>)}{summary && <td>{rejectionOrdersPath(row, []) ? <Link onClick={event => event.stopPropagation()} to={rejectionOrdersPath(row, [])!}>View orders ↗</Link> : <span title="The query must return broker, security and side">Missing match fields</span>}</td>}</tr>)}</tbody>
 </table></div>{previewLimit!==undefined&&rows.length>previewLimit?<small className="monitor-preview-count">Showing {visible.length} of {rows.length.toLocaleString()} rows · Open details for all results</small>:previewLimit===undefined&&rows.length>limit&&<button type="button" className="btn btn--secondary" onClick={event=>{event.stopPropagation();setLimit(current=>current+100);}}>Show 100 more ({limit} of {rows.length})</button>}</>;
}
