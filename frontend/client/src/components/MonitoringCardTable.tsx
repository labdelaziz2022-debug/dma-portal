import { rejectionBrokerColumn } from '../lib/rejectionOrders';
import { useEffect, useMemo, useState } from 'react';
import type { MonitoringCardSnapshot } from '../api/types';
import { RejectionOrdersButton } from './RejectionOrdersButton';
import { rowTime } from '../lib/monitoringView';
import { DataTable, type ColumnDef } from './DataTable';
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
export function MonitoringCardTable({card,rows,columns,previewLimit,compact=false,ordersBasePath='/orders'}:{card:MonitoringCardSnapshot;rows:Record<string,unknown>[];columns:{key:string;label:string;width:number}[];previewLimit?:number;compact?:boolean;ordersBasePath?:string}) {
 const [limit,setLimit]=useState(100);const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),15000);return()=>window.clearInterval(timer);},[]);
 const firstSeenByRow=useMemo(()=>new Map(card.rows.map((row,index)=>[row,card.rowFirstSeenAtUtc?.[index]])),[card.rows,card.rowFirstSeenAtUtc]);
 const summary=isRejectionCard(card)&&!compact;const visible=rows.slice(0,previewLimit ?? limit);
 const tableColumns:ColumnDef<Record<string,unknown>>[]=[...(summary?[{key:'__summaryAge',label:'Age (UTC)',render:(row:Record<string,unknown>)=>rejectionAge(row,firstSeenByRow.get(row),now),sortAccessor:(row:Record<string,unknown>)=>rowTime(row)??0}]:[]),...columns.map((column,columnIndex):ColumnDef<Record<string,unknown>>=>({key:column.key,label:column.label||column.key,render:row=><>{column.key==='__age'?rejectionAge(row,firstSeenByRow.get(row),now):cell(row[column.key])}{isRejectionCard(card)&&columnIndex===rejectionBrokerColumn(columns)&&<RejectionOrdersButton row={row} ordersBasePath={ordersBasePath}/>}</>,sortAccessor:row=>cell(row[column.key])}))];
 return <><div className="monitor-alert-card__preview"><DataTable embedded defaultDensity={compact?'compact':'comfortable'} caption={`${card.title}${compact?' compact':''} preview`} columns={tableColumns} rows={visible} getRowId={(row)=>String(card.rows.indexOf(row))}/></div>{previewLimit!==undefined&&rows.length>previewLimit?<small className="monitor-preview-count">Showing {visible.length} of {rows.length.toLocaleString()} rows · Open details for all results</small>:previewLimit===undefined&&rows.length>limit&&<button type="button" className="btn btn--secondary" onClick={event=>{event.stopPropagation();setLimit(current=>current+100);}}>Show 100 more ({limit} of {rows.length})</button>}</>;
}
