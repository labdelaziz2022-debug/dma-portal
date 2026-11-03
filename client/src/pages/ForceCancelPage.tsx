import { useSearchParams } from 'react-router-dom';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import { ActionIcon } from '../components/ActionIcon';
import {forceCancelScopeMatches,forceCancelOptions,type ForceCancelAvailability,type ForceCancelScope} from '../lib/forceCancelFilters';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { OperationsHeader } from '../components/OperationsWorkspace';
import { forceCancelPayload, type ForceCancelMode } from '../lib/forceCancel';
import './ForceCancelPage.css';
import { ForceCancelDeliveryPanel } from '../components/ForceCancelDeliveryPanel';

interface Order {clientName?:string|null;orderID:number;marketId:number;securityId:string;price:string;quantity:string;executedQuantity:string;orderStatus:string;fixStatus:string;side:string;account:string;orderDateTime:string;broker:string;rejectReason:string|null;sedol:string;isin:string;exchangeSymbol:string;bloomberg:string;newOrderFIXMessage:string|null}
interface Result {data:Order[];totalCount:number;lastUpdatedUtc:string;rawFixAvailable:boolean}
interface Reference {availability:ForceCancelAvailability[];hubs:{id:number;name:string}[];brokers:{id:number;code:string}[];markets:{id:number;name:string}[]}
export function ForceCancelPage(){
  const {user}=useAuth();
  const [searchParams] = useSearchParams();
  const requestedOrderId = searchParams.get("orderId") ?? "";
  const brokerDirectory=useBrokerIdentities(),[brokerSearch,setBrokerSearch]=useState('');
  const [draft,setDraft]=useState<ForceCancelScope>({hubId:'all',brokerId:requestedOrderId?'all':'',marketId:requestedOrderId?'all':'',selectionMode:requestedOrderId?'single':'batch',orderId:requestedOrderId}),[applied,setApplied]=useState<typeof draft|null>(null);
  const [mode,setMode]=useState<ForceCancelMode>('market'),[page,setPage]=useState(0),[notice,setNotice]=useState(''),[expanded,setExpanded]=useState<string|null>(null);
  const [posting,setPosting]=useState(false);
  const [sort,setSort]=useState({key:'marketId',direction:'asc' as 'asc'|'desc'});
  const single=draft.selectionMode==='single';
  const reference=useQuery({enabled:!single,queryKey:['force-cancel-reference',user?.id],queryFn:({signal})=>apiRequest<{data:Reference[]}>('/api/screens/force-cancel/reference',{signal})});
  const query=useQuery({queryKey:['force-cancel-orders',user?.id,applied],enabled:!!applied,queryFn:async({signal})=>{const result=await apiRequest<Result>('/api/screens/force-cancel/orders',{signal,params:applied?{...applied}:{}});if(!Array.isArray(result.data)||result.totalCount!==result.data.length)throw Error('The order result is incomplete. Refresh before preparing a payload.');forceCancelPayload(result.data.map(row=>row.orderID),'market');if(applied?.selectionMode==='single'&&(result.data.length>1||result.data.some(row=>row.orderID!==Number(applied.orderId))))throw Error('The single-order result does not match the requested ID. No payload was prepared.');return result;},refetchOnWindowFocus:false,refetchOnReconnect:false,staleTime:0});
  const available=reference.data?.data[0];
  const options=forceCancelOptions(available?.availability??[],draft);
  const scopeMatches=forceCancelScopeMatches(applied,draft);
  const ready=scopeMatches&&options.valid&&(single||reference.isSuccess&&!reference.isFetching)&&query.isSuccess&&!query.isFetching;
  const rows=useMemo(()=>ready?query.data.data:[],[ready,query.data]);
  const payload=useMemo(()=>JSON.stringify(forceCancelPayload(rows.map(row=>row.orderID),mode),null,2),[rows,mode]);
  const columns=useMemo<ColumnDef<Order>[]>(()=>[
    {key:'orderID',label:'Order ID',render:r=>r.orderID,sortAccessor:r=>r.orderID},
    ...(['clientName','marketId','broker','bloomberg','side','quantity','executedQuantity','price','orderStatus','fixStatus','account','orderDateTime','securityId','sedol','isin','exchangeSymbol','rejectReason'] as const).map(key=>({key,label:({clientName:'End client',marketId:'Market',executedQuantity:'Executed quantity',orderStatus:'Order status',fixStatus:'FIX status',orderDateTime:'Order time',securityId:'Security ID',exchangeSymbol:'Exchange symbol',rejectReason:'Rejection reason'} as Record<string,string>)[key]??key.charAt(0).toUpperCase()+key.slice(1),render:(row:Order)=>row[key]??'—',sortAccessor:(row:Order)=>['quantity','executedQuantity','price','marketId'].includes(key)?Number(row[key]):String(row[key]??'')})),
  ],[]);
  const sorted=useMemo(()=>{const accessor=columns.find(col=>col.key===sort.key)?.sortAccessor??((r:Order)=>r.orderID);return[...rows].sort((a,b)=>{const x=accessor(a),y=accessor(b);return(x===y?0:x>y?1:-1)*(sort.direction==='asc'?1:-1)||a.marketId-b.marketId||b.orderID-a.orderID;});},[rows,sort,columns]);
  async function copy(){setNotice('');try{await navigator.clipboard.writeText(payload);setNotice(`Copied ${rows.length} orders. Copying does not send a request.`);}catch{setNotice('Clipboard unavailable. Use Download JSON or select and copy the payload.');}}
  function download(){const url=URL.createObjectURL(new Blob([payload],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=`force-cancel-${applied?.hubId}-${applied?.brokerId}-${applied?.marketId}-${mode}.json`;link.click();URL.revokeObjectURL(url);setNotice('JSON downloaded. Downloading does not send a request.');}
  return <div className="ops-screen force-cancel-page">
    <OperationsHeader title="Force-cancel preparation" onRefresh={()=>{if(scopeMatches)void query.refetch();if(!single)void reference.refetch();}} error={query.isError||!single&&reference.isError} isRefreshing={query.isFetching||posting} lastUpdatedUtc={ready?query.data.lastUpdatedUtc:undefined}/>
    <div className="force-cancel-info"><span className="force-cancel-kicker">ORDER OPERATIONS / CONTROLLED ACTION</span><div className="force-cancel-intro"><div><h1>Cancellation workspace</h1><p>Prepare, inspect and explicitly review cancellation requests before dispatch. Preview and export never send orders.</p></div><span className="force-cancel-policy">Protected broker <strong>40333</strong> excluded</span></div></div>
    <div className="force-cancel-selection-mode" role="group" aria-label="Cancellation selection"><button type="button" className="btn btn--secondary" aria-pressed={!single} disabled={posting} onClick={()=>setDraft({hubId:'all',brokerId:'',marketId:'',selectionMode:'batch',orderId:''})}>Batch orders</button><button type="button" className="btn btn--secondary" aria-pressed={single} disabled={posting} onClick={()=>setDraft({hubId:'all',brokerId:'all',marketId:'all',selectionMode:'single',orderId:''})}>Single order</button></div>
    <form className="force-cancel-filters" onSubmit={event=>{event.preventDefault();if(!options.valid||!single&&reference.isFetching)return;setNotice('');setPage(0);if(scopeMatches)void query.refetch();else setApplied({...draft});}}>
      <div className="force-cancel-filter-heading"><ActionIcon name="filter"/><div><h2>{single?'Find one order':'Choose orders'}</h2></div></div>
      {single?<label>Order ID<input aria-label="Exact order ID" inputMode="numeric" pattern="[0-9]+" required autoComplete="off" value={draft.orderId??''} disabled={posting} onChange={e=>{setDraft({...draft,orderId:e.target.value});setNotice('');}} placeholder="Enter one order ID"/></label>:<>
      <label>B2B hub<select aria-label="B2B hub" disabled={posting||reference.isFetching} value={draft.hubId} onChange={e=>{setDraft({hubId:e.target.value,brokerId:'',marketId:'',selectionMode:'batch',orderId:''});setNotice('');}}><option value="all">Select all hubs</option>{available?.hubs.map(h=><option key={h.id} value={h.id}>{h.name} · #{h.id}</option>)}</select></label>
      <label>Find broker by code, IB or adviser<input aria-label="Find cancellation broker" value={brokerSearch} onChange={e=>setBrokerSearch(e.target.value)} placeholder="Code, international broker or adviser" disabled={posting}/></label>
      <label>B2B broker <small>{options.brokers.length} available</small><select aria-label="B2B broker" disabled={posting||reference.isFetching||!options.brokers.length} required value={draft.brokerId} onChange={e=>{setDraft({...draft,brokerId:e.target.value,marketId:''});setNotice('');}}><option value="">Choose a broker…</option>{options.brokers.length>0&&<option value="all">Select all brokers in selected hub</option>}{options.brokers.filter(b=>!brokerSearch||String(b.id)===draft.brokerId||brokerDirectory.label(b.code).toLowerCase().includes(brokerSearch.toLowerCase())).map(b=><option key={b.id} value={b.id}>{brokerDirectory.label(b.code)} · #{b.id}</option>)}</select></label>
      <label>Market <small>{options.marketIds.length} available</small><select aria-label="Market" disabled={posting||reference.isFetching||!options.marketIds.length} required value={draft.marketId} onChange={e=>{setDraft({...draft,marketId:e.target.value});setNotice('');}}><option value="">{draft.brokerId?'Choose a market…':'Choose brokers first…'}</option>{options.marketIds.length>0&&<option value="all">Select all available markets</option>}{options.marketIds.map(id=><option key={id} value={id}>{available?.markets.find(m=>m.id===id)?.name??`Market ${id}`} · #{id}</option>)}</select></label>
      </>}
      <label>Cancel destination<select aria-label="Cancel destination" disabled={posting} value={mode} onChange={e=>{setMode(e.target.value as ForceCancelMode);setNotice('');}}><option value="market">To market · action 3</option><option value="client">To client · action 4</option><option value="both">To market and client · actions 3 + 4</option></select></label>
      <button className="btn btn--primary" disabled={!options.valid||!single&&reference.isFetching||query.isFetching||posting}><ActionIcon name="search"/>{single?'Find order':'Find eligible orders'}</button>
      <p className="force-cancel-filter-note">{single?'Exact ID · eligibility and broker policy apply.':reference.isFetching?'Checking available orders…':options.valid?`${options.orderCount.toLocaleString()} eligible orders in the selected scope at the filter snapshot. Find orders to review the current payload.`:available&&!available.availability.length?'No eligible orders are currently available in your permitted scope.':'Choose brokers and markets to prepare a preview.'}</p>
    </form>
    {!single&&reference.isError&&<p role="alert">{reference.error.message} <button type="button" onClick={()=>void reference.refetch()}>Retry</button></p>}
    {query.isError&&<p role="alert">{query.error.message}</p>}
    {applied&&!scopeMatches&&<p role="status">Filters changed. Find eligible orders again to prepare a payload for the new scope.</p>}
    <div className="force-cancel-workspace"><div className="force-cancel-main"><section className="force-cancel-results force-cancel-order-panel"><h2>Eligible orders preview</h2><p>Review the matching orders and inspect the original FIX message by selecting a row.</p></section>
    <section className="force-cancel-results force-cancel-order-results"><h2>Eligible orders</h2><p>{query.isFetching?'Loading current eligibility…':!applied?'Choose a scope and find eligible orders.':ready?`${rows.length.toLocaleString()} eligible orders · all matching pages included.`:'No current payload. Refresh the selected scope.'}</p>
      {ready&&<><DataTable columns={columns} rows={sorted.slice(page*50,(page+1)*50)} getRowId={r=>String(r.orderID)} sorting={sort} onSortChange={(key,direction)=>{setSort({key,direction});setPage(0);}} caption="Eligible active DMA orders" onRowClick={r=>setExpanded(id=>id===String(r.orderID)?null:String(r.orderID))} expandedRowId={expanded} renderExpandedRow={r=><pre>{r.newOrderFIXMessage??'Raw FIX is unavailable for this record or permission scope.'}</pre>}/>
        {!rows.length&&<p>No eligible orders match this scope. Adjust the filters above.</p>}
        <div className="force-cancel-pagination"><button className="btn btn--secondary" disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(rows.length/50))}</span><button className="btn btn--secondary" disabled={(page+1)*50>=rows.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></>}
    </section>
    </div><aside className="force-cancel-review" aria-label="Cancellation request review"><div className="force-cancel-review-heading"><span className="force-cancel-kicker">REQUEST REVIEW</span><h2>Cancellation summary</h2><p>Only the orders in the validated preview can be submitted.</p></div><section className="force-cancel-summary"><article><span>Matching orders</span><strong>{ready?rows.length.toLocaleString():'—'}</strong></article><article><span>Destination</span><strong>{mode==='both'?'Market + client':mode==='market'?'Market':'Client'}</strong></article><article><span>Repeat performed actions</span><strong>Yes</strong><small>repeatPerformedActions: true</small></article></section><section className="force-cancel-results force-cancel-payload-panel"><header><div><h2>Cancellation API payload</h2><p>{ready?`${rows.length} unique order IDs · actions ${mode==='both'?'[3, 4]':mode==='market'?'[3]':'[4]'} · snapshot from ${new Date(query.data.lastUpdatedUtc).toLocaleString(undefined,{timeZone:'Africa/Cairo'})+' Cairo'}`:'Run the order query to prepare JSON.'}</p></div><div><button type="button" className="btn btn--secondary" disabled={!ready||!rows.length} onClick={()=>void copy()}><ActionIcon name="copy"/>Copy JSON</button><button type="button" className="btn btn--primary" disabled={!ready||!rows.length} onClick={download}><ActionIcon name="download"/>Download JSON</button></div></header>
      <details className="force-cancel-json-details"><summary>View complete JSON request body</summary><label className="force-cancel-payload">API request body<textarea aria-label="API request body" readOnly value={ready?payload:''} placeholder="The complete JSON array will appear here." spellCheck={false}/></label></details>
      {notice&&<p role="status">{notice}</p>}
    </section>
    <ForceCancelDeliveryPanel key={user?.id} hubId={applied?.hubId??'all'} brokerId={applied?.brokerId??''} marketId={applied?.marketId??''} selectionMode={applied?.selectionMode??'batch'} orderId={applied?.orderId??''} orderIDs={rows.map(row=>row.orderID)} mode={mode} ready={ready} previewVersion={query.dataUpdatedAt} onBusyChange={setPosting}/></aside></div>
  </div>;
}
