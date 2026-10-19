import { apiRequest } from "../client";
import type { ApiResponse, LocalBrokerMarketRow } from "../types";
export interface LocalBrokerReference {
  localBrokers: { id:number; code:string }[];
  b2bBrokers: { id:number; code:string }[];
  markets: { id:number; name:string }[];
  writesEnabled:boolean;
}
export const fetchLocalBrokerReference = (signal?:AbortSignal) => apiRequest<{data:LocalBrokerReference[]}>('/api/screens/local-brokers/reference',{signal});
export type LocalBrokerAction = 'create'|'update'|'default'|'delete';
export const changeLocalBroker = (action:LocalBrokerAction, body:object) => apiRequest<void>(`/api/screens/local-brokers/manage/${action}`,{method:'POST',body});

export function fetchLocalBrokerMarkets(
  refresh?: number,
  signal?: AbortSignal,
): Promise<ApiResponse<LocalBrokerMarketRow>> {
  return apiRequest<ApiResponse<LocalBrokerMarketRow>>("/api/screens/local-brokers", {
    params: refresh ? { refresh } : undefined,
    signal,
  });
}
