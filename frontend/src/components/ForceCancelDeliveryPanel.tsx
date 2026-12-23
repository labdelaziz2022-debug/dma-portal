import {createPortal} from 'react-dom';
import {formatLocalDateTime} from '../lib/time';
import {Link} from 'react-router-dom';
import {ActionIcon} from './ActionIcon';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { canAccessScreen } from '../lib/permissions';
import { forceCancelPayload, type ForceCancelMode } from '../lib/forceCancel';
import { cancelActionOutcome, cancelActionResults, cancelOrderSummary, type CancelActionResult, type CancelOutcome } from '../lib/forceCancelResponse';
import { DataTable, type ColumnDef } from './DataTable';

interface Configuration {configured:boolean;revision:number;postEnabled:boolean}
interface Delivery {outcome:'response-received'|'unknown'|'not-sent';httpStatus:number|null;details:string;body:string;attemptId:string;submittedCount:number;receivedAtUtc:string;recordingWarning:boolean}
interface Submission {attemptId:string;endpointRevision:number;brokerId:string;marketId:string;hubId:string;securityId?:string;orderScope?:'active'|'all';selectionMode?:'batch'|'single'|'selected';orderId?:string;selectedOrderIds?:number[];mode:ForceCancelMode;orderIDs:number[]}
interface Posted {result:Delivery;request:Submission}
function attemptId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');}
export function ForceCancelDeliveryPanel({brokerId,marketId,hubId,securityId,orderScope='active',selectionMode='batch',orderId='',orderIDs,mode,ready,previewVersion,onBusyChange,responseHost}:{brokerId:string;marketId:string;hubId:string;securityId?:string;orderScope?:'active'|'all';selectionMode?:'batch'|'single'|'selected';orderId?:string;orderIDs:number[];mode:ForceCancelMode;ready:boolean;previewVersion:number;onBusyChange:(busy:boolean)=>void;responseHost?:HTMLDivElement|null}){
  const {user}=useAuth();
  const allowed=!!user&&(user.role==='admin'||user.isSuperAdmin)&&canAccessScreen(user.role,'access-control');
  const key=['force-cancel-delivery-status',user?.id];
  const query=useQuery({queryKey:key,queryFn:({signal})=>apiRequest<Configuration>('/api/screens/force-cancel/delivery-status',{signal}),enabled:allowed,refetchOnWindowFocus:false});
  const [posted,setPosted]=useState<Posted|null>(null),[consumed,setConsumed]=useState(0),[search,setSearch]=useState(''),[page,setPage]=useState(0),[outcomeFilter,setOutcomeFilter]=useState<'all'|CancelOutcome>('all');
  const [sort,setSort]=useState({key:'orderID',direction:'asc' as 'asc'|'desc'});
  const configuration=query.data;
  const send=useMutation({retry:false,mutationFn:async(input:{request:Submission;version:number})=>{
    return await apiRequest<Delivery>('/api/screens/force-cancel/send',{method:'POST',body:input.request,timeoutMs:150000,reviewContext:{endpoint:`Saved cancellation API · revision ${input.request.endpointRevision}`,brokerId:input.request.brokerId,marketId:input.request.marketId,hubId:input.request.hubId,securityId:input.request.securityId??'all',orderScope:input.request.selectionMode==='batch'?(input.request.orderScope??'active'):'exact selected IDs',selectionMode:input.request.selectionMode??'batch',orderId:input.request.orderId??'',orderCount:String(input.request.orderIDs.length),actions:input.request.mode==='both'?'3 + 4':input.request.mode==='market'?'3':'4',repeatPerformedActions:'true'}});
  },onSuccess:(result,input)=>{setConsumed(input.version);setPosted({result,request:input.request});setPage(0);setSearch('');setOutcomeFilter('all');},onError:(error,input)=>{if(!(error instanceof ApiError&&error.status===0))setConsumed(input.version);}});
  useEffect(()=>{onBusyChange(send.isPending);return()=>onBusyChange(false);},[send.isPending,onBusyChange]);
  const results=useMemo(()=>posted?cancelActionResults(posted.result.body,forceCancelPayload(posted.request.orderIDs,posted.request.mode)):{rows:[],warnings:[]},[posted]);
  const resultColumns=useMemo<ColumnDef<CancelActionResult>[]>(()=>[
    {key:'orderID',label:'Order ID',render:r=>r.orderID,sortAccessor:r=>r.orderID},
    {key:'action',label:'Action',render:r=>`${r.action} · ${r.action===3?'Market':'Client'}`,sortAccessor:r=>r.action},
    {key:'outcome',label:'Outcome',render:r=><span className={`force-cancel-outcome force-cancel-outcome--${cancelActionOutcome(r)}`}>{cancelActionOutcome(r)==='succeeded'?'Succeeded':cancelActionOutcome(r)==='failed'?'Rejected':'Needs review'}</span>,sortAccessor:r=>cancelActionOutcome(r)},
    ...(['state','failureReason','notificationMessage'] as const).map(key=>({key,label:({state:'Result',failureReason:'Failure reason',notificationMessage:'Notification message'})[key],render:(r:CancelActionResult)=>r[key],sortAccessor:(r:CancelActionResult)=>r[key]})),
  ],[]);
  const outcomeSummary=useMemo(()=>cancelOrderSummary(results.rows),[results.rows]);
  const matching=useMemo(()=>{const accessor=resultColumns.find(column=>column.key===sort.key)?.sortAccessor??((row:CancelActionResult)=>row.orderID);return results.rows.filter(row=>(outcomeFilter==='all'||outcomeSummary.byOrder.get(row.orderID)===outcomeFilter)&&`${row.orderID} ${row.action} ${row.failureReason} ${row.notificationMessage} ${row.state}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>{const x=accessor(a),y=accessor(b);return(x===y?0:x>y?1:-1)*(sort.direction==='asc'?1:-1);});},[results.rows,search,sort,resultColumns,outcomeFilter,outcomeSummary]);
  function downloadResponse(){if(!posted)return;let type='application/json',extension='json';try{JSON.parse(posted.result.body);}catch{type='text/plain';extension='txt';}const url=URL.createObjectURL(new Blob([posted.result.body],{type})),link=document.createElement('a');link.href=url;link.download=`force-cancel-response-${posted.result.attemptId}.${extension}`;link.click();URL.revokeObjectURL(url);}
  if(!allowed)return <section className="force-cancel-results"><h2>3. Submit cancellation</h2><p>Copy/download JSON remains available. An administrator with Access Control permission must configure and POST cancellation requests.</p></section>;
  const canPost=ready&&query.isSuccess&&!query.isFetching&&orderIDs.length>0&&!!configuration?.configured&&configuration.postEnabled&&!send.isPending&&previewVersion!==consumed;
  const response = posted&&<section className="force-cancel-response"><h3>API response</h3><p>Submission {posted.result.attemptId} · hub {posted.request.hubId} · broker {posted.request.brokerId} · market {posted.request.marketId} · {posted.result.submittedCount} orders · {formatLocalDateTime(posted.result.receivedAtUtc)}</p>
      <div className="force-cancel-http-status" role="region" aria-label="HTTP response status"><DataTable embedded caption="HTTP response status" columns={[{key:'code',label:'Code',render:(row:{code:number|null;details:string})=>row.code??'—'},{key:'details',label:'Details',render:(row:{code:number|null;details:string})=>row.details}]} rows={[{code:posted.result.httpStatus,details:posted.result.details||'Response received'}]} getRowId={()=>'response'}/></div>
      <div className="force-cancel-outcome-summary" aria-label="Cancellation order outcomes">
        <button type="button" aria-pressed={outcomeFilter==='succeeded'} onClick={()=>{setOutcomeFilter(current=>current==='succeeded'?'all':'succeeded');setPage(0);}}><span>Succeeded</span><strong>{outcomeSummary.succeeded.toLocaleString()}</strong><small>orders · view details</small></button>
        <button type="button" aria-pressed={outcomeFilter==='failed'} onClick={()=>{setOutcomeFilter(current=>current==='failed'?'all':'failed');setPage(0);}}><span>Rejected</span><strong>{outcomeSummary.failed.toLocaleString()}</strong><small>orders · view details</small></button>
        <button type="button" aria-pressed={outcomeFilter==='unknown'} onClick={()=>{setOutcomeFilter(current=>current==='unknown'?'all':'unknown');setPage(0);}}><span>Needs review</span><strong>{outcomeSummary.unknown.toLocaleString()}</strong><small>orders · missing or unclear</small></button>
      </div>
      {posted.result.outcome!=='response-received'&&<p role="alert">{posted.result.outcome==='unknown'?'Cancellation outcome is unknown. Orders may have been processed. Check the API before sending again.':'No cancellation HTTP request was sent.'}</p>}
      {posted.result.recordingWarning&&<p role="alert">The final result metadata could not be saved. Its original dispatch record remains; do not blindly resubmit.</p>}
      <p>HTTP status applies to the request. failureReason 0 = success; nonzero = rejected. Review the notification message for rejected actions. Missing or ambiguous results need review; HTTP 200 alone does not establish success.</p>
      <div className="force-cancel-results-controls"><label className="force-cancel-response-search">Search order/action results<input type="search" aria-label="Search cancellation results" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>{outcomeFilter!=='all'&&<button type="button" className="btn btn--ghost" onClick={()=>{setOutcomeFilter('all');setPage(0);}}>Showing {outcomeFilter==='succeeded'?'succeeded':outcomeFilter==='failed'?'rejected':'needs review'} orders ×</button>}</div>
      <DataTable columns={resultColumns} filterRows={matching} rows={matching.slice(page*100,(page+1)*100)} getRowId={row=>`${row.orderID}:${row.action}`} sorting={sort} onSortChange={(key,direction)=>{setSort({key,direction});setPage(0);}} caption="Per-order cancellation action results"/>
      {!matching.length&&<p>No response rows match this search.</p>}
      <div className="force-cancel-pagination"><button type="button" className="btn btn--secondary" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous results</button><span>{matching.length} matching actions · page {page+1} of {Math.max(1,Math.ceil(matching.length/100))}</span><button type="button" className="btn btn--secondary" disabled={(page+1)*100>=matching.length} onClick={()=>setPage(p=>p+1)}>Next results</button></div>
      {results.warnings.map(warning=><p key={warning} role="alert">{warning}</p>)}
      <header><h3>Response body</h3><button type="button" className="btn btn--secondary" disabled={!posted.result.body} onClick={downloadResponse}><ActionIcon name="download"/>Download response</button></header>
      <label className="force-cancel-payload">Raw API response<textarea aria-label="Cancellation API response body" readOnly value={posted.result.body} placeholder="No complete response body was received." spellCheck={false}/></label>
    </section>;
  return <section className="force-cancel-results force-cancel-delivery"><h2>3. Submit cancellation</h2>
    <p>Review the prepared orders before submitting.</p>
    {query.isError&&<p role="alert">{query.error.message} <button type="button" onClick={()=>void query.refetch()}>Reload API status</button></p>}
    <div className="force-cancel-delivery-status"><span>{query.isPending?'Checking API status…':query.isError?'API status unavailable':configuration?.configured?'Internal API configured':'Internal API not configured'}</span><Link to="/service-management">Manage API in Manage Services →</Link><button type="button" className="btn btn--ghost" disabled={query.isFetching||send.isPending} onClick={()=>void query.refetch()}>Reload API status</button></div>
    {configuration&&!configuration.postEnabled&&<p role="alert">Posting is disabled by server configuration. Copy JSON remains available.</p>}

    {previewVersion===consumed&&consumed>0&&<p role="alert">This preview has already been submitted or its outcome is uncertain. Check the response/API state and refresh eligible orders before a new reviewed submission.</p>}
    <div className="force-cancel-post"><button type="button" className="btn btn--primary" disabled={!canPost} onClick={()=>{if(configuration)send.mutate({request:{attemptId:attemptId(),endpointRevision:configuration.revision,brokerId,marketId,hubId,securityId,orderScope,selectionMode,orderId:orderId||undefined,selectedOrderIds:selectionMode==='selected'?[...orderIDs]:undefined,mode,orderIDs:[...orderIDs]},version:previewVersion});}}><ActionIcon name="send"/>{send.isPending?'Reviewing / posting…':'Review and POST to API'}</button><span>{orderIDs.length.toLocaleString()} orders · {selectionMode==='batch'?(orderScope==='active'?'active scope':'all-order scope'):'exact IDs'} · {mode==='both'?'actions 3 + 4':mode==='market'?'action 3':'action 4'} · repeatPerformedActions: true</span></div>
    {responseHost ? createPortal(<>{response}{send.isError&&<p role="alert">{send.error.message} {!(send.error instanceof ApiError&&send.error.status===0)&&'No automatic retry was attempted. If a request was interrupted, verify the API outcome before sending again.'}</p>}</>,responseHost) : <>{response}{send.isError&&<p role="alert">{send.error.message} {!(send.error instanceof ApiError&&send.error.status===0)&&'No automatic retry was attempted. If a request was interrupted, verify the API outcome before sending again.'}</p>}</>}

  </section>;
}
