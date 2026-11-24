import type { ServiceStatus } from '../api/screens/serviceMonitoring';
/** One decision per incident/state. Acknowledgement never changes health. */
export function serviceAlertKind(service:{status:ServiceStatus;incidentId:string|null;ack:unknown;reminderSeconds:number},previous:string|undefined,lastSent:number|undefined,now:number):'incident'|'recovery'|null {
  const unhealthy=['disconnected','reconnecting','unavailable'];
  if(previous&&unhealthy.includes(previous)&&service.status==='connected')return 'recovery';
  if(service.incidentId&&!service.ack&&unhealthy.includes(service.status)&&(lastSent===undefined||now-lastSent>=service.reminderSeconds*1000))return 'incident';
  return null;
}
