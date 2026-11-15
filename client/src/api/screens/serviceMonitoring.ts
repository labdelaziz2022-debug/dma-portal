import { apiRequest, ApiError } from '../client';
export type ServiceStatus='connected'|'reconnecting'|'disconnected'|'unavailable'|'inactive'|'paused'|'checking';
export interface StateTranslation {label:string;status:'connected'|'disconnected'|'reconnecting'|'inactive'|'unavailable'}
export const initialStateMappings:Record<string,StateTranslation>={'0':{label:'Disconnected',status:'disconnected'},'0.5':{label:'Reconnecting',status:'reconnecting'},'1':{label:'Connected',status:'connected'}};
export interface SessionObservation {key:string;sender:string;target:string;name:string;state:number|null;type:number|null;stateLabel:string;typeLabel:string;isSessionTime:boolean;isUsingSchedule:boolean|null;inSeqNum:number|null;outSeqNum:number|null;status:ServiceStatus;error:string|null}
export interface ServiceConfig {stateMappings?:Record<string,StateTranslation>;typeMappings?:Record<string,string>;sourceType?:'prometheus'|'session-json'|'auto';id:string;revision:number;name:string;category:string;url:string;metric:string;selectors:Record<string,string>;tokenEnv:string;intervalSeconds:number;reminderSeconds:number;enabled:boolean;allDay:boolean;from:string;to:string;timeZone:string;days:number[];sound:boolean;notifications:boolean}
export interface ServiceAck {userId:string;displayName:string;atUtc:string}
export interface ServiceEvent {id:string;serviceId:string;serviceName:string;category:string;atUtc:string;status:ServiceStatus;previous:ServiceStatus;incidentId:string|null;ack:ServiceAck|null}
export interface MonitoredService extends ServiceConfig {sessions?:MonitoredSession[];parentServiceId?:string;apiName?:string;sender?:string;target?:string;key?:string;state?:number|null;type?:number|null;stateLabel?:string;typeLabel?:string;isSessionTime?:boolean;isUsingSchedule?:boolean|null;inSeqNum?:number|null;outSeqNum?:number|null;status:ServiceStatus;value:number|null;checkedAtUtc:string|null;successfulAtUtc:string|null;sinceUtc:string;incidentId:string|null;ack:ServiceAck|null;error:string|null;history:ServiceEvent[]}
export interface ServiceEndpointApproval {url:string;actorId:string;atUtc:string;revision:string}
export type MonitoredSession=SessionObservation & {id:string;incidentId:string|null;ack:ServiceAck|null};
export interface ServiceSnapshot {approvedEndpoints?:ServiceEndpointApproval[];monitorError?:string|null;services:MonitoredService[];events:ServiceEvent[];categories:string[];lastUpdatedUtc:string}
function validSnapshot(value:ServiceSnapshot):ServiceSnapshot {
 if(!value||!Array.isArray(value.services)||!Array.isArray(value.events)||!Array.isArray(value.categories)||typeof value.lastUpdatedUtc!=='string'||value.services.some(item=>!item||typeof item.id!=='string'||typeof item.name!=='string'||typeof item.category!=='string'||!Array.isArray(item.history)||!['connected','reconnecting','disconnected','unavailable','inactive','paused','checking'].includes(item.status)))throw new ApiError('Service monitoring returned an invalid response.',503,null);
 return value;
}
export const fetchServices=async(signal?:AbortSignal)=>validSnapshot(await apiRequest<ServiceSnapshot>('/api/screens/service-monitoring',{signal}));
export const fetchServiceManagement=async(signal?:AbortSignal)=>validSnapshot(await apiRequest<ServiceSnapshot>('/api/screens/service-management',{signal}));
export const saveService=(config:ServiceConfig)=>apiRequest<ServiceConfig>(`/api/screens/service-management${config.id?'/'+encodeURIComponent(config.id):''}`,{method:config.id?'PUT':'POST',body:config});
export const deleteService=(config:ServiceConfig)=>apiRequest<void>(`/api/screens/service-management/${encodeURIComponent(config.id)}`,{method:'DELETE',body:{revision:config.revision,name:config.name}});
export const testService=(config:ServiceConfig)=>apiRequest<{value:number|null;status:ServiceStatus;sessions?:SessionObservation[]}>('/api/screens/service-management/test',{method:'POST',body:config,timeoutMs:15000});
export const acknowledgeService=(id:string,incidentId:string)=>apiRequest<void>(`/api/screens/service-monitoring/${encodeURIComponent(id)}/acknowledge`,{method:'POST',body:{incidentId}});
export const statusLabel=(status:ServiceStatus)=>({connected:'Connected',reconnecting:'Reconnecting',disconnected:'Disconnected',unavailable:'Monitoring unavailable',inactive:'Outside session / active hours',paused:'Paused',checking:'Waiting for check'})[status];

export const approveServiceEndpoint=(url:string)=>apiRequest<ServiceEndpointApproval>('/api/screens/service-management/endpoints/approve',{method:'POST',body:{url}});
export const revokeServiceEndpoint=(approval:ServiceEndpointApproval)=>apiRequest<void>('/api/screens/service-management/endpoints/revoke',{method:'POST',body:{url:approval.url,revision:approval.revision}});
