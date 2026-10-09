import { apiRequest } from "../client";
import type { ApiResponse, OverviewData } from "../types";

// Mirrors GET /api/screens/overview
export function fetchOverview(signal?: AbortSignal): Promise<ApiResponse<OverviewData>> {
  return apiRequest<ApiResponse<OverviewData>>("/api/screens/overview", { signal });
}
