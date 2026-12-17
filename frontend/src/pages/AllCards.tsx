import {ApiMonitorCards} from "../components/ApiMonitorCards";
import {Link} from 'react-router-dom';
import {useMonitoringAlerts} from '../context/MonitoringAlertsContext';

export function AllCards(){
 const {cards,ringingEvents,pendingEvents,apiRejectionPendingCount,apiRejections,apiRejectionsError,isLoading,pollingError}=useMonitoringAlerts();
 const panels=cards.map(card=>({
   id:card.id,title:card.title,path:'/monitoring/'+encodeURIComponent(card.id),
   count:card.rowCount,error:Boolean(card.error),
   ringing:ringingEvents.filter(event=>event.cardId===card.id).length,
   pending:pendingEvents.filter(event=>event.cardId===card.id).length,
 }));
 panels.unshift({id:'api-rejections',title:'Rejected Orders API',path:'/monitoring?apiRejectedOrders=1',
   count:apiRejections?.data.length??0,error:apiRejectionsError,
   ringing:apiRejectionPendingCount,pending:apiRejectionPendingCount});
 panels.sort((a,b)=>b.ringing-a.ringing||b.pending-a.pending);
 return <section>
  <h1>All Cards</h1>
  {isLoading&&<p>Loading cards…</p>}
  {pollingError&&<p role="alert">Refresh failed. Counts may be out of date.</p>}
  <div className="card-wall">{panels.map(panel=>
   <Link key={panel.id} to={panel.path} data-ringing={panel.ringing>0}>
    <strong>{panel.title}</strong>
    <span>{panel.error?'Query error':panel.count+' rows'}</span>
    <b>{panel.ringing?panel.ringing+' ringing':panel.pending?panel.pending+' pending':'No pending alerts'}</b>
   </Link>)}<ApiMonitorCards wall/></div>
 </section>;
}
