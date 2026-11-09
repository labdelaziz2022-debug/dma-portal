import { requestSignal } from "../lib/requestSignal";
import { describeChange, confirmChange } from '../lib/changeReview';
// Thin typed fetch wrapper. All screen modules under api/screens/* funnel through
// this so that swapping the API base URL, auth header, or error handling only
// needs to change here.

export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ?? "";

const TOKEN_STORAGE_KEY = "dma-portal.token";

export function getStoredToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) ?? localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    if (token) sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // localStorage unavailable (private mode etc.) — degrade silently, the
    // session simply won't persist across reloads.
  }
}

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

// Loosely typed on purpose: callers pass a domain-specific query-params
// object (e.g. OrdersQueryParams) via `toApiParams`, which round-trips
// through `unknown` so TypeScript doesn't demand every params interface
// declare its own index signature.
export type ApiParams = Record<string, unknown>;

/** Adapts a concrete, non-indexed params interface (e.g. OrdersQueryParams)
 * into the loosely-typed shape apiRequest/apiRequestCsv accept. */
export function toApiParams(params: object): ApiParams {
  return params as unknown as ApiParams;
}

export interface RequestOptions {
  reviewContext?: Record<string,string>;
  windowsLogin?: boolean;
  ldapLogin?: boolean;
  adminLogin?: boolean;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  params?: ApiParams;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function buildQuery(params?: RequestOptions["params"]): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", params, body, signal } = options;
  // Freeze exactly the data that is reviewed. Start the network timeout only
  // after confirmation, so reading the review cannot time out the write.
  const payload = body===undefined?undefined:JSON.stringify(body);
  const originalToken=getStoredToken();
  const originalLocation=typeof window==='undefined'?undefined:window.location.href;
  const isCurrent=()=>originalToken===getStoredToken()&&(typeof window==='undefined'||originalLocation===window.location.href);
  const review=describeChange(path,method,payload===undefined?undefined:JSON.parse(payload));
  if(review&&options.reviewContext){
    const context=describeChange(path,method,options.reviewContext);
    if(context)review.fields.unshift(...context.fields);
  }
  if(review&&(!await confirmChange(review,signal,isCurrent)||!isCurrent()))throw new ApiError('Change cancelled. No request was sent.',0,null);
  const configuredTimeout = Number(import.meta.env.VITE_REQUEST_TIMEOUT_MS ?? 180000);
  const deadline = requestSignal(options.timeoutMs ?? (Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 180000), signal);
  try {
  const token = getStoredToken();

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (options.ldapLogin) headers["X-DMA-Ldap-Login"] = "1";
  if (options.windowsLogin) headers["X-DMA-Windows-Login"] = "1";
  if (options.adminLogin) headers["X-DMA-Admin-Login"] = "1";
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}${buildQuery(params)}`, {
    method,
    headers,
    body: payload,
    signal:deadline.signal,
  });

  if (res.status === 401 && token && token === getStoredToken()) {
    setStoredToken(null);window.dispatchEvent(new Event('dma-portal.session-expired'));
  }
  if (!res.ok) {
    let parsedBody: unknown = null;
    try {
      parsedBody = await res.json();
    } catch {
      // non-JSON error body, ignore
    }
    let message = `Request failed with status ${res.status}`;
    // The API's centralized error handler (server/src/middleware/errorHandler.ts) always responds
    // { error: string } — e.g. the SQL-mirrored "Interactive order range cannot exceed seven
    // days." messages — so that's the field to read; `message` is checked too in case a future
    // endpoint or proxy layer uses the more conventional key.
    if (parsedBody && typeof parsedBody === "object") {
      const body = parsedBody as { error?: unknown; message?: unknown };
      if (typeof body.error === "string") message = body.error;
      else if (typeof body.message === "string") message = body.message;
    }
    throw new ApiError(message, res.status, parsedBody);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
  } finally { deadline.dispose(); }
}

/** For endpoints that return raw text/csv rather than the JSON envelope. */
export async function apiRequestCsv(
  path: string,
  params?: RequestOptions["params"],
  signal?: AbortSignal,
): Promise<{ csv: string; warnings: string[] }> {
  const configuredTimeout = Number(import.meta.env.VITE_REQUEST_TIMEOUT_MS ?? 180000);
  const deadline = requestSignal(Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 180000, signal);
  try {
  const token = getStoredToken();
  const headers: Record<string, string> = { Accept: "text/csv" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}${buildQuery(params)}`, {
    method: "GET",
    headers,
    signal:deadline.signal,
  });

  if (res.status === 401 && token && token === getStoredToken()) {
    setStoredToken(null);window.dispatchEvent(new Event('dma-portal.session-expired'));
  }
  if (!res.ok) {
    throw new ApiError(`Export failed with status ${res.status}`, res.status, null);
  }

  const warningsHeader = res.headers.get("X-Warnings");
  const csv = await res.text();
  return {
    csv,
    warnings: warningsHeader ? warningsHeader.split("|").filter(Boolean) : [],
  };
  } finally { deadline.dispose(); }
}
