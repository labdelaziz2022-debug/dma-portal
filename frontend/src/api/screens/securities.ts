import { apiRequest, toApiParams } from "../client";
import type { ApiResponse, SecuritiesQueryParams, SecuritiesReference, SecurityRow } from "../types";

export function searchSecurities(
  params: SecuritiesQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<SecurityRow>> {
  return apiRequest<ApiResponse<SecurityRow>>("/api/screens/securities", {
    params: toApiParams(params),
    signal,
  });
}

export function fetchSecuritiesReference(signal?: AbortSignal): Promise<ApiResponse<SecuritiesReference>> {
  return apiRequest<ApiResponse<SecuritiesReference>>("/api/screens/securities/reference", { signal });
}

