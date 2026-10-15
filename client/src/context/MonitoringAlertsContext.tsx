import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  acknowledgeMonitoringCard as acknowledgeMonitoringCardRequest,
  fetchMonitoringCards,
  fetchMonitoringEvents,
  muteMonitoringCard as muteMonitoringCardRequest,
} from "../api/screens/monitoring";
import { queryKeys } from "../api/queryKeys";
import type { MonitoringAlertEvent, MonitoringCardSnapshot, MonitoringMuteScope } from "../api/types";
import { playAlertBeep } from "../lib/alerts";
import { canAccessScreen } from "../lib/permissions";
import { monitoringRejectionLabel } from "../lib/monitoringEvent";
import { useAuth } from "./AuthContext";

interface MonitoringAlertsContextValue {
  cards: MonitoringCardSnapshot[];
  events: MonitoringAlertEvent[];
  pendingEvents: MonitoringAlertEvent[];
  isLoading: boolean;
  pollingError: boolean;
  desktopPermission: NotificationPermission | "unsupported";
  requestDesktopPermission: () => Promise<void>;
  acknowledge: (cardId: string, eventId?: string) => Promise<void>;
  mute: (cardId: string, scope: MonitoringMuteScope) => Promise<void>;
}

const MonitoringAlertsContext = createContext<MonitoringAlertsContextValue | null>(null);
const SEEN_EVENTS_KEY = "dma-portal.monitoring.seen-events";

function loadSeenEvents(): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_EVENTS_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : []);
  } catch {
    return new Set();
  }
}

function saveSeenEvents(ids: Set<string>): void {
  try {
    localStorage.setItem(SEEN_EVENTS_KEY, JSON.stringify([...ids].slice(-200)));
  } catch {
    // Browser storage is optional; the server still owns alert state.
  }
}

function currentNotificationPermission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

export function MonitoringAlertsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const hasAccess = Boolean(user && canAccessScreen(user.role, "monitoring"));
  const seenEvents = useRef(loadSeenEvents());
  const activeNotifications = useRef(new Map<string, Notification>());
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | "unsupported">(
    currentNotificationPermission,
  );

  const cardsQuery = useQuery({
    queryKey: queryKeys.monitoringCards(),
    queryFn: ({ signal }) => fetchMonitoringCards(signal),
    enabled: hasAccess,
    refetchInterval: hasAccess ? 4_000 : false,
    refetchIntervalInBackground: true,
    staleTime: 1_000,
  });
  const eventsQuery = useQuery({
    queryKey: [...queryKeys.monitoringEvents(), user?.id],
    queryFn: ({ signal }) => fetchMonitoringEvents(signal),
    enabled: hasAccess,
    refetchInterval: hasAccess ? 4_000 : false,
    refetchIntervalInBackground: true,
    staleTime: 1_000,
  });

  const loadedCards = useMemo(() => cardsQuery.data?.data ?? [], [cardsQuery.data?.data]);
  const events = useMemo(() => eventsQuery.data?.data ?? [], [eventsQuery.data?.data]);
  const pendingEvents = useMemo(
    () => events.filter((event) => !event.acknowledgedAtUtc && !event.thresholdSuppressed),
    [events],
  );

  const cards = useMemo(() => loadedCards.map((card) => ({ ...card, pendingAlertCount: pendingEvents.filter((event) => event.cardId === card.id).length })), [loadedCards, pendingEvents]);

  useEffect(() => {
    const pendingIds = new Set(pendingEvents.filter(event=>!event.muted).map((event) => event.id));
    activeNotifications.current.forEach((notification, id) => {
      if (!pendingIds.has(id)) { notification.close(); activeNotifications.current.delete(id); }
    });
    if (desktopPermission !== "granted") return;
    const unseen = pendingEvents.filter((event) => !event.muted && !seenEvents.current.has(`${user?.id}:${event.id}`));
    unseen.forEach((event) => {
      try {
      const notification = new Notification(`${event.severity.toUpperCase()} · ${event.cardTitle}`, {
        body: `${monitoringRejectionLabel(event)} · ${event.newRowCount} new row${event.newRowCount === 1 ? "" : "s"}`,
        tag: event.id,
        requireInteraction: event.severity === "critical",
      });
      notification.onclick = () => {
        window.focus();
        window.location.assign(`/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`);
        notification.close();
      };
      activeNotifications.current.set(event.id, notification);
      seenEvents.current.add(`${user?.id}:${event.id}`);
      } catch { /* Keep the in-app alert available if the OS blocks notifications. */ }
    });
    if (unseen.length > 0) saveSeenEvents(seenEvents.current);
  }, [desktopPermission, pendingEvents, user?.id]);

  useEffect(() => {
    const needsBrowserSound = pendingEvents.some((event) => !event.muted && event.alertMode === "sound" && (!event.backgroundSound || event.acknowledgementMode === "individual"));
    if (!needsBrowserSound) return;
    const beep = () => playAlertBeep(pendingEvents.some(event => !event.muted && event.priority === 'star') ? 'star' : 'standard');
    beep();
    const timer = window.setInterval(beep, 4_000);
    return () => window.clearInterval(timer);
  }, [pendingEvents]);

  useEffect(() => {
    const notifications = activeNotifications.current;
    return () => { notifications.forEach(notification=>notification.close());notifications.clear(); };
  }, [user?.id]);

  const requestDesktopPermission = useCallback(async () => {
    if (!("Notification" in window)) {
      setDesktopPermission("unsupported");
      return;
    }
    const permission = await Notification.requestPermission();
    setDesktopPermission(permission);
    if (permission === "granted") playAlertBeep();
  }, []);

  const invalidateMonitoring = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringCards() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringEvents() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.monitoringAdminCards() }),
    ]);
  }, [queryClient]);

  const acknowledge = useCallback(async (cardId: string, eventId?: string) => {
    await acknowledgeMonitoringCardRequest(cardId, eventId);
    await invalidateMonitoring();
  }, [invalidateMonitoring]);

  const mute = useCallback(async (cardId: string, scope: MonitoringMuteScope) => {
    await muteMonitoringCardRequest(cardId, scope);
    await invalidateMonitoring();
  }, [invalidateMonitoring]);

  return (
    <MonitoringAlertsContext.Provider
      value={{
        cards,
        events,
        pendingEvents,
        isLoading: cardsQuery.isPending || eventsQuery.isPending,
        pollingError: cardsQuery.isError || eventsQuery.isError,
        desktopPermission,
        requestDesktopPermission,
        acknowledge,
        mute,
      }}
    >
      {children}
    </MonitoringAlertsContext.Provider>
  );
}

export function useMonitoringAlerts(): MonitoringAlertsContextValue {
  const context = useContext(MonitoringAlertsContext);
  if (!context) throw new Error("useMonitoringAlerts must be used within MonitoringAlertsProvider");
  return context;
}
