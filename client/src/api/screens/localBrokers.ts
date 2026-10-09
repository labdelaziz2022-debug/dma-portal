import { apiRequest } from "../client";
import type { ApiResponse, LocalBrokerMarketRow } from "../types";

export function fetchLocalBrokerMarkets(
  refresh?: number,
  signal?: AbortSignal,
): Promise<ApiResponse<LocalBrokerMarketRow>> {
  return apiRequest<ApiResponse<LocalBrokerMarketRow>>("/api/screens/local-brokers", {
    params: refresh ? { refresh } : undefined,
    signal,
  });
}
