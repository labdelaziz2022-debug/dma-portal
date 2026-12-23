import {Link} from 'react-router-dom';
import {useMonitoringAlerts} from '../context/MonitoringAlertsContext';
import {newestRows,rejectionReason} from '../lib/monitoringView';
import {rejectionBroker,rejectionSecurity} from '../lib/rejectionOrders';
import {formatLocalDateTime} from '../lib/time';

export function AllCards(){
 const {ringingEvents,pendingEvents,apiRejectionPendingRows,apiRejectionsError,apiRejectionsLoading,isLoading,pollingError}=useMonitoringAlerts();
 const panels=Array.from(new Set(pendingEvents.map(event=>event.cardId))).map(id=>{
   const events=pendingEvents.filter(event=>event.cardId===id).sort((a,b)=>Date.parse(b.createdAtUtc)-Date.parse(a.createdAtUtc));
   const latest=events[0];
   const rejection=events.find(event=>event.rejectionReason||event.newRows?.some(rejectionReason)||rejectionReason(event.rowPreview??{}));
   const row=newestRows(rejection?.newRows??[]).find(rejectionReason)??rejection?.rowPreview??{};
   return {id,title:latest.cardTitle,path:'/monitoring/'+encodeURIComponent(id)+'?event='+encodeURIComponent(latest.id),
     ringing:ringingEvents.filter(event=>event.cardId===id).length,pending:events.length,
     date:rejection?.createdAtUtc??latest.createdAtUtc,
     detail:[rejectionBroker(row)||rejection?.b2bBroker,rejectionSecurity(row),rejectionReason(row)||rejection?.rejectionReason].filter(Boolean).join(' · ')};
 });
 const api=[...apiRejectionPendingRows].sort((a,b)=>Date.parse(b.orderDateTime)-Date.parse(a.orderDateTime))[0];
 if(api)panels.push({id:'api-rejections',title:'Rejected Orders API',path:'/monitoring?apiRejectedOrders=1',
   ringing:apiRejectionPendingRows.length,pending:apiRejectionPendingRows.length,date:api.orderDateTime,
   detail:[api.b2BBrokerCode,api.bloombergCode||api.ricCode||api.isinCode,api.rejectionReason].filter(Boolean).join(' · ')});
 panels.sort((a,b)=>b.ringing-a.ringing||Date.parse(b.date)-Date.parse(a.date));
 return <section>
  <h1>All Cards · Unacknowledged</h1>
  {(pollingError||apiRejectionsError)?<p role="alert">Refresh failed. Alerts may be incomplete.</p>:
   !panels.length&&<p role="status">{isLoading||apiRejectionsLoading?'Checking alerts…':'No unacknowledged alerts.'}</p>}
  <div className="card-wall">{panels.map(panel=>
   <Link key={panel.id} to={panel.path} data-ringing={panel.ringing>0}>
    <strong>{panel.title}</strong>
    <span>{panel.pending} pending</span>
    <b>{panel.ringing?panel.ringing+' ringing':'Silent'}</b>
    <small>{panel.detail?'Latest rejection':'Latest alert'} · {formatLocalDateTime(panel.date)}</small>
    {panel.detail&&<div>{panel.detail}</div>}
   </Link>)}</div>
 </section>;
}
