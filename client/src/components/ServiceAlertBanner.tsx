import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useServiceMonitoring } from '../context/ServiceMonitoringContext';
import '../pages/ServiceMonitoring.css';
export function ServiceAlertBanner(){
  const {data,acknowledge}=useServiceMonitoring();
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const down=data?.services.filter(service=>service.status==='disconnected')??[];
  if(!down.length)return data?.monitorError?<aside className="service-critical-banner" role="alert"><strong>Service monitoring needs attention</strong><span>{data.monitorError}</span><Link to="/service-monitoring">View monitoring</Link></aside>:null;
  const pending=down.find(item=>!item.ack&&item.incidentId);
  const accept=async()=>{
    if(!pending?.incidentId)return;
    setBusy(true);setFailed(false);
    try{await acknowledge(pending.id,pending.incidentId);}catch{setFailed(true);}finally{setBusy(false);}
  };
  return <aside className={`service-critical-banner${pending?' is-pending':''}`} role="alert"><strong>CRITICAL · {down.length} service{down.length===1?'':'s'} disconnected</strong><span>{down.slice(0,3).map(item=>item.name).join(' · ')}</span>{pending&&<button type="button" className="btn" disabled={busy} onClick={()=>void accept()}>{busy?'Acknowledging…':`Acknowledge ${pending.name}`}</button>}<Link className="btn" to="/service-monitoring">View service alerts ↗</Link>{failed&&<span>Could not acknowledge. Open service alerts and retry.</span>}</aside>;
}
