import { apiRequest, toApiParams } from "../client";
import type {
  AnalysisBundle,
  AnalysisQueryParams,
  ApiResponse,
  NinReportRow,
  TopSecuritiesNinBundle,
  TopSecuritiesNinQueryParams,
} from "../types";

// Mirrors GET /api/screens/analysis — data is a single-element array holding
// the bundle object (overview + both turnover matrices + top securities + base rows).
export function fetchAnalysis(
  params: AnalysisQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<AnalysisBundle>> {
  return apiRequest<ApiResponse<AnalysisBundle>>("/api/screens/analysis", {
    params: toApiParams(params),
    signal,
    timeoutMs: 300000,
  });
}

// Mirrors GET /api/screens/analysis/nin-report
export function fetchNinReport(
  params: AnalysisQueryParams & { revealNin?: boolean },
  signal?: AbortSignal,
): Promise<ApiResponse<NinReportRow>> {
  return apiRequest<ApiResponse<NinReportRow>>("/api/screens/analysis/nin-report", {
    params: toApiParams(params),
    signal,
    timeoutMs: 300000,
  });
}

// Mirrors GET /api/screens/analysis/top-securities-nin — data is a single-element array holding
// { byAmount, byQuantity }, each a per-market Buy/Sell top-10 ranking.
export function fetchTopSecuritiesNin(
  params: TopSecuritiesNinQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<TopSecuritiesNinBundle>> {
  return apiRequest<ApiResponse<TopSecuritiesNinBundle>>("/api/screens/analysis/top-securities-nin", {
    params: toApiParams(params),
    signal,
    timeoutMs: 300000,
  });
}
