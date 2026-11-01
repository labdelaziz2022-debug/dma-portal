import {ActionIcon} from './ActionIcon';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { canAccessScreen } from '../lib/permissions';
import { forceCancelPayload, type ForceCancelMode } from '../lib/forceCancel';
import { cancelActionResults, type CancelActionResult } from '../lib/forceCancelResponse';
import { DataTable, type ColumnDef } from './DataTable';

interface Configuration {url:string;tokenEnv:string;revision:number;postEnabled:boolean}
interface Delivery {outcome:'response-received'|'unknown'|'not-sent';httpStatus:number|null;details:string;body:string;attemptId:string;submittedCount:number;receivedAtUtc:string;recordingWarning:boolean}
interface Submission {attemptId:string;endpointRevision:number;brokerId:string;marketId:string;hubId:string;mode:ForceCancelMode;orderIDs:number[]}
interface Posted {result:Delivery;request:Submission;url:string}
function attemptId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');}
export function ForceCancelDeliveryPanel({brokerId,marketId,hubId,orderIDs,mode,ready,previewVersion,onBusyChange}:{brokerId:string;marketId:string;hubId:string;orderIDs:number[];mode:ForceCancelMode;ready:boolean;previewVersion:number;onBusyChange:(busy:boolean)=>void}){
  const {user}=useAuth(),client=useQueryClient();
  const allowed=!!user&&(user.role==='admin'||user.isSuperAdmin)&&canAccessScreen(user.role,'access-control');
  const key=['force-cancel-api',user?.id];
  const query=useQuery({queryKey:key,queryFn:({signal})=>apiRequest<Configuration>('/api/screens/force-cancel/configuration',{signal}),enabled:allowed,refetchOnWindowFocus:false});
  const [draft,setDraft]=useState<Configuration|null>(null),[posted,setPosted]=useState<Posted|null>(null),[consumed,setConsumed]=useState(0),[search,setSearch]=useState(''),[page,setPage]=useState(0);
  const [sort,setSort]=useState({key:'orderID',direction:'asc' as 'asc'|'desc'});
  const configuration=query.data,form=draft??configuration;
  const dirty=!!draft&&(draft.url!==configuration?.url||draft.tokenEnv!==configuration?.tokenEnv);
  const save=useMutation({retry:false,mutationFn:(value:Configuration)=>{
    if(value.url){const url=new URL(value.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Use a plain HTTP(S) endpoint URL without credentials, query strings or fragments.');}
    return apiRequest<Configuration>('/api/screens/force-cancel/configuration',{method:'PUT',body:{url:value.url,tokenEnv:value.tokenEnv,revision:value.revision}});
  },onSuccess:value=>{client.setQueryData(key,value);setDraft(null);}});
  const send=useMutation({retry:false,mutationFn:async(input:{request:Submission;version:number;url:string})=>{
    return await apiRequest<Delivery>('/api/screens/force-cancel/send',{method:'POST',body:input.request,timeoutMs:150000,reviewContext:{endpoint:input.url,brokerId:input.request.brokerId,marketId:input.request.marketId,hubId:input.request.hubId,orderCount:String(input.request.orderIDs.length),actions:input.request.mode==='both'?'3 + 4':input.request.mode==='market'?'3':'4',repeatPerformedActions:'true'}});
  },onSuccess:(result,input)=>{setConsumed(input.version);setPosted({result,request:input.request,url:input.url});setPage(0);setSearch('');},onError:(error,input)=>{if(!(error instanceof ApiError&&error.status===0))setConsumed(input.version);}});
  useEffect(()=>{onBusyChange(send.isPending);return()=>onBusyChange(false);},[send.isPending,onBusyChange]);
  const results=useMemo(()=>posted?cancelActionResults(posted.result.body,forceCancelPayload(posted.request.orderIDs,posted.request.mode)):{rows:[],warnings:[]},[posted]);
  const resultColumns=useMemo<ColumnDef<CancelActionResult>[]>(()=>[
    {key:'orderID',label:'Order ID',render:r=>r.orderID,sortAccessor:r=>r.orderID},
    {key:'action',label:'Action',render:r=>`${r.action} · ${r.action===3?'Market':'Client'}`,sortAccessor:r=>r.action},
    ...(['state','failureReason','notificationMessage'] as const).map(key=>({key,label:({state:'Result',failureReason:'Failure reason',notificationMessage:'Notification message'})[key],render:(r:CancelActionResult)=>r[key],sortAccessor:(r:CancelActionResult)=>r[key]})),
  ],[]);
  const matching=useMemo(()=>{const accessor=resultColumns.find(column=>column.key===sort.key)?.sortAccessor??((row:CancelActionResult)=>row.orderID);return results.rows.filter(row=>`${row.orderID} ${row.action} ${row.failureReason} ${row.notificationMessage} ${row.state}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>{const x=accessor(a),y=accessor(b);return(x===y?0:x>y?1:-1)*(sort.direction==='asc'?1:-1);});},[results,search,sort,resultColumns]);
  function downloadResponse(){if(!posted)return;let type='application/json',extension='json';try{JSON.parse(posted.result.body);}catch{type='text/plain';extension='txt';}const url=URL.createObjectURL(new Blob([posted.result.body],{type})),link=document.createElement('a');link.href=url;link.download=`force-cancel-response-${posted.result.attemptId}.${extension}`;link.click();URL.revokeObjectURL(url);}
  if(!allowed)return <section className="force-cancel-results"><h2>3. Internal API delivery</h2><p>Copy/download JSON remains available. An administrator with Access Control permission must configure and POST cancellation requests.</p></section>;
  const canPost=ready&&query.isSuccess&&!query.isFetching&&orderIDs.length>0&&!!configuration?.url&&configuration.postEnabled&&!dirty&&!save.isPending&&!send.isPending&&previewVersion!==consumed;
  return <section className="force-cancel-results force-cancel-delivery"><h2>3. Internal API delivery</h2>
    <p>Save the exact internal endpoint, then review and POST the complete payload. Requests use POST with a JSON array. Portal session credentials are never forwarded.</p>
    {query.isError&&<p role="alert">{query.error.message} <button type="button" onClick={()=>void query.refetch()}>Reload API configuration</button></p>}
    {form&&<form className="force-cancel-filters" onSubmit={event=>{event.preventDefault();save.mutate(form);}}>
      <label>API URL<input aria-label="Cancellation API URL" type="url" value={form.url} disabled={save.isPending||send.isPending} placeholder="https://internal-api.example/api/orders/force-cancel" onChange={e=>setDraft({...form,url:e.target.value})}/></label>
      <label>Bearer token environment variable (optional)<input aria-label="Cancellation bearer token environment variable" value={form.tokenEnv} disabled={save.isPending||send.isPending} placeholder="FORCE_CANCEL_TOKEN_MAIN · never paste a token" onChange={e=>setDraft({...form,tokenEnv:e.target.value})}/></label>
      <button className="btn btn--secondary" disabled={save.isPending||send.isPending||!dirty}><ActionIcon name="save"/>Save API configuration</button>
      <button type="button" className="btn btn--secondary" disabled={save.isPending||send.isPending} onClick={()=>void query.refetch()}>Reload API configuration</button>
    </form>}
    {save.isError&&<p role="alert">{save.error.message}</p>}{save.isSuccess&&!dirty&&<p role="status">API configuration saved.</p>}
    {configuration&&!configuration.postEnabled&&<p role="alert">Posting is disabled by server configuration. Copy JSON remains available.</p>}
    {dirty&&<p role="status">Save or discard the API configuration changes before posting. <button type="button" onClick={()=>setDraft(null)}>Discard edits</button></p>}
    {previewVersion===consumed&&consumed>0&&<p role="alert">This preview has already been submitted or its outcome is uncertain. Check the response/API state and refresh eligible orders before a new reviewed submission.</p>}
    {send.isError&&<p role="alert">{send.error.message} {!(send.error instanceof ApiError&&send.error.status===0)&&'No automatic retry was attempted. If a request was interrupted, verify the API outcome before sending again.'}</p>}
    <div className="force-cancel-post"><button type="button" className="btn btn--primary" disabled={!canPost} onClick={()=>{if(configuration)send.mutate({request:{attemptId:attemptId(),endpointRevision:configuration.revision,brokerId,marketId,hubId,mode,orderIDs:[...orderIDs]},version:previewVersion,url:configuration.url});}}><ActionIcon name="send"/>{send.isPending?'Reviewing / posting…':'Review and POST to API'}</button><span>{orderIDs.length.toLocaleString()} orders · {mode==='both'?'actions 3 + 4':mode==='market'?'action 3':'action 4'} · repeatPerformedActions: true</span></div>
    {posted&&<section className="force-cancel-response"><h3>API response</h3><p>Submission {posted.result.attemptId} · hub {posted.request.hubId} · broker {posted.request.brokerId} · market {posted.request.marketId} · {posted.result.submittedCount} orders · {new Date(posted.result.receivedAtUtc).toLocaleString(undefined,{timeZone:'Africa/Cairo'})} Cairo</p><p>Endpoint: {posted.url}</p>
      <div className="force-cancel-http-status" role="region" aria-label="HTTP response status"><table className="data-table"><thead><tr><th>Code</th><th>Details</th></tr></thead><tbody><tr><td>{posted.result.httpStatus??'—'}</td><td>{posted.result.details||'Response received'}</td></tr></tbody></table></div>
      {posted.result.outcome!=='response-received'&&<p role="alert">{posted.result.outcome==='unknown'?'Cancellation outcome is unknown. Orders may have been processed. Check the API before sending again.':'No cancellation HTTP request was sent.'}</p>}
      {posted.result.recordingWarning&&<p role="alert">The final result metadata could not be saved. Its original dispatch record remains; do not blindly resubmit.</p>}
      <p>HTTP status applies to the request. Each action’s failure reason/message is shown as returned; HTTP 200 does not establish cancellation success.</p>
      <label className="force-cancel-response-search">Search order/action results<input type="search" aria-label="Search cancellation results" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>
      <DataTable columns={resultColumns} rows={matching.slice(page*100,(page+1)*100)} getRowId={row=>`${row.orderID}:${row.action}`} sorting={sort} onSortChange={(key,direction)=>{setSort({key,direction});setPage(0);}} caption="Per-order cancellation action results"/>
      {!matching.length&&<p>No response rows match this search.</p>}
      <div className="force-cancel-pagination"><button type="button" className="btn btn--secondary" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous results</button><span>{matching.length} matching actions · page {page+1} of {Math.max(1,Math.ceil(matching.length/100))}</span><button type="button" className="btn btn--secondary" disabled={(page+1)*100>=matching.length} onClick={()=>setPage(p=>p+1)}>Next results</button></div>
      {results.warnings.map(warning=><p key={warning} role="alert">{warning}</p>)}
      <header><h3>Response body</h3><button type="button" className="btn btn--secondary" disabled={!posted.result.body} onClick={downloadResponse}><ActionIcon name="download"/>Download response</button></header>
      <label className="force-cancel-payload">Raw API response<textarea aria-label="Cancellation API response body" readOnly value={posted.result.body} placeholder="No complete response body was received." spellCheck={false}/></label>
    </section>}
  </section>;
}
