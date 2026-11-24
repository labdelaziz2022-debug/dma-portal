import { apiRequest, apiRequestCsv, toApiParams } from "../client";
import type {
  ApiResponse,
  PerformanceBundle,
  PerformanceMessageRow,
  PerformanceMessagesQueryParams,
  PerformanceQueryParams,
  PerformanceRawQueryParams,
  PerformanceReference,
} from "../types";

// Mirrors GET /api/screens/performance
export function fetchPerformance(
  params: PerformanceQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<PerformanceBundle>> {
  return apiRequest<ApiResponse<PerformanceBundle>>("/api/screens/performance", {
    params: toApiParams(params),
    signal,
  });
}

// Mirrors GET /api/screens/performance/messages (keyset pagination, one business day)
export function fetchPerformanceMessages(
  params: PerformanceMessagesQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<PerformanceMessageRow>> {
  return apiRequest<ApiResponse<PerformanceMessageRow>>("/api/screens/performance/messages", {
    params: toApiParams(params),
    signal,
  });
}

// Mirrors GET /api/screens/performance/messages/export.csv — capped at 5000 rows server-side.
export function exportPerformanceMessagesCsv(
  params: PerformanceMessagesQueryParams,
  signal?: AbortSignal,
): Promise<{ csv: string; warnings: string[] }> {
  return apiRequestCsv("/api/screens/performance/messages/export.csv", toApiParams(params), signal);
}

// Mirrors GET /api/screens/performance/raw — the whole business day's raw fact rows in one
// (capped, non-paginated) response, unfiltered by hub/market/aggregation/time-of-day. Fetched
// once per refresh cycle (manual click or the configured auto-refresh schedule); every filter
// change can be computed by a raw-data consumer; the main screen uses server aggregates.
export function fetchPerformanceRaw(
  params: PerformanceRawQueryParams,
  signal?: AbortSignal,
): Promise<ApiResponse<PerformanceMessageRow>> {
  return apiRequest<ApiResponse<PerformanceMessageRow>>("/api/screens/performance/raw", {
    params: toApiParams(params),
    signal,
  });
}

// Mirrors GET /api/screens/performance/reference — dropdown option lists.
export function fetchPerformanceReference(signal?: AbortSignal): Promise<ApiResponse<PerformanceReference>> {
  return apiRequest<ApiResponse<PerformanceReference>>("/api/screens/performance/reference", { signal });
}
