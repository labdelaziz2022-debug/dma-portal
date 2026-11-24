import { apiRequest } from '../client';
export type RuleRouter = 'RorIn' | 'BlpIn' | 'FdsIn';
export type RecordKind = 'rules' | 'brokers';
export interface RoutingRule { brokerCode: string; marketCode: string; securityCode: string; handleInstruction: number; targetSystemId: number; accountCode: string }
export interface RoutingBroker { brokerId: number; brokerCode: string; marketIdentifierTypeId: number; securityIdentifierTypeId: number }
export type RoutingRecord = RoutingRule | RoutingBroker;
export interface SourceCandidate { brokerCode: string; securityIdentifierTypeId: number; marketIdentifierTypeId: number; hubId: number }
export interface BrokerSource { brokerId: number; candidates: SourceCandidate[]; excludeSaudi: boolean; marketCodes: { marketId: number; marketCode: string }[] }
export interface RoutingReference { brokers: { id: number; code: string }[]; markets: { id: number; name: string }[]; writesEnabled: boolean }
export const fetchRoutingReference = (signal?: AbortSignal) => apiRequest<{data: RoutingReference[]}>('/api/screens/router/configuration/reference', { signal });
export const fetchRoutingSource = (id: string, signal?: AbortSignal) => apiRequest<{data: BrokerSource[]}>(`/api/screens/router/configuration/broker/${encodeURIComponent(id)}`, { signal });
export const fetchRoutingRecords = (kind: RecordKind, router: RuleRouter, code: string, signal?: AbortSignal) => apiRequest<{data: RoutingRecord[]; hasMore: boolean}>(`/api/screens/router/configuration/${kind}`, { params: { router, code }, signal });
export const saveRoutingRecord = (kind: RecordKind, router: RuleRouter, before: RoutingRecord, after: RoutingRecord) => apiRequest<void>(`/api/screens/router/configuration/${kind}`, { method: 'PUT', body: { router, before, after } });
export function routerFromHub(hub: number): RuleRouter | null {
  return [1,8,4010].includes(hub) ? 'RorIn' : [2,9,4012].includes(hub) ? 'BlpIn' : [3,10,4011].includes(hub) ? 'FdsIn' : null;
}
