import { apiRequest, toApiParams } from "../client";
import type { ApiResponse, B2BrokerDetail, B2BrokerReference, B2BrokerSearchResult } from "../types";

export interface B2BrokerSearchParams {
  brokerId?:string;brokerCode?:string;internationalBrokerName?:string;internationalBrokerId?:string;fundManager?:string;
  query?: string;
  hubId?: string;
  status?: "active" | "suspended";
  marketCodeType?: string;
}

export function searchB2Brokers(
  params: B2BrokerSearchParams,
  signal?: AbortSignal,
): Promise<ApiResponse<B2BrokerSearchResult>> {
  return apiRequest<ApiResponse<B2BrokerSearchResult>>("/api/screens/b2broker/search", {
    params: toApiParams(params),
    signal,
  });
}

export function fetchB2BrokerDetail(
  id: string,
  signal?: AbortSignal,
): Promise<ApiResponse<B2BrokerDetail>> {
  return apiRequest<ApiResponse<B2BrokerDetail>>(
    `/api/screens/b2broker/${encodeURIComponent(id)}`,
    { signal },
  );
}

export function fetchB2BrokerReference(signal?: AbortSignal): Promise<ApiResponse<B2BrokerReference>> {
  return apiRequest<ApiResponse<B2BrokerReference>>("/api/screens/b2broker/reference", { signal });
}

