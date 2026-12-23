import {PortalSelect} from '../components/PortalSelect';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useServiceMonitoring } from '../context/ServiceMonitoringContext';
import { statusLabel, type ServiceStatus } from '../api/screens/serviceMonitoring';
import { ScreenHeader } from '../components/ScreenHeader';
import { SearchField } from '../components/SearchField';
import { ErrorBanner } from '../components/ErrorBanner';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { EmptyState } from '../components/EmptyState';
import { DataTable, type ColumnDef } from '../components/DataTable';
import type { ServiceEvent } from '../api/screens/serviceMonitoring';
import './ServiceMonitoring.css';
const elapsed=(since:string|null,now:number)=>{if(!since)return'Not checked';const seconds=Math.max(0,Math.floor((now-Date.parse(since))/1000));return seconds<60?`${seconds}s`:seconds<3600?`${Math.floor(seconds/60)}m ${seconds%60}s`:`${Math.floor(seconds/3600)}h ${Math.floor(seconds%3600/60)}m`;};
export function ServiceMonitoringPage(){
 const monitor=useServiceMonitoring(),[params,setParams]=useSearchParams();
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[status,setStatus]=useState(''),[grouped,setGrouped]=useState(true),[history,setHistory]=useState<string|null>(null),[now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const serviceFilter=params.get('service');
 const services=(monitor.data?.services??[]).filter(item=>(!serviceFilter||item.id===serviceFilter)&&(!category||item.category===category)&&(!status||item.status===status)&&`${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase()));
 const categories=grouped?[...new Set(services.map(item=>item.category))].sort():['All services'];

 const knownIds=new Set((monitor.data?.services??[]).map(service=>service.id));
 const visibleIds=new Set(services.map(service=>service.id));
 const events=(monitor.data?.events??[]).filter(item=>(!history||item.serviceId===history)&&(visibleIds.has(item.serviceId)||(!knownIds.has(item.serviceId)&&!serviceFilter&&(!category||item.category===category)&&(!status||item.status===status)&&`${item.serviceName} ${item.category}`.toLowerCase().includes(search.toLowerCase()))));
 const eventColumns:ColumnDef<ServiceEvent>[]=[
  {key:'time',label:'Time',render:event=>new Date(event.atUtc).toLocaleString(),sortAccessor:event=>event.atUtc},
  {key:'service',label:'Service',render:event=>event.serviceName,sortAccessor:event=>event.serviceName},
  {key:'category',label:'Category',render:event=>event.category,sortAccessor:event=>event.category},
  {key:'event',label:'Event',render:event=><span className={`service-status status-${event.status}`}>{event.status==='connected'&&['disconnected','reconnecting','unavailable'].includes(event.previous)?'Recovered':statusLabel(event.status)}</span>,sortAccessor:event=>event.status},
  {key:'ack',label:'Acknowledgement',render:event=>event.ack?`${event.ack.displayName} · ${new Date(event.ack.atUtc).toLocaleString()}`:event.incidentId?'Not acknowledged':'—',sortAccessor:event=>event.ack?.atUtc??''}
 ];
 return <div className="service-page operations-workspace">
  <ScreenHeader title="Service Monitoring" lastUpdatedUtc={monitor.data?.lastUpdatedUtc} isRefreshing={false} onRefresh={monitor.refresh} error={monitor.isError}/>
  <p className="service-intro">Live session status · sender → target · state/type names are configured in Manage Services.</p>
  <div className="service-toolbar"><SearchField label="Search services" value={search} onChange={setSearch} placeholder="Find a service or category…"/><label>Category<PortalSelect value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{monitor.data?.categories.map(value=><option key={value}>{value}</option>)}</PortalSelect></label><label>Status<PortalSelect value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{(['connected','reconnecting','disconnected','unavailable','inactive','paused','checking'] as ServiceStatus[]).map(value=><option value={value} key={value}>{statusLabel(value)}</option>)}</PortalSelect></label><label className="service-checkbox"><input type="checkbox" checked={grouped} onChange={e=>setGrouped(e.target.checked)}/>Group by category</label></div>
  {serviceFilter&&<button className="btn btn--ghost" onClick={()=>setParams({})}>Show all services ×</button>}
  <div className="service-alert-controls"><button className="btn btn--secondary" onClick={()=>void(monitor.alertsEnabled?monitor.disableAlerts():monitor.enableAlerts())}>{monitor.alertsEnabled?'Disable sound & browser alerts':'Enable sound & browser alerts'}</button><small>{monitor.alertMessage||'Visual alerts are always shown. Enable sound/notifications for this browser; keep the portal open.'}</small></div>
  {monitor.isError&&<ErrorBanner message="Disconnected from the monitoring backend. Displayed service values may be stale." onRetry={monitor.refresh}/>}{monitor.data?.monitorError&&<ErrorBanner message={monitor.data.monitorError}/>}
  <section className="service-kpis" aria-label="Matching service counts">{[['Matching services',services.length],['Connected',services.filter(s=>s.status==='connected').length],['Reconnecting',services.filter(s=>s.status==='reconnecting').length],['Disconnected',services.filter(s=>s.status==='disconnected').length],['Unavailable',services.filter(s=>s.status==='unavailable').length]].map(([label,value])=><article key={label}><span>{label}</span><strong>{value}</strong></article>)}</section>
  {monitor.isPending&&<LoadingSkeleton rows={5}/>}
  {monitor.data&&!services.length&&<EmptyState title="No matching services" message={monitor.data.services.length?'Adjust the search, category or status.':'Add a service in Manage services to start monitoring.'} actionLabel="Clear filters" onAction={()=>{setSearch('');setCategory('');setStatus('');setParams({});}}/>}
  {categories.map(group=><section key={group} className="service-category"><h2>{group} <small>{services.filter(s=>!grouped||s.category===group).length} services</small></h2><div className="service-grid">{services.filter(s=>!grouped||s.category===group).map(service=><article className={`service-tile status-${service.status}`} key={service.id}>
   <header><div><h3>{service.name}</h3><small>{service.apiName??service.category}{service.key?` · ${service.key}`:''}</small></div><span className={`service-status status-${service.status}`}>{statusLabel(service.status)}</span></header>
   <div className="service-tile-body"><div><small>{service.stateLabel??(service.error?'Last observed value':'Metric value')}</small><strong className="service-metric-value">{service.value??'—'}</strong><b>{service.status==='disconnected'?'Down for':service.status==='connected'?'Stable for':'In state for'} {elapsed(service.sinceUtc,now)}</b>{service.ack&&<small>Acknowledged by {service.ack.displayName}</small>}</div><dl>{service.isSessionTime!==undefined&&<><dt>Session time</dt><dd className={service.isSessionTime?'status-connected':'status-inactive'}>{service.isSessionTime?'Yes':'No'}</dd><dt>Type</dt><dd>{service.typeLabel??'—'} · {service.type??'—'}</dd><dt>Schedule enabled</dt><dd>{service.isUsingSchedule===null?'—':service.isUsingSchedule?'Yes':'No'}</dd><dt>Sequence in / out</dt><dd>{service.inSeqNum??'—'} / {service.outSeqNum??'—'}</dd></>}<dt>Last check</dt><dd>{service.checkedAtUtc?`${elapsed(service.checkedAtUtc,now)} ago`:'Waiting'}</dd><dt>Check interval</dt><dd>{service.intervalSeconds}s</dd><dt>Polling window</dt><dd>{service.allDay?'24 hours':`${service.from}–${service.to}`} · {service.timeZone}</dd><dt>Reminders</dt><dd>{service.ack?'Acknowledged':`Every ${service.reminderSeconds}s`}</dd></dl></div>
   {service.error&&<p className="service-error-note">{service.error}</p>}<div className="service-timeline" aria-label="Recent status changes">{service.history.map(event=><i key={event.id} className={`status-${event.status}`} title={`${statusLabel(event.status)} · ${new Date(event.atUtc).toLocaleString()}`}/>)}</div>
   <footer><button className="btn btn--secondary" onClick={()=>{setHistory(service.id);document.getElementById('service-events')?.scrollIntoView({behavior:'smooth'});}}>History</button></footer>
  </article>)}</div></section>)}
  <section id="service-events" className="service-panel"><div className="service-section-heading"><h2>Recent status changes</h2>{history&&<button className="btn btn--ghost" onClick={()=>setHistory(null)}>All matching history ×</button>}</div><DataTable caption="Recent service status changes" columns={eventColumns} filterRows={events} rows={events.slice(0,100)} getRowId={event=>event.id}/><p className="service-footnote">Latest 100 matching changes from the 200 most recent events. Outside active hours is inactive, not a confirmed outage. Acknowledgement silences shared reminders without changing service status.</p></section>
 </div>;
}
