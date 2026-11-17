import { useCallback, useEffect, useRef } from "react";
import { useQuery, keepPreviousData, type QueryKey } from "@tanstack/react-query";
import { dueOneTimeTimes, getScreenAutoRefreshConfig, isWithinActiveWindow, markOneTimeFired } from "./autoRefresh";
import type { ScreenKey } from "../api/types";

/** Stale-time presets per SPEC.md: reference/lookup-style data ~5 min,
 * active reporting screens 15-30s. */
export const STALE_TIME = {
  reference: 5 * 60 * 1000,
  reporting: 20 * 1000,
} as const;

interface UseScreenQueryOptions<T> {
  queryKey: QueryKey;
  queryFn: (signal: AbortSignal) => Promise<T>;
  staleTime: number;
  enabled?: boolean;
  retainPreviousData?:boolean;
  /** When given, this query is auto-refreshed per the admin-configured schedule for that screen
   * (Access Control → "Refresh schedules"), on top of the manual Refresh button. Omit for a
   * screen that shouldn't be silently refetched in the background (an in-progress edit, a
   * many-pages-deep infinite list) — see AUTO_REFRESH_SCREENS in lib/autoRefresh.ts for which
   * screens this is actually wired up for. */
  screenKey?: ScreenKey;
}

/** Wraps useQuery with the header's refresh-button contract: `refresh()` is a
 * no-op while a fetch for THIS screen/key is already in flight (duplicate
 * clicks ignored), and `isRefreshing` drives the spinner + disabled state.
 *
 * When `screenKey` is given, also runs a lightweight scheduler (checked every 30s, no network
 * cost of its own) that calls `refetch()` when the admin-configured auto-refresh for that screen
 * is both enabled and due — reading the config fresh from storage on every check, so a change
 * made on the Access Control screen takes effect within 30s without needing this screen
 * remounted. Disabled queries and queries already in flight are never auto-refreshed. */
export function useScreenQuery<T>({
  queryKey,
  queryFn,
  staleTime,
  enabled = true,
  retainPreviousData=false,
  screenKey,
}: UseScreenQueryOptions<T>) {
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => queryFn(signal),
    staleTime,
    enabled,
    placeholderData:retainPreviousData?keepPreviousData:undefined,
  });

  const refresh = useCallback(() => {
    if (query.isFetching) return; // ignore duplicate clicks while in flight
    void query.refetch();
  }, [query]);

  // Kept in refs (not deps) so the 30s interval below doesn't need to be torn down and rebuilt on
  // every fetch state change — it just reads the latest values each time it fires.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const isFetchingRef = useRef(query.isFetching);
  isFetchingRef.current = query.isFetching;
  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;
  const lastAutoRefreshAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!screenKey) return;
    const id = window.setInterval(() => {
      if (!enabledRef.current || isFetchingRef.current) return;
      const config = getScreenAutoRefreshConfig(screenKey);

      // One-off "refresh at HH:mm" times fire regardless of the recurring enabled/window setting.
      const due = dueOneTimeTimes(screenKey, config);
      let shouldRefetch = false;
      if (due.length > 0) {
        due.forEach((t) => markOneTimeFired(screenKey, t));
        shouldRefetch = true;
      }

      if (config.enabled && isWithinActiveWindow(config)) {
        const dueMs = Math.max(1, config.intervalMinutes) * 60_000;
        if (Date.now() - lastAutoRefreshAtRef.current >= dueMs) {
          lastAutoRefreshAtRef.current = Date.now();
          shouldRefetch = true;
        }
      }

      if (shouldRefetch) void refetchRef.current();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [screenKey]);

  return {
    ...query,
    refresh,
    isRefreshing: query.isFetching,
  };
}
