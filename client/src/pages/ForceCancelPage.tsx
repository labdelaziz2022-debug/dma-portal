import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { OperationsHeader } from '../components/OperationsWorkspace';
import { forceCancelPayload, type ForceCancelMode } from '../lib/forceCancel';
import './ForceCancelPage.css';
import { ForceCancelDeliveryPanel } from '../components/ForceCancelDeliveryPanel';

interface Order {orderID:number;marketId:number;securityId:string;price:string;quantity:string;executedQuantity:string;orderStatus:string;fixStatus:string;side:string;account:string;orderDateTime:string;broker:string;rejectReason:string|null;sedol:string;isin:string;exchangeSymbol:string;bloomberg:string;newOrderFIXMessage:string|null}
interface Result {data:Order[];totalCount:number;lastUpdatedUtc:string;rawFixAvailable:boolean}
interface Reference {brokers:{id:number;code:string}[];markets:{id:number;name:string}[]}
export function ForceCancelPage(){
  const {user}=useAuth();
  const [draft,setDraft]=useState({brokerId:'',marketId:''}),[applied,setApplied]=useState<typeof draft|null>(null);
  const [mode,setMode]=useState<ForceCancelMode>('market'),[page,setPage]=useState(0),[notice,setNotice]=useState(''),[expanded,setExpanded]=useState<string|null>(null);
  const [posting,setPosting]=useState(false);
  const [sort,setSort]=useState({key:'marketId',direction:'asc' as 'asc'|'desc'});
  const reference=useQuery({queryKey:['force-cancel-reference',user?.id],queryFn:({signal})=>apiRequest<{data:Reference[]}>('/api/screens/force-cancel/reference',{signal})});
  const query=useQuery({queryKey:['force-cancel-orders',user?.id,applied],enabled:!!applied,queryFn:async({signal})=>{const result=await apiRequest<Result>('/api/screens/force-cancel/orders',{signal,params:applied??{}});if(!Array.isArray(result.data)||result.totalCount!==result.data.length)throw Error('The order result is incomplete. Refresh before preparing a payload.');forceCancelPayload(result.data.map(row=>row.orderID),'market');return result;},refetchOnWindowFocus:false,refetchOnReconnect:false,staleTime:0});
  const scopeMatches=!!applied&&applied.brokerId===draft.brokerId&&applied.marketId===draft.marketId;
  const ready=scopeMatches&&query.isSuccess&&!query.isFetching;
  const rows=useMemo(()=>ready?query.data.data:[],[ready,query.data]);
  const payload=useMemo(()=>JSON.stringify(forceCancelPayload(rows.map(row=>row.orderID),mode),null,2),[rows,mode]);
  const columns=useMemo<ColumnDef<Order>[]>(()=>[
    {key:'orderID',label:'Order ID',render:r=>r.orderID,sortAccessor:r=>r.orderID},
    ...(['marketId','broker','bloomberg','side','quantity','executedQuantity','price','orderStatus','fixStatus','account','orderDateTime','securityId','sedol','isin','exchangeSymbol','rejectReason'] as const).map(key=>({key,label:({marketId:'Market',executedQuantity:'Executed quantity',orderStatus:'Order status',fixStatus:'FIX status',orderDateTime:'Order time',securityId:'Security ID',exchangeSymbol:'Exchange symbol',rejectReason:'Rejection reason'} as Record<string,string>)[key]??key.charAt(0).toUpperCase()+key.slice(1),render:(row:Order)=>row[key]??'—',sortAccessor:(row:Order)=>['quantity','executedQuantity','price','marketId'].includes(key)?Number(row[key]):String(row[key]??'')})),
  ],[]);
  const sorted=useMemo(()=>{const accessor=columns.find(col=>col.key===sort.key)?.sortAccessor??((r:Order)=>r.orderID);return[...rows].sort((a,b)=>{const x=accessor(a),y=accessor(b);return(x===y?0:x>y?1:-1)*(sort.direction==='asc'?1:-1)||a.marketId-b.marketId||b.orderID-a.orderID;});},[rows,sort,columns]);
  async function copy(){setNotice('');try{await navigator.clipboard.writeText(payload);setNotice(`Copied ${rows.length} orders. Copying does not send a request.`);}catch{setNotice('Clipboard unavailable. Use Download JSON or select and copy the payload.');}}
  function download(){const url=URL.createObjectURL(new Blob([payload],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`force-cancel-${applied?.brokerId}-${applied?.marketId}-${mode}.json`;link.click();URL.revokeObjectURL(url);setNotice('JSON downloaded. Downloading does not send a request.');}
  return <div className="ops-screen force-cancel-page">
    <OperationsHeader title="Force-cancel preparation" onRefresh={()=>{if(scopeMatches)void query.refetch();void reference.refetch();}} error={query.isError||reference.isError} isRefreshing={query.isFetching||posting} lastUpdatedUtc={ready?query.data.lastUpdatedUtc:undefined}/>
    <div className="force-cancel-info">Preview, copy and download do not cancel orders. Administrators can explicitly POST a reviewed payload to the saved internal API below. Active orders with executed quantity different from order quantity are included, across all dates in the live orders database.</div>
    <form className="force-cancel-filters" onSubmit={event=>{event.preventDefault();setNotice('');setPage(0);if(scopeMatches)void query.refetch();else setApplied({...draft});}}>
      <label>B2B broker<select aria-label="B2B broker" disabled={posting} required value={draft.brokerId} onChange={e=>{setDraft({...draft,brokerId:e.target.value});setNotice('');}}><option value="">Choose a broker…</option>{reference.data?.data[0]?.brokers.map(b=><option key={b.id} value={b.id}>{b.code} · #{b.id}</option>)}</select></label>
      <label>Market<select aria-label="Market" disabled={posting} required value={draft.marketId} onChange={e=>{setDraft({...draft,marketId:e.target.value});setNotice('');}}><option value="">Choose a market…</option>{reference.data?.data[0]?.markets.map(m=><option key={m.id} value={m.id}>{m.name} · #{m.id}</option>)}</select></label>
      <label>Cancel destination<select aria-label="Cancel destination" disabled={posting} value={mode} onChange={e=>{setMode(e.target.value as ForceCancelMode);setNotice('');}}><option value="market">To market · action 3</option><option value="client">To client · action 4</option><option value="both">To market and client · actions 3 + 4</option></select></label>
      <button className="btn btn--primary" disabled={reference.isPending||query.isFetching||posting}>Find eligible orders</button>
    </form>
    {reference.isError&&<p role="alert">{reference.error.message} <button type="button" onClick={()=>void reference.refetch()}>Retry</button></p>}
    {query.isError&&<p role="alert">{query.error.message}</p>}
    {applied&&!scopeMatches&&<p role="status">Filters changed. Find eligible orders again to prepare a payload for the new scope.</p>}
    <section className="force-cancel-summary"><article><span>Matching orders</span><strong>{ready?rows.length.toLocaleString():'—'}</strong></article><article><span>Destination</span><strong>{mode==='both'?'Market + client':mode==='market'?'Market':'Client'}</strong></article><article><span>Repeat performed actions</span><strong>Yes</strong><small>repeatPerformedActions: true</small></article></section>
    <section className="force-cancel-results"><h2>1. Eligible orders</h2><p>{query.isFetching?'Loading current eligibility…':!applied?'Choose a broker and market, then find eligible orders.':ready?`${rows.length.toLocaleString()} matching orders. Payload includes all results across every page. Select a row to inspect its original FIX message.`:'No current payload. Refresh the selected scope.'}</p>
      {ready&&<><DataTable columns={columns} rows={sorted.slice(page*50,(page+1)*50)} getRowId={r=>String(r.orderID)} sorting={sort} onSortChange={(key,direction)=>{setSort({key,direction});setPage(0);}} caption="Eligible active DMA orders" onRowClick={r=>setExpanded(id=>id===String(r.orderID)?null:String(r.orderID))} expandedRowId={expanded} renderExpandedRow={r=><pre>{r.newOrderFIXMessage??'Raw FIX is unavailable for this record or permission scope.'}</pre>}/>
        {!rows.length&&<p>No eligible orders match this broker and market. Adjust the filters above.</p>}
        <div className="force-cancel-pagination"><button className="btn btn--secondary" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(rows.length/50))}</span><button className="btn btn--secondary" disabled={(page+1)*50>=rows.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></>}
    </section>
    <section className="force-cancel-results"><header><div><h2>2. Cancellation API payload</h2><p>{ready?`${rows.length} unique order IDs · actions ${mode==='both'?'[3, 4]':mode==='market'?'[3]':'[4]'} · snapshot from ${new Date(query.data.lastUpdatedUtc).toLocaleString(undefined,{timeZone:'Africa/Cairo'})+' Cairo'}`:'Run the order query to prepare JSON.'}</p></div><div><button type="button" className="btn btn--secondary" disabled={!ready||!rows.length} onClick={()=>void copy()}>Copy JSON</button><button type="button" className="btn btn--primary" disabled={!ready||!rows.length} onClick={download}>Download JSON</button></div></header>
      <label className="force-cancel-payload">API request body<textarea aria-label="API request body" readOnly value={ready?payload:''} placeholder="The complete JSON array will appear here." spellCheck={false}/></label>
      <p>Eligibility can change after this snapshot. Refresh before operational use. Copy the JSON or use the reviewed API POST below.</p>{notice&&<p role="status">{notice}</p>}
    </section>
    <ForceCancelDeliveryPanel key={user?.id} brokerId={applied?.brokerId??''} marketId={applied?.marketId??''} orderIDs={rows.map(row=>row.orderID)} mode={mode} ready={ready} previewVersion={query.dataUpdatedAt} onBusyChange={setPosting}/>
  </div>;
}
