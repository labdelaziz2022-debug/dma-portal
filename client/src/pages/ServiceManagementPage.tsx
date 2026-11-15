import {PortalSelect} from '../components/PortalSelect';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchServiceManagement, saveService, deleteService, testService, statusLabel, type ServiceConfig, type MonitoredService } from '../api/screens/serviceMonitoring';
import { useAuth } from '../context/AuthContext';
import { ScreenHeader } from '../components/ScreenHeader';
import { SearchField } from '../components/SearchField';
import { ErrorBanner } from '../components/ErrorBanner';
import { DataTable, type ColumnDef } from '../components/DataTable';
import './ServiceMonitoring.css';
const defaults=():ServiceConfig=>({sourceType:'auto',id:'',revision:0,name:'',category:'General',url:'',metric:'',selectors:{},tokenEnv:'',intervalSeconds:10,reminderSeconds:60,enabled:true,allDay:true,from:'08:00',to:'17:00',timeZone:'Africa/Cairo',days:[0,1,2,3,4,5,6],sound:true,notifications:true});
export function ServiceManagementPage({embedded=false}:{embedded?:boolean}={}){
 const {user}=useAuth(),queryClient=useQueryClient();
 const query=useQuery({queryKey:['service-management',user?.id],queryFn:({signal})=>fetchServiceManagement(signal),refetchInterval:10000,staleTime:2000});
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[draft,setDraft]=useState<ServiceConfig|null>(null),[labels,setLabels]=useState('{}'),[error,setError]=useState(''),[message,setMessage]=useState(''),[testResult,setTestResult]=useState(''),[busy,setBusy]=useState(false);
 const services=(query.data?.services??[]).filter(service=>(!category||service.category===category)&&`${service.name} ${service.category} ${service.metric}`.toLowerCase().includes(search.toLowerCase()));
 const edit=(service?:MonitoredService)=>{setDraft(service?{sourceType:service.sourceType??'prometheus',id:service.id,revision:service.revision,name:service.name,category:service.category,url:service.url,metric:service.metric,selectors:service.selectors,tokenEnv:service.tokenEnv,intervalSeconds:service.intervalSeconds,reminderSeconds:service.reminderSeconds,enabled:service.enabled,allDay:service.allDay,from:service.from,to:service.to,timeZone:service.timeZone,days:service.days,sound:service.sound,notifications:service.notifications}:defaults());setLabels(JSON.stringify(service?.selectors??{},null,2));setError('');setTestResult('');setMessage('');};
 const field=<K extends keyof ServiceConfig>(key:K,value:ServiceConfig[K])=>{setDraft(current=>current?{...current,[key]:value}:current);setTestResult('');};
 const payload=()=>{if(!draft)throw Error('Choose a service.');let selectors:Record<string,string>;try{selectors=JSON.parse(labels);}catch{throw Error('Selectors must be valid JSON.');}return {...draft,selectors};};
 const refresh=async()=>{await Promise.all([queryClient.invalidateQueries({queryKey:['service-management']}),queryClient.invalidateQueries({queryKey:['service-monitoring']})]);};
 const save=async()=>{setBusy(true);setError('');setMessage('');try{const next=await saveService(payload());setDraft(null);setMessage(`${next.name} saved. Monitoring uses the next scheduled check.`);await refresh();}catch(e){setError(e instanceof Error?e.message:'Save failed.');}finally{setBusy(false);}};
 const test=async()=>{setBusy(true);setError('');setTestResult('');try{const result=await testService(payload());setTestResult(result.value===null?'Outside session · no alert':`Endpoint checked · value ${result.value} · ${statusLabel(result.status)}`);}catch(e){setError(e instanceof Error?e.message:'Endpoint test failed.');}finally{setBusy(false);}};
 const remove=async(service:MonitoredService)=>{setBusy(true);setError('');try{await deleteService(service);if(draft?.id===service.id)setDraft(null);await refresh();setMessage(`${service.name} deleted; its prior status changes remain in history.`);}catch(e){setError(e instanceof Error?e.message:'Delete failed.');}finally{setBusy(false);}};
 const serviceColumns:ColumnDef<MonitoredService>[]=[
  {key:'service',label:'Service / category',render:service=><><strong>{service.name}</strong><small className="service-category-label">{service.category}</small></>,sortAccessor:service=>service.name},
  {key:'url',label:'Metrics endpoint',render:service=><span className="service-long-value">{service.url}</span>,sortAccessor:service=>service.url},
  {key:'metric',label:'Metric',render:service=><span className="service-long-value">{service.metric}</span>,sortAccessor:service=>service.metric},
  {key:'interval',label:'Check interval',render:service=>`${service.intervalSeconds}s`,sortAccessor:service=>service.intervalSeconds},
  {key:'status',label:'Status',render:service=><span className={`service-status status-${service.status}`}>{statusLabel(service.status)}</span>,sortAccessor:service=>service.status},
  {key:'actions',label:'Actions',render:service=><div className="service-row-actions"><button className="btn btn--secondary" disabled={busy} onClick={()=>edit(service)} aria-label={`Edit ${service.name}`}>Edit</button><button className="btn btn--ghost" disabled={busy} onClick={()=>void remove(service)} aria-label={`Delete ${service.name}`}>Delete</button></div>}
 ];
 return <div className="service-page operations-workspace">
  {!embedded&&<ScreenHeader title="Manage Services" lastUpdatedUtc={query.data?.lastUpdatedUtc} isRefreshing={query.isFetching} onRefresh={()=>void query.refetch()}/>}
  <p className="service-intro">Configure metrics or session APIs, monitoring windows and outage alerts.</p>
  <div className="service-toolbar"><SearchField label="Search managed services" value={search} onChange={setSearch} placeholder="Name, category or metric…"/><label>Category<PortalSelect value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{query.data?.categories.map(value=><option key={value}>{value}</option>)}</PortalSelect></label><Link className="btn btn--secondary" to="/service-monitoring">Live monitoring</Link><button className="btn btn--primary" onClick={()=>edit()}>+ Add service</button></div>
  {(error||query.error)&&<ErrorBanner message={error||(query.error instanceof Error?query.error.message:'Service configuration is unavailable.')}/>}{message&&<p className="service-notice" role="status">{message}</p>}
  <div className={`service-management-layout${draft?' has-editor':''}`}>
   <section className="service-panel"><div className="service-section-heading"><h2>Configured services</h2><span>{services.length} shown</span></div><DataTable caption="Configured services" columns={serviceColumns} rows={services} getRowId={service=>service.id}/><p className="service-footnote">Categories are managed by assignment: type a new category in the editor to create it, or choose an existing one. Up to 100 services.</p></section>
   {draft&&<section className="service-panel service-editor" aria-label="Service editor"><header><h2>{draft.id?'Edit service':'Add service'}</h2><button type="button" className="btn btn--ghost" disabled={busy} onClick={()=>setDraft(null)} aria-label="Close service editor">×</button></header>
    <form onSubmit={e=>{e.preventDefault();void save();}}>
     <label>Service name<input required maxLength={100} value={draft.name} onChange={e=>field('name',e.target.value)}/></label>
     <label>Category<input aria-label="Category" list="service-categories" required maxLength={60} value={draft.category} onChange={e=>field('category',e.target.value)} placeholder="Routers, Gateways, Post-trade…"/><datalist id="service-categories">{query.data?.categories.map(value=><option key={value}>{value}</option>)}</datalist></label>
     <label>Endpoint format<PortalSelect value={draft.sourceType??'prometheus'} onChange={e=>{field('sourceType',e.target.value as ServiceConfig['sourceType']);setLabels('{}');}}><option value="auto">Auto-detect JSON / metrics</option><option value="prometheus">Prometheus metrics</option><option value="session-json">Session JSON API</option></PortalSelect></label>
     <label>Endpoint URL<input type="url" required value={draft.url} onChange={e=>field('url',e.target.value)} placeholder="https://service.internal/metrics"/></label>
     {draft.sourceType!=='session-json'&&<><label>Metric name<input required={(draft.sourceType??'prometheus')==='prometheus'} value={draft.metric} onChange={e=>field('metric',e.target.value)} placeholder="FDSInBoundRouter_ConnectionStatus"/></label>
     <small>Choose the live status metric. ConnectedDuringSession may describe an earlier connection, so verify its meaning with the service owner.</small></>}
     {draft.sourceType==='session-json'&&<p className="service-notice">Alerts only during session time: state 0 or 0.5 alerts; state 1 is connected. Outside session time: no alert.</p>}
     <details><summary>Session / metric selectors and authentication</summary><label>Selectors (JSON)<textarea value={labels} onChange={e=>{setLabels(e.target.value);setTestResult('');}} placeholder={draft.sourceType==='session-json'?'{"key":"Market","sender":"208","target":"ADX"}':'{"instance":"router-1"}'}/></label><label>Bearer credential environment reference<input value={draft.tokenEnv} onChange={e=>field('tokenEnv',e.target.value)} placeholder="SERVICE_MONITOR_TOKEN_ROUTER"/></label><small>Leave blank when authentication is not required. Enter only a dedicated environment-variable name, never the token itself. Credentials require HTTPS. Hosts must be approved in SERVICE_MONITOR_ALLOWED_HOSTS on the backend.</small></details>
     <button className="btn btn--secondary" type="button" disabled={busy} onClick={()=>void test()}>{busy?'Working…':'Test endpoint'}</button>{testResult&&<p className="service-notice" role="status">{testResult}</p>}
     <div className="service-editor-pair"><label>Check every (seconds)<input required type="number" min={5} max={3600} value={draft.intervalSeconds} onChange={e=>field('intervalSeconds',Number(e.target.value))}/></label><label>Repeat alert (seconds)<input required type="number" min={15} max={3600} value={draft.reminderSeconds} onChange={e=>field('reminderSeconds',Number(e.target.value))}/></label></div>
     <div className="service-status-map"><span className="status-connected">1 · Connected</span><span className="status-reconnecting">0.5 · Reconnecting</span><span className="status-disconnected">0 · Critical immediately</span></div>
     <label className="service-checkbox"><input type="checkbox" checked={draft.enabled} onChange={e=>field('enabled',e.target.checked)}/>Monitoring enabled</label>
     <label className="service-checkbox"><input type="checkbox" checked={draft.allDay} onChange={e=>field('allDay',e.target.checked)}/>Monitor 24 hours on selected days</label>
     <label>Monitoring time zone<input required value={draft.timeZone} onChange={e=>field('timeZone',e.target.value)} placeholder="Africa/Cairo"/></label>
     <div className="service-editor-pair"><label>Active from<input type="time" disabled={draft.allDay} value={draft.from} onChange={e=>field('from',e.target.value)}/></label><label>Active until<input type="time" disabled={draft.allDay} value={draft.to} onChange={e=>field('to',e.target.value)}/></label></div>
     <fieldset className="service-days"><legend>Active days</legend>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,index)=><label key={day}><input type="checkbox" checked={draft.days.includes(index)} onChange={e=>field('days',e.target.checked?[...draft.days,index]:draft.days.filter(value=>value!==index))}/>{day}</label>)}</fieldset>
     <label className="service-checkbox"><input type="checkbox" checked={draft.notifications} onChange={e=>field('notifications',e.target.checked)}/>Browser notifications</label><label className="service-checkbox"><input type="checkbox" checked={draft.sound} onChange={e=>field('sound',e.target.checked)}/>Alert sound</label><small>Disconnected alerts start on the first observed 0; no grace delay. Acknowledgement silences reminders for the current state. Recovery clears the incident.</small>
     <footer><button type="button" className="btn btn--secondary" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button><button type="submit" className="btn btn--primary" disabled={busy}>{busy?'Saving…':'Save service'}</button></footer>
    </form>
   </section>}
  </div>
 </div>;
}
