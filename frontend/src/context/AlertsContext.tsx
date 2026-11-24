import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import {
  loadAlerts,
  loadNotifyPrefs,
  playAlertBeep,
  inQuietHours,
  saveAlerts,
  saveNotifyPrefs,
  type NotifyPrefs,
  type PerformanceAlert,
} from "../lib/alerts";

/** One alert plus its live evaluation against the most recent Performance bundle. Only the
 * Performance screen has the data to evaluate alerts (they all watch Performance metrics), so
 * it calls `reportEvaluated` whenever its data changes; the header bell reads that snapshot from
 * here so it can show breach status and let a user edit alerts from ANY screen, not just while
 * looking at Performance. The snapshot is necessarily a little stale once the user navigates
 * away from Performance — that's a deliberate, documented tradeoff, not a bug. */
export interface EvaluatedAlert {
  alert: PerformanceAlert;
  currentValue: number | null;
  breached: boolean;
}

interface AlertsContextValue {
  alerts: PerformanceAlert[];
  setAlerts: (next: PerformanceAlert[]) => void;
  notifyPrefs: NotifyPrefs;
  setNotifyPrefs: (next: NotifyPrefs) => void;
  evaluated: EvaluatedAlert[];
  reportEvaluated: (next: EvaluatedAlert[]) => void;
}

const AlertsContext = createContext<AlertsContextValue | null>(null);

export function AlertsProvider({ children }: { children: ReactNode }) {
  const [alerts, setAlertsState] = useState<PerformanceAlert[]>(() => loadAlerts());
  const [notifyPrefs, setNotifyPrefsState] = useState<NotifyPrefs>(() => loadNotifyPrefs());
  const [evaluated, setEvaluated] = useState<EvaluatedAlert[]>([]);
  // Tracks which alert ids were breached as of the last report, so sound only plays on a NEW
  // transition into breach — never repeatedly on every poll/refresh while already breached.
  const previouslyBreachedIds = useRef<Set<string>>(new Set());

  const setAlerts = useCallback((next: PerformanceAlert[]) => {
    setAlertsState(next);
    saveAlerts(next);
  }, []);

  const setNotifyPrefs = useCallback((next: NotifyPrefs) => {
    setNotifyPrefsState(next);
    saveNotifyPrefs(next);
  }, []);

  const reportEvaluated = useCallback(
    (next: EvaluatedAlert[]) => {
      setEvaluated(next);
      const nowBreached = new Set(next.filter((e) => e.alert.enabled && e.breached).map((e) => e.alert.id));
      const isNewBreach = [...nowBreached].some((id) => !previouslyBreachedIds.current.has(id));
      if (isNewBreach && notifyPrefs.sound&&!inQuietHours(notifyPrefs)) playAlertBeep();
      previouslyBreachedIds.current = nowBreached;
    },
    [notifyPrefs],
  );

  return (
    <AlertsContext.Provider value={{ alerts, setAlerts, notifyPrefs, setNotifyPrefs, evaluated, reportEvaluated }}>
      {children}
    </AlertsContext.Provider>
  );
}

export function useAlertsStore(): AlertsContextValue {
  const ctx = useContext(AlertsContext);
  if (!ctx) throw new Error("useAlertsStore must be used within an AlertsProvider");
  return ctx;
}
