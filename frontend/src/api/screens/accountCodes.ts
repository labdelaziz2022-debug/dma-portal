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

export async function exportAccountCodes(request: AccountCodesSearchRequest): Promise<AccountCodesExportResponse> {
  const send = (body: AccountCodesSearchRequest) =>
    apiRequest<AccountCodesExportResponse>("/api/screens/account-codes/export", { method: "POST", body });
  if (request.searchKind !== 'codes' || request.codes.length <= 50) return send(request);

  const sections: AccountCodesExportResponse[] = [];
  for (let index = 0; index < request.codes.length; index += 50) {
    sections.push(await send({ ...request, codes: request.codes.slice(index, index + 50) }));
  }
  const rows = sections.flatMap((section,index) => section.rows.map(row =>
    ({ ...row, rowId: `${index}:${row.rowId}`, inputOrder: index * 50 + row.inputOrder })));
  const totals = sections.reduce((summary, section) => ({
    inputCount: summary.inputCount + section.summary.inputCount,
    foundInputCount: summary.foundInputCount + section.summary.foundInputCount,
    missingInputCount: summary.missingInputCount + section.summary.missingInputCount,
    ambiguousInputCount: summary.ambiguousInputCount + section.summary.ambiguousInputCount,
    matchedRowCount: summary.matchedRowCount + section.summary.matchedRowCount,
    totalResultRows: summary.totalResultRows + section.summary.totalResultRows,
    clientSourceAvailable: summary.clientSourceAvailable && section.summary.clientSourceAvailable,
  }), { inputCount: 0, foundInputCount: 0, missingInputCount: 0, ambiguousInputCount: 0, matchedRowCount: 0,
    totalResultRows: 0, clientSourceAvailable: true });
  const [first, ...remaining] = sections;
  const csv = [first.csv, ...remaining.map(section => section.csv.replace(/^[^\r\n]*(?:\r?\n|$)/, ''))]
    .map(section=>section.replace(/(?:\r?\n)+$/, '')).filter(Boolean).join('\r\n');
  return {
    csv, rows, summary: { ...totals, uniqueClientCount: new Set(rows.map(row=>row.clientId).filter(Boolean)).size },
    missingCodes: [...new Set(sections.flatMap(section=>section.missingCodes))],
    warnings: [...new Set(sections.flatMap(section=>section.warnings))],
  };
}

export function fetchAccountCodeCoverage(request: AccountCodeCoverageRequest, signal?: AbortSignal): Promise<AccountCodeCoverageResponse> {
  return apiRequest<AccountCodeCoverageResponse>("/api/screens/account-codes/coverage", { method: "POST", body: request, signal });
}

export function fetchAccountCodeDuplicateAlert(signal?: AbortSignal): Promise<ApiResponse<AccountCodeDuplicateAlert>> {
  return apiRequest<ApiResponse<AccountCodeDuplicateAlert>>("/api/screens/account-codes/duplicate-alert", { signal });
}

