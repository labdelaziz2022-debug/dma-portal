import { apiRequest } from "../client";
import type {
  AccountCodesExportResponse,
  AccountCodesReference,
  AccountCodesResponse,
  AccountCodesSearchRequest,
  AccountCodeCoverageRequest,
  AccountCodeCoverageResponse,
  AccountCodeDuplicateAlert,
  ApiResponse,
} from "../types";

export function fetchAccountCodesReference(signal?: AbortSignal): Promise<ApiResponse<AccountCodesReference>> {
  return apiRequest<ApiResponse<AccountCodesReference>>("/api/screens/account-codes/reference", { signal });
}

export function searchAccountCodes(request: AccountCodesSearchRequest, signal?: AbortSignal): Promise<AccountCodesResponse> {
  return apiRequest<AccountCodesResponse>("/api/screens/account-codes/search", { method: "POST", body: request, signal });
}

export function exportAccountCodes(request: AccountCodesSearchRequest): Promise<AccountCodesExportResponse> {
  return apiRequest<AccountCodesExportResponse>("/api/screens/account-codes/export", { method: "POST", body: request });
}

export function fetchAccountCodeCoverage(request: AccountCodeCoverageRequest, signal?: AbortSignal): Promise<AccountCodeCoverageResponse> {
  return apiRequest<AccountCodeCoverageResponse>("/api/screens/account-codes/coverage", { method: "POST", body: request, signal });
}

export function fetchAccountCodeDuplicateAlert(signal?: AbortSignal): Promise<ApiResponse<AccountCodeDuplicateAlert>> {
  return apiRequest<ApiResponse<AccountCodeDuplicateAlert>>("/api/screens/account-codes/duplicate-alert", { signal });
}

