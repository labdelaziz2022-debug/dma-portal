import { apiRequest, toApiParams } from "../client";
import type { ApiResponse, RouterMappingRow, RouterMessageRow, RouterName, RouterReference } from "../types";

export interface RouterMessagesParams {
  query?: string;
  source?: string;
  b2bBroker?: string;
  routeStatus?: string;
  pageSize?: number;
}

export function fetchRouterMessages(
  params: RouterMessagesParams,
  signal?: AbortSignal,
): Promise<ApiResponse<RouterMessageRow>> {
  return apiRequest<ApiResponse<RouterMessageRow>>("/api/screens/router/messages", {
    params: toApiParams(params),
    signal,
  });
}

export interface RouterMappingsParams {
  page?: number;
  router?: RouterName;
  b2bBrokerId?: string;
  b2bBrokerCode?: string;
  marketCode?: string;
  marketCodeType?: string;
  targetSystem?: string;
  routeStatus?: string;
  query?: string;
  pageSize?: number;
}

export function fetchRouterMappings(
  params: RouterMappingsParams,
  signal?: AbortSignal,
): Promise<ApiResponse<RouterMappingRow>> {
  return apiRequest<ApiResponse<RouterMappingRow>>("/api/screens/router/mappings", {
    params: toApiParams(params),
    signal,
  });
}

export function fetchRouterReference(signal?: AbortSignal): Promise<ApiResponse<RouterReference>> {
  return apiRequest<ApiResponse<RouterReference>>("/api/screens/router/reference", { signal });
}

