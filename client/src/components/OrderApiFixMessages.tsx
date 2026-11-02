import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {fetchOrderApiFixMessages} from '../api/screens/portalApis';
import {useAuth} from '../context/AuthContext';
import {parseFixTags,formatRawFix,FIX_MESSAGE_TYPES} from '../lib/fixParser';
import {brokerReportingDay} from '../lib/brokerAnalysisPeriod';
import {ActionIcon} from './ActionIcon';
import './PortalApis.css';
export function OrderApiFixMessages({orderId,source,orderTime}:{orderId:string;source:'today'|'historical';orderTime:string}){
 const {user}=useAuth(),today=source==='today'&&orderTime.slice(0,10)===brokerReportingDay(),query=useQuery({queryKey:['order-api-fix',user?.id,user?.role,user?.desks,user?.canRevealNin,source,brokerReportingDay(),orderId],enabled:today,queryFn:({signal})=>fetchOrderApiFixMessages(orderId,signal),staleTime:10000,retry:false});
 const [selectedId,setSelectedId]=useState<string|null>(null);
 const messages=today?query.data?.data??[]:[],selected=messages.find(message=>message.id===selectedId)??messages[0];
 return <section className="order-api-fix order-api-fix--inspector" aria-label={`FIX messages for order ${orderId}`}>
  <header><div><span className="order-fix-eyebrow">Message inspector · Today only</span><h3>FIX messages <span className="order-fix-total">{messages.length}</span></h3></div>{today&&<button type="button" className="btn btn--secondary" disabled={query.isFetching} onClick={()=>void query.refetch()}><ActionIcon name="refresh"/>Refresh FIX messages</button>}</header>
  {!today?<p className="order-fix-empty">The OrderFIXMessages API supports current-day orders only.</p>:<>
   {query.isPending&&<p role="status" className="order-fix-empty">Loading order FIX messages…</p>}
   {query.error&&<p role="alert">{query.error.message}</p>}
   {query.data&&!messages.length&&<p className="order-fix-empty">No FIX messages were returned for this order. Refresh to check again.</p>}
   {query.data&&!query.data.rawFixAvailable&&<p>Raw FIX and client order IDs require account-reveal permission. Message metadata remains visible.</p>}
   {!!messages.length&&<nav className="order-fix-timeline" aria-label="Select FIX message">{messages.map((message,index)=><button type="button" key={message.id} aria-pressed={selected?.id===message.id} onClick={()=>setSelectedId(message.id)} className={`order-fix-step${selected?.id===message.id?' is-selected':''}`}><span className="order-fix-step__top"><span className={`order-fix-direction${message.direction.toLowerCase()==='in'?' is-in':''}`}>{message.direction}</span><span className="mono">{String(index+1).padStart(2,'0')}</span></span><strong>{FIX_MESSAGE_TYPES[message.messageType]??message.messageType}</strong><time>{message.timestamp}</time></button>)}</nav>}
   {selected&&<article className="order-fix-inspector"><div className="order-fix-metadata"><div><span>B2B broker</span><strong>{selected.b2BBrokerCode||'—'}</strong></div><div><span>Client order ID</span><strong>{selected.clOrdID??'Restricted'}</strong></div><div><span>Message type</span><strong>{selected.messageType}</strong></div></div>{selected.fixMessage?<><div className="order-fix-section-heading"><h4>Raw message</h4><span>Scroll horizontally to inspect the complete message</span></div><pre className="order-fix-raw" tabIndex={0} aria-label="Raw FIX message">{formatRawFix(selected.fixMessage)}</pre><div className="order-fix-section-heading"><h4>Decoded tags</h4><span>{parseFixTags(selected.fixMessage).length} fields</span></div><div className="api-fix-tags order-fix-decoded">{parseFixTags(selected.fixMessage).map((tag,index)=><div key={`${tag.tag}-${index}`}><span className="order-fix-tag-number">{tag.tag}</span><strong>{tag.name}</strong><div className="mono">{tag.value}</div>{tag.valueDescription&&<small>{tag.valueDescription}</small>}</div>)}</div></>:<p className="order-fix-empty">Raw FIX is restricted by your account permissions.</p>}</article>}
  </>}
 </section>;
}
