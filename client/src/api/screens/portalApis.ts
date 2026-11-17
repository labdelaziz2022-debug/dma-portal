import {apiRequest} from '../client';
export type PortalApiId='order-fix-messages'|'rejected-orders'|'rejected-orders-count';
export interface PortalApi {id:PortalApiId;revision:number;url:string;method:'GET'|'POST';tokenEnv:string;enabled:boolean;orderIdLocation:'query'|'path'|'body';orderIdKey:string}
export const fetchPortalApis=(signal?:AbortSignal)=>apiRequest<{data:PortalApi[]}>('/api/screens/portal-apis',{signal});
export const savePortalApi=(config:PortalApi)=>apiRequest<{data:PortalApi}>(`/api/screens/portal-apis/${config.id}`,{method:'PUT',body:config});
export interface OrderApiFixMessage {id:string;fixMessage:string|null;b2BBrokerCode:string;clOrdID:string|null;direction:string;messageType:string;timestamp:string}
export interface ApiRejection {senderSubId?:string|null;securityId?:number|null;marketId?:number|null;clientName?:string|null;side?:string|null;orderSide?:string|null;dmaServiceMessageID:number;orderID:number|null;rejectionFIXMessage:string|null;b2BBrokerCode:string;rejectionReason:string;accountCode:string;isinCode:string;bloombergCode:string;ricCode:string;quantity:number;price:number;orderDateTime:string}
export interface ApiRejectionsReport {configured:boolean;data:ApiRejection[];totalCount:number;reportedCount:number|null;warnings:string[];lastUpdatedUtc:string|null}
export const fetchOrderApiFixMessages=(orderId:string,signal?:AbortSignal)=>apiRequest<{data:OrderApiFixMessage[];rawFixAvailable:boolean;lastUpdatedUtc:string}>(`/api/screens/orders/${encodeURIComponent(orderId)}/fix-messages`,{params:{source:'today'},signal});
export const fetchApiRejections=(signal?:AbortSignal)=>apiRequest<ApiRejectionsReport>('/api/screens/monitoring/api-rejected-orders',{signal});
