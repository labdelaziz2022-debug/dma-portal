// Client-side alerting for the DMA Performance screen. Scoped to this screen only (per the
// user's request — "i can save alerts for some numbers that i can set and chosse the calour").
// Alerts are a display/highlighting feature only, persisted per-browser in localStorage; they
// do not call any server endpoint or send notifications. This is a deliberate, documented scope
// decision — a "real" alerting system (server-evaluated, emailed/paged, shared across users)
// would live in its own service and is out of scope for this mock build.

export type AlertComparator = "gte" | "lte";

/** Metrics an alert can watch. Summary-scoped metrics read straight off
 * `PerformanceBundle.summary`; market-scoped metrics read off the matching row of
 * `PerformanceBundle.marketSummary` for the chosen `marketServiceCode`. */
export type AlertMetricKey =
  | "summary.avgOps"
  | "summary.maxOps"
  | "summary.totalOrders"
  | "market.avgTotalRoundTripMs"
  | "market.maxTotalRoundTripMs"
  | "market.avgMarketRoundTripMs"
  | "market.avgSystemRoundTripMs";

export interface AlertMetricOption {
  key: AlertMetricKey;
  label: string;
  scope: "summary" | "market";
  unit: "ops" | "ms" | "count";
}

export const ALERT_METRIC_OPTIONS: AlertMetricOption[] = [
  { key: "summary.avgOps", label: "Avg orders / second", scope: "summary", unit: "ops" },
  { key: "summary.maxOps", label: "Max orders / second", scope: "summary", unit: "ops" },
  { key: "summary.totalOrders", label: "Total orders", scope: "summary", unit: "count" },
  { key: "market.avgTotalRoundTripMs", label: "Avg total round-trip (by market)", scope: "market", unit: "ms" },
  { key: "market.maxTotalRoundTripMs", label: "Max total round-trip (by market)", scope: "market", unit: "ms" },
  { key: "market.avgMarketRoundTripMs", label: "Avg market round-trip (by market)", scope: "market", unit: "ms" },
  { key: "market.avgSystemRoundTripMs", label: "Avg system round-trip (by market)", scope: "market", unit: "ms" },
];

export function metricOption(key: AlertMetricKey): AlertMetricOption {
  return ALERT_METRIC_OPTIONS.find((m) => m.key === key) ?? ALERT_METRIC_OPTIONS[0];
}

export interface PerformanceAlert {
  id: string;
  label: string;
  metricKey: AlertMetricKey;
  /** Required, and only meaningful, when the metric's scope is "market". */
  marketServiceCode?: string;
  comparator: AlertComparator;
  threshold: number;
  color: string;
  enabled: boolean;
}

export const DEFAULT_ALERT_COLOR = "#e2574c";

const STORAGE_KEY = "dma-portal.alerts.performance";

function newId(): string {
  return `alert-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function loadAlerts(): PerformanceAlert[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

export function saveAlerts(alerts: PerformanceAlert[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // localStorage unavailable — alerts simply won't persist across reloads.
  }
}

export function createAlert(input: Omit<PerformanceAlert, "id">): PerformanceAlert {
  return { ...input, id: newId() };
}

/** Evaluates whether `value` breaches `alert`'s threshold given its comparator. */
export function isBreached(alert: PerformanceAlert, value: number | null | undefined): boolean {
  if (value === null || value === undefined || Number.isNaN(value)) return false;
  return alert.comparator === "gte" ? value >= alert.threshold : value <= alert.threshold;
}

export function comparatorLabel(c: AlertComparator): string {
  return c === "gte" ? "at or above" : "at or below";
}

// ---- Notification style preferences (how a breach is surfaced, not just displayed) ----

export interface NotifyPrefs {
  desktop?:boolean; volume?:number; audioUrl?:string; audioName?:string;
  /** The header bell icon flashes while any enabled alert is breached. */
  bellFlash: boolean;
  /** A pulsing colored border flashes around the whole screen while any enabled alert is breached. */
  edgeFlash: boolean;
  /** A short beep plays once each time a NEW alert transitions into breach (not on every poll). */
  sound: boolean;
  /** Cairo-local quiet window. Critical visual alerts remain visible. */
  quietFrom: string;
  quietTo: string;
}

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = { bellFlash: true, edgeFlash: false, sound: false, quietFrom: '22:00', quietTo: '07:00' };

export function inQuietHours(prefs:NotifyPrefs,date=new Date()):boolean{
  if(!/^\d{2}:\d{2}$/.test(prefs.quietFrom)||!/^\d{2}:\d{2}$/.test(prefs.quietTo)||prefs.quietFrom===prefs.quietTo)return false;
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const clock=`${parts.find(part=>part.type==='hour')?.value??'00'}:${parts.find(part=>part.type==='minute')?.value??'00'}`;
  return prefs.quietFrom<prefs.quietTo?clock>=prefs.quietFrom&&clock<prefs.quietTo:clock>=prefs.quietFrom||clock<prefs.quietTo;
}

const NOTIFY_PREFS_STORAGE_KEY = "dma-portal.alerts.notifyPrefs";

export function loadNotifyPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(NOTIFY_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFY_PREFS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_NOTIFY_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_NOTIFY_PREFS };
  }
}

export function saveNotifyPrefs(prefs: NotifyPrefs): void {
  try {
    localStorage.setItem(NOTIFY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // localStorage unavailable — preference simply won't persist across reloads.
  }
}

/** Plays a short, synthesized beep via the Web Audio API — no audio asset file needed. Silently
 * no-ops if the Web Audio API is unavailable (e.g. some locked-down browser contexts). */
export function playAlertBeep(priority: 'standard' | 'star' = 'standard'): void {
  try {
    const prefs=loadNotifyPrefs();
    const volume=Math.max(0,Math.min(100,prefs.volume??70))/100;
    if(!volume)return;
    if(prefs.audioUrl?.startsWith('data:audio/')){
      const audio=new Audio(prefs.audioUrl);
      audio.volume=volume;
      void audio.play().catch(()=>window.alert('Unable to play the selected audio. Choose another file or restore the default sound.'));
      return;
    }
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = priority === 'star' ? 'triangle' : 'sine';
    osc.frequency.value = priority === 'star' ? 330 : 880;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18*volume, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (priority === 'star' ? 0.8 : 0.35));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (priority === 'star' ? 0.85 : 0.4));
    osc.onended = () => void ctx.close();
  } catch {
    // Audio unavailable — never let a notification sound crash the page.
  }
}
