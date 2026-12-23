import {rejectionMuteFields,rejectionMuteExpiry,type RejectionMuteDuration,type ApiRejectionMute} from '../lib/apiRejectionMutes';
import {createPortal} from 'react-dom';
import {formatLocalDateTime,timestampMilliseconds} from '../lib/time';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {useMonitoringAlerts} from '../context/MonitoringAlertsContext';
import {formatRawFix} from '../lib/fixParser';
import {ActionIcon} from './ActionIcon';
import {DataTable,type ColumnDef} from './DataTable';
import type {ApiRejection} from '../api/screens/portalApis';
import {rejectionFixSide,rejectionOrdersPath} from '../lib/rejectionOrders';
import {orderJourneyPath} from '../lib/orderLifecycle';
import {brokerReportingDay} from '../lib/brokerAnalysisPeriod';
import './PortalApis.css';
export function ApiRejectedOrdersCard({compact=false}:{compact?:boolean}={}){
 const brokerDirectory=useBrokerIdentities();
 const {user}=useAuth(),{apiRejections:report,apiRejectionsLoading,apiRejectionsError,apiRejectionPendingRows,apiRefreshSeconds,setApiRefreshSeconds,apiRejectionPendingCount,acknowledgeApiRejections,refreshApiRejections,apiRejectionMutes,addApiRejectionMute,removeApiRejectionMute}=useMonitoringAlerts(),[params,setParams]=useSearchParams(),[open,setOpen]=useState(()=>params.get('apiRejectedOrders')==='1'),[search,setSearch]=useState(''),[broker,setBroker]=useState(''),[security,setSecurity]=useState(''),[side,setSide]=useState(''),[page,setPage]=useState(0),[inlineLimit,setInlineLimit]=useState(compact?8:25),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{setInlineLimit(compact?8:25);},[compact]);
 useEffect(()=>{if(params.get('apiRejectedOrders')==='1')setOpen(true);},[params]);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();else if(!open&&dialog.current?.open)dialog.current?.close();},[open]);
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
 const pendingIds=new Set(apiRejectionPendingRows.map(row=>row.dmaServiceMessageID));
 const rowClassName=(row:ApiRejection)=>pendingIds.has(row.dmaServiceMessageID)?'api-rejection-row--new':undefined;
 const age=(value:string)=>{const seconds=Math.max(0,Math.floor((now-timestampMilliseconds(value))/1000));return seconds<60?`${seconds}s ago`:seconds<3600?`${Math.floor(seconds/60)}m ago`:seconds<86400?`${Math.floor(seconds/3600)}h ago`:`${Math.floor(seconds/86400)}d ago`;};
 const close=()=>{setOpen(false);if(params.has('apiRejectedOrders')){const next=new URLSearchParams(params);next.delete('apiRejectedOrders');setParams(next,{replace:true});}};
 const apiSide=(row:ApiRejection)=>String(row.side??row.orderSide??rejectionFixSide(row.rejectionFIXMessage));
 const allRows=useMemo(()=>(report?.data??[]).slice().sort((a,b)=>Date.parse(b.orderDateTime)-Date.parse(a.orderDateTime)||b.dmaServiceMessageID-a.dmaServiceMessageID),[report?.data]);
 const rows=useMemo(()=>{const normalized=search.trim().toLowerCase();return allRows.filter(row=>(!normalized||`${row.b2BBrokerCode} ${row.bloombergCode} ${row.ricCode} ${row.isinCode} ${row.rejectionReason} ${row.accountCode} ${row.clientName??''} ${row.orderID} ${row.senderSubId??''} ${row.dmaServiceMessageID} ${row.securityId??''}`.toLowerCase().includes(normalized)||brokerDirectory.matches(row.b2BBrokerCode,search))&&(!broker||row.b2BBrokerCode===broker)&&(!security||(row.bloombergCode||row.ricCode||row.isinCode)===security)&&(!side||apiSide(row)===side));},[allRows,search,broker,security,side,brokerDirectory]);
 const brokers=useMemo(()=>[...new Set((report?.data??[]).map(row=>row.b2BBrokerCode).filter(Boolean))].sort(),[report?.data]);
 const securities=useMemo(()=>[...new Set((report?.data??[]).map(row=>row.bloombergCode||row.ricCode||row.isinCode).filter(Boolean))].sort(),[report?.data]);
 const sides=useMemo(()=>[...new Set((report?.data??[]).map(apiSide).filter(Boolean))].sort(),[report?.data]);
 const ordersPath=(row:ApiRejection)=>rejectionOrdersPath({...row,side:apiSide(row)},[]);
 const pageIndex=Math.min(page,Math.max(0,Math.ceil(rows.length/50)-1));
 const [muteRow,setMuteRow]=useState<ApiRejection|null>(null);
 const [muteFields,setMuteFields]=useState<ApiRejectionMute['fields']>({});
 const [muteDuration,setMuteDuration]=useState<RejectionMuteDuration>('hour');
 const muteDialog=useRef<HTMLDialogElement>(null);
 function openMute(row:ApiRejection){
  setMuteRow(row);setMuteFields({});setMuteDuration('hour');muteDialog.current?.showModal();
 }
 const rejectedColumns:ColumnDef<ApiRejection>[]=[
  {key:'messageId',label:'Rejection ID',render:row=>row.dmaServiceMessageID,sortAccessor:row=>row.dmaServiceMessageID},
  {key:'senderSubId',label:'Tag 50 · SenderSubID',render:row=>row.senderSubId??'—',sortAccessor:row=>row.senderSubId??''},
  {key:'securityId',label:'Security ID',render:row=>row.securityId??'—',sortAccessor:row=>row.securityId??0},
  {key:'marketId',label:'Market ID',render:row=>row.marketId??'—',sortAccessor:row=>row.marketId??0},
  {key:'isin',label:'ISIN',render:row=>row.isinCode,sortAccessor:row=>row.isinCode},
  {key:'ric',label:'RIC',render:row=>row.ricCode,sortAccessor:row=>row.ricCode},
  {key:'order',label:'Order',render:row=>row.orderID?<Link to={orderJourneyPath(String(row.orderID),row.orderDateTime.slice(0,10)===brokerReportingDay()?'today':'historical',row.orderDateTime)}>{row.orderID}</Link>:<span>Pre-order rejection · #{row.dmaServiceMessageID}</span>,sortAccessor:row=>row.orderID??0},
  {key:'broker',label:'Broker',render:row=>ordersPath(row)?<Link className="monitor-broker-orders-link" to={ordersPath(row)!}>{brokerDirectory.label(row.b2BBrokerCode)} ↗</Link>:brokerDirectory.label(row.b2BBrokerCode),sortAccessor:row=>row.b2BBrokerCode},
  {key:'account',label:'Account',render:row=>row.accountCode,sortAccessor:row=>row.accountCode},
  {key:'client',label:'End client',render:row=>row.clientName??'—',sortAccessor:row=>row.clientName??''},
  {key:'bloomberg',label:'Bloomberg',render:row=>row.bloombergCode||row.ricCode||row.isinCode,sortAccessor:row=>row.bloombergCode||row.ricCode||row.isinCode},
  {key:'side',label:'Buy / Sell',render:row=>apiSide(row)==='1'?'Buy':apiSide(row)==='2'?'Sell':apiSide(row)||'—',sortAccessor:row=>apiSide(row)},
  {key:'reason',label:'Reason',render:row=><span>{row.rejectionReason.replace(/[.\s]+$/,'')}.</span>,sortAccessor:row=>row.rejectionReason},
  {key:'quantity',label:'Qty',render:row=>row.quantity.toLocaleString(),sortAccessor:row=>row.quantity,align:'right'},
  {key:'price',label:'Price',render:row=>row.price,sortAccessor:row=>row.price,align:'right'},
  {key:'time',label:'Time',render:row=><><strong>{age(row.orderDateTime)}</strong><br/><time dateTime={row.orderDateTime}>{formatLocalDateTime(row.orderDateTime)}</time>{pendingIds.has(row.dmaServiceMessageID)&&<strong className="api-rejection-new-label">New · unacknowledged</strong>}</>,sortAccessor:row=>row.orderDateTime},
  {key:'mute',label:'Mute',render:row=><button type="button" className="btn btn--ghost" onClick={()=>openMute(row)}>Mute combination</button>},
  {key:'fix',label:'FIX',render:row=>row.rejectionFIXMessage?<details><summary>View FIX</summary><pre>{formatRawFix(row.rejectionFIXMessage)}</pre></details>:'Restricted'}
 ];
 const compactKeys=new Set(['time','broker','bloomberg','side','reason','quantity','mute']);
 const inlineColumns=compact?rejectedColumns.filter(column=>compactKeys.has(column.key)):rejectedColumns;
 return <article className={`monitor-alert-card monitor-alert-card--critical api-rejection-card${apiRejectionPendingCount?' monitor-alert-card--active monitor-alert-card--new monitor-alert-card--star':' monitor-alert-card--acknowledged'}`} aria-label="Rejected Orders API monitoring card"><span className="monitor-alert-card__stripe"/><span className="monitor-alert-card__top"><small>API CARD</small><strong>{apiRejectionPendingCount?'🔔 Alarm':'Live'}</strong></span><div><h2>Rejected Orders API</h2><p>API results · refreshes every {apiRefreshSeconds} seconds · newest first</p></div><span className={`monitor-alert-card__state${apiRejectionPendingCount?' monitor-alert-card__state--alert':''}`}><b className="monitor-alert-card__count">{apiRejectionsError?'!':report?.configured?(report.reportedCount??report.totalCount).toLocaleString():apiRejectionsLoading?'…':'—'}</b><span><strong>{apiRejectionsError?'API unavailable':!report?.configured?'Not configured':apiRejectionPendingCount?`${apiRejectionPendingCount} new — acknowledge`:'No new rejections'}</strong><small>{report?.totalCount??0} verified details</small></span></span><p>{report?.reportedCount!==null&&report?.reportedCount!==undefined?'API-reported count':'Verified visible rejections'} · {report?.totalCount??0} returned details</p>{apiRejectionsError&&<p role="alert">Rejected Orders API could not be loaded.</p>}{apiRejectionsLoading&&!report&&<p role="status">Checking rejection APIs…</p>}{!!report?.warnings.length&&<details><summary>Data scope & quality · {report.warnings.length}</summary>{report.warnings.map(warning=><p key={warning}>{warning}</p>)}</details>}{report?.lastUpdatedUtc&&<p>Checked {formatLocalDateTime(report.lastUpdatedUtc)}</p>}
 {report?.configured&&<section className="api-rejection-card__table" aria-label="Latest rejected orders"><header><strong>Latest rejections</strong><span>Showing {Math.min(inlineLimit,allRows.length)} of {allRows.length}</span></header><DataTable key={compact?'compact':'expanded'} embedded defaultDensity={compact?'compact':'comfortable'} caption={compact?"Latest rejected orders, compact":"Latest rejected orders, newest first"} columns={inlineColumns} filterRows={allRows} rows={allRows.slice(0,inlineLimit)} rowClassName={rowClassName} getRowId={row=>String(row.dmaServiceMessageID)}/>{!allRows.length&&<p>No rejected orders were returned.</p>}{inlineLimit<allRows.length&&<button type="button" className="btn btn--secondary" onClick={()=>setInlineLimit(limit=>limit+25)}>Show 25 more ({allRows.length-inlineLimit} remaining)</button>}{inlineLimit>(compact?8:25)&&<button type="button" className="btn btn--ghost" onClick={()=>setInlineLimit(compact?8:25)}>Show fewer rejections</button>}</section>}
 <div className="api-rejection-card__actions"><label>Refresh rate <select aria-label="Rejection API refresh rate" value={apiRefreshSeconds} onChange={event=>setApiRefreshSeconds(Number(event.target.value))}>{[3,5,10,15,30,60].map(seconds=><option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></label><button type="button" className="btn btn--secondary" disabled={!report?.configured||!report.totalCount} onClick={()=>setOpen(true)}>Filters and full details</button>{apiRejectionPendingCount>0&&<button type="button" className="btn btn--primary" onClick={acknowledgeApiRejections}>Acknowledge</button>}<button type="button" className="btn btn--secondary" disabled={apiRejectionsLoading} onClick={()=>void refreshApiRejections()}><ActionIcon name="refresh"/>Refresh</button>{(user?.role==='admin'||user?.isSuperAdmin)&&<Link className="btn btn--ghost" to="/access-control?section=apis">Configure</Link>}</div>
 <details><summary>Active mutes ({apiRejectionMutes.length})</summary>
  {!apiRejectionMutes.length&&<p>No combinations muted in this browser.</p>}
  {apiRejectionMutes.map(rule=><div key={rule.id}><span>{Object.entries(rule.fields).map(([key,value])=>`${rejectionMuteFields[key as keyof typeof rejectionMuteFields]}: ${value}`).join(' + ')} · {rule.expiresAt===null?'Until unmuted':formatLocalDateTime(new Date(rule.expiresAt).toISOString())}</span> <button type="button" onClick={()=>removeApiRejectionMute(rule.id)}>Unmute</button></div>)}
 </details>
 {createPortal(<dialog ref={muteDialog} aria-label="Mute rejection combination" onClose={()=>setMuteRow(null)}>
  <form onSubmit={event=>{event.preventDefault();if(!Object.keys(muteFields).length)return;addApiRejectionMute({id:crypto.randomUUID(),fields:muteFields,expiresAt:rejectionMuteExpiry(muteDuration,Date.now())});muteDialog.current?.close();}}>
   <h2>Mute combination</h2>
   {muteRow&&Object.entries(rejectionMuteFields).map(([name,label])=>{
    const field=name as keyof typeof rejectionMuteFields,value=String(muteRow[field]??'');
    return value?<label key={field} style={{display:'block'}}><input type="checkbox" checked={field in muteFields} onChange={event=>{const next={...muteFields};if(event.target.checked)next[field]=value;else delete next[field];setMuteFields(next);}} /> {label}: {value}</label>:null;
   })}
   <label>Duration <select value={muteDuration} onChange={event=>setMuteDuration(event.target.value as RejectionMuteDuration)}><option value="hour">1 hour</option><option value="today">Today</option><option value="indefinite">Until unmuted</option></select></label>
   <p>Match all: {Object.entries(muteFields).map(([key,value])=>`${rejectionMuteFields[key as keyof typeof rejectionMuteFields]}: ${value}`).join(' + ')||'Choose at least one field'}</p>
   <button type="button" onClick={()=>muteDialog.current?.close()}>Cancel</button> <button type="submit" disabled={!Object.keys(muteFields).length}>Save mute</button>
  </form>
 </dialog>,document.body)}
 {createPortal(<dialog ref={dialog} className="api-rejection-dialog" onCancel={close} onClose={()=>setOpen(false)} aria-label="API rejected-order details"><header><div><h2>Rejected Orders API</h2><p>{report?.reportedCount??'—'} API reported · {report?.totalCount??0} verified returned details · newest first</p></div><button type="button" className="btn btn--secondary" onClick={close}>Close details</button></header><section className="api-rejection-filters" aria-label="Rejected order filters"><label>Search<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder="Order, account or reason…"/></label><label>B2B broker<select value={broker} onChange={e=>{setBroker(e.target.value);setPage(0);}}><option value="">All brokers</option>{brokers.map(value=><option key={value} value={value}>{brokerDirectory.label(value)}</option>)}</select></label><label>Bloomberg / security<select value={security} onChange={e=>{setSecurity(e.target.value);setPage(0);}}><option value="">All securities</option>{securities.map(value=><option key={value}>{value}</option>)}</select></label><label>Buy / Sell<select value={side} onChange={e=>{setSide(e.target.value);setPage(0);}}><option value="">Both sides</option>{sides.map(value=><option key={value} value={value}>{value==='1'?'Buy':value==='2'?'Sell':value}</option>)}</select></label><button type="button" className="btn btn--ghost" disabled={!search&&!broker&&!security&&!side} onClick={()=>{setSearch('');setBroker('');setSecurity('');setSide('');setPage(0);}}>Clear all</button></section><DataTable caption="Rejected Orders API details" columns={rejectedColumns} filterRows={rows} rows={rows.slice(pageIndex*50,(pageIndex+1)*50)} rowClassName={rowClassName} getRowId={row=>String(row.dmaServiceMessageID)}/>{!rows.length&&<p>No returned rejections match. Clear or adjust the search.</p>}<nav><span>{rows.length} matching details</span><button className="btn btn--secondary" disabled={!pageIndex} onClick={()=>setPage(pageIndex-1)}>Previous</button><button className="btn btn--secondary" disabled={(pageIndex+1)*50>=rows.length} onClick={()=>setPage(pageIndex+1)}>Next</button></nav></dialog>,document.body)}</article>;
}
