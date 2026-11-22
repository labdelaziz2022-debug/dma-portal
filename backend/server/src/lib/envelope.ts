/**
 * The response envelope every screen GET endpoint returns (SPEC.md
 * "Response envelope"). `buildEnvelope` centralizes it so every route
 * produces an identical shape.
 */
export interface ApiResponse<T> {
  data: T[];
  lastUpdatedUtc: string;
  nextCursor: string | null;
  hasMore: boolean;
  totalCount?: number;
  appliedScope: Record<string, unknown>;
  warnings: string[];
}

export function buildEnvelope<T>(opts: {
  data: T[];
  nextCursor?: string | null;
  hasMore?: boolean;
  totalCount?: number;
  appliedScope: Record<string, unknown>;
  warnings?: string[];
}): ApiResponse<T> {
  return {
    data: opts.data,
    lastUpdatedUtc: new Date().toISOString(),
    nextCursor: opts.nextCursor ?? null,
    hasMore: opts.hasMore ?? false,
    ...(opts.totalCount === undefined ? {} : { totalCount: opts.totalCount }),
    appliedScope: opts.appliedScope,
    warnings: opts.warnings ?? []
  };
}

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/** Server-side page size clamp — enforced regardless of what the client sends. */
export function resolvePageSize(raw: unknown): number {
  const parsed = typeof raw === 'string' ? parseInt(raw, 10) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(parsed, MAX_PAGE_SIZE);
}
