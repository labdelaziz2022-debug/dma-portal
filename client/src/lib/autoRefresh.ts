// Per-screen configurable auto-refresh schedule — "how often should this section re-fetch from
// the DB, and during what part of the day." Configured centrally from the admin-only Access
// Control screen (one row per section) and consumed by useScreenQuery (see lib/useScreenQuery.ts)
// for most screens, plus a specialized scheduler on the Performance screen (its "Today" mode
// uses its own server-bundle refresh scheduler, so its
// auto-refresh re-fetches that raw dataset rather than calling a generic `refetch()`). Persisted
// per-browser in localStorage, same pattern as alerts/notify-prefs.
import type { ScreenKey } from "../api/types";

export interface AutoRefreshConfig {
  enabled: boolean;
  /** UTC "HH:mm" — the active window during which auto-refresh may fire at all. Outside this
   * window (e.g. overnight, when nobody's watching the screen) it stays idle regardless of the
   * interval, so it's not silently polling the DB around the clock. */
  fromTime: string;
  toTime: string;
  /** Minutes between refreshes while inside the active window. */
  intervalMinutes: number;
  /** Extra one-off refresh times ("refresh DMA Performance at 11:30"), UTC "HH:mm", sorted/deduped.
   * Independent of `enabled`/`fromTime`/`toTime`/`intervalMinutes` — an explicitly added one-time
   * time fires once, on its day, regardless of whether the recurring schedule above is on. */
  oneTimeTimes: string[];
}

export const DEFAULT_AUTO_REFRESH: AutoRefreshConfig = {
  enabled: true,
  fromTime: "06:00",
  toTime: "18:00",
  intervalMinutes: 15,
  oneTimeTimes: [],
};

/** Screens that consume the centrally configured refresh schedule. Access Control itself stays
 * manual-only so an in-progress admin edit is never interrupted. */
export const AUTO_REFRESH_SCREENS: ScreenKey[] = [
  "overview",
  "orders",
  "analysis",
  "performance",
  "router",
  "b2broker",
  "securities",
];

export type AutoRefreshConfigMap = Partial<Record<ScreenKey, AutoRefreshConfig>>;

const STORAGE_KEY = "dma-portal.autoRefresh.bySection";

export function loadAutoRefreshConfigs(): AutoRefreshConfigMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAutoRefreshConfigs(configs: AutoRefreshConfigMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(configs));
  } catch {
    // localStorage unavailable — choices just won't persist across reloads.
  }
}

/** Reads one screen's config fresh from storage (never a stale in-memory copy) — every
 * auto-refresh check (see useScreenQuery) re-reads via this so an edit made on the admin screen
 * takes effect on that screen's very next 30s check, no remount needed. */
export function getScreenAutoRefreshConfig(screen: ScreenKey): AutoRefreshConfig {
  const configs = loadAutoRefreshConfigs();
  return { ...DEFAULT_AUTO_REFRESH, ...configs[screen] };
}

export function setScreenAutoRefreshConfig(screen: ScreenKey, config: AutoRefreshConfig): AutoRefreshConfigMap {
  const next = { ...loadAutoRefreshConfigs(), [screen]: config };
  saveAutoRefreshConfigs(next);
  return next;
}

/** UTC "HH:mm" for right now — compared as plain strings against fromTime/toTime, same
 * lexicographic-clock-time trick the time-of-day data filter uses. */
function utcClockNow(): string {
  const now = new Date();
  return `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
}

export function isWithinActiveWindow(config: AutoRefreshConfig, clockNowUtc: string = utcClockNow()): boolean {
  if (config.fromTime <= config.toTime) {
    return clockNowUtc >= config.fromTime && clockNowUtc <= config.toTime;
  }
  // An overnight window (e.g. 22:00 -> 04:00) wraps past midnight.
  return clockNowUtc >= config.fromTime || clockNowUtc <= config.toTime;
}

/** How many refreshes the current config amounts to per day — shown back to the user so
 * "interval" and "times of day" stay legible as one number instead of doing the division
 * themselves. */
export function estimatedRefreshesPerDay(config: AutoRefreshConfig): number {
  if (!config.enabled || config.intervalMinutes <= 0) return 0;
  const [fh, fm] = config.fromTime.split(":").map(Number);
  const [th, tm] = config.toTime.split(":").map(Number);
  let windowMinutes = th * 60 + tm - (fh * 60 + fm);
  if (windowMinutes <= 0) windowMinutes += 24 * 60; // overnight wrap
  return Math.max(1, Math.floor(windowMinutes / config.intervalMinutes) + 1);
}

// ---- One-time refresh times: "refresh DMA Performance at 11:30" ----
// A one-time entry must fire exactly once per day even though the scheduler only checks every
// 30s (see useScreenQuery / PerformancePage) — so a small "already fired today" record is kept
// per screen, keyed by today's UTC date, and reset automatically once the date rolls over.

const FIRED_KEY = "dma-portal.autoRefresh.firedOneTimes";
/** How long after the scheduled minute a one-time entry still counts as "due" — covers the 30s
 * check granularity and a tab that wasn't open at the exact minute. Past this, it's simply
 * skipped for the day rather than firing very late. */
const ONE_TIME_GRACE_MINUTES = 5;

interface FiredRecord {
  date: string; // UTC "YYYY-MM-DD"
  times: string[];
}
type FiredMap = Partial<Record<ScreenKey, FiredRecord>>;

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadFired(): FiredMap {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveFired(map: FiredMap): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(map));
  } catch {
    // localStorage unavailable — worst case a one-time entry fires more than once today.
  }
}

function hasFiredOneTimeToday(screen: ScreenKey, time: string): boolean {
  const rec = loadFired()[screen];
  if (!rec || rec.date !== todayUtcDate()) return false;
  return rec.times.includes(time);
}

export function markOneTimeFired(screen: ScreenKey, time: string): void {
  const map = loadFired();
  const today = todayUtcDate();
  const existing = map[screen]?.date === today ? map[screen]! : { date: today, times: [] };
  if (existing.times.includes(time)) return;
  saveFired({ ...map, [screen]: { date: today, times: [...existing.times, time] } });
}

/** Which of this screen's one-off scheduled times are due right now — past the scheduled minute,
 * within the grace window, and not already fired today. Independent of the recurring
 * enabled/window/interval schedule. */
export function dueOneTimeTimes(screen: ScreenKey, config: AutoRefreshConfig, clockNowUtc: string = utcClockNow()): string[] {
  const [nh, nm] = clockNowUtc.split(":").map(Number);
  const nowMinutes = nh * 60 + nm;
  return (config.oneTimeTimes ?? []).filter((time) => {
    if (hasFiredOneTimeToday(screen, time)) return false;
    const [th, tm] = time.split(":").map(Number);
    const diff = nowMinutes - (th * 60 + tm);
    return diff >= 0 && diff <= ONE_TIME_GRACE_MINUTES;
  });
}
