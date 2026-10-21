import { apiRequest, apiRequestCsv, toApiParams } from "../client";
import type { ApiResponse, OrderExecutionRow, OrdersQueryParams, OrdersResponse, OrdersScope } from "../types";

// Mirrors GET /api/screens/orders/scope
export function fetchOrdersScope(
  params: Pick<OrdersQueryParams, "source" | "fromUtc" | "toUtc" | "refresh"> = {},
  signal?: AbortSignal,
): Promise<ApiResponse<OrdersScope>> {
  return apiRequest<ApiResponse<OrdersScope>>("/api/screens/orders/scope", {
    params: toApiParams(params),
    signal,
  });
}

// Mirrors GET /api/screens/orders (numbered pagination, 100 rows per page in the UI)
export function fetchOrders(
  params: OrdersQueryParams,
  signal?: AbortSignal,
): Promise<OrdersResponse> {
  return apiRequest<OrdersResponse>("/api/screens/orders", {
    params: toApiParams(params),
    signal,
  });
}

// Loads fills only after an order is expanded, keeping the primary grid at one row per order.
export function fetchOrderExecutions(
  orderId: string,
  source: OrdersQueryParams["source"] = "today",
  signal?: AbortSignal,
): Promise<ApiResponse<OrderExecutionRow>> {
  return apiRequest<ApiResponse<OrderExecutionRow>>(`/api/screens/orders/${orderId}/executions`, {
    params: { source },
    signal,
  });
}

// Mirrors GET /api/screens/orders/export.csv — capped at 5000 rows server-side.
export function exportOrdersCsv(
  params: OrdersQueryParams & {columns?:string},
  signal?: AbortSignal,
): Promise<{ csv: string; warnings: string[] }> {
  return apiRequestCsv("/api/screens/orders/export.csv", toApiParams(params), signal);
}
