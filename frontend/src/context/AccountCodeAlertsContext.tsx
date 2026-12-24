import {loadNotifyPrefs,inQuietHours} from "../lib/alerts";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { fetchAccountCodeDuplicateAlert } from "../api/screens/accountCodes";
import { queryKeys } from "../api/queryKeys";
import type { AccountCodeDuplicateAlert } from "../api/types";
import { canAccessScreen } from "../lib/permissions";
import { useAuth } from "./AuthContext";

interface AccountCodeAlertsContextValue {
  alert: AccountCodeDuplicateAlert | null;
  pending: boolean;
  isLoading: boolean;
  desktopPermission: NotificationPermission | "unsupported";
  acknowledge: () => void;
  requestDesktopPermission: () => Promise<void>;
}

const AccountCodeAlertsContext = createContext<AccountCodeAlertsContextValue | null>(null);

function permission(): NotificationPermission | "unsupported" {
  return "Notification" in window ? Notification.permission : "unsupported";
}

function storageKey(userId: string, kind: "ack" | "notified") {
  return `dma-portal.account-code-duplicates.${kind}.${userId}`;
}

function readStorage(key: string): string {
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}

function writeStorage(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* optional browser storage */ }
}

export function AccountCodeAlertsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const hasAccess = Boolean(user && canAccessScreen(user, "codes"));
  const [ackedFingerprint, setAckedFingerprint] = useState("");
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | "unsupported">(permission);

  useEffect(() => {
    setAckedFingerprint(user ? readStorage(storageKey(user.id, "ack")) : "");
  }, [user]);

  const query = useQuery({
    queryKey: queryKeys.accountCodeDuplicateAlert(),
    queryFn: ({ signal }) => fetchAccountCodeDuplicateAlert(signal),
    enabled: hasAccess,
    refetchInterval: hasAccess ? 60_000 : false,
    refetchIntervalInBackground: true,
    staleTime: 20_000,
  });
  const alert = query.data?.data[0] ?? null;
  const pending = Boolean(alert && alert.duplicateGroups > 0 && alert.fingerprint !== ackedFingerprint);

  useEffect(() => {
    if (loadNotifyPrefs().desktop===false||inQuietHours(loadNotifyPrefs())||!user || !alert || !pending || desktopPermission !== "granted") return;
    const key = storageKey(user.id, "notified");
    if (readStorage(key) === alert.fingerprint) return;
    const notification = new Notification("DMA account-code duplicate alert", {silent:true,
      body: `${alert.duplicateGroups.toLocaleString()} client / market / type slots contain ${alert.extraRows.toLocaleString()} extra rows.`,
      tag: `account-code-duplicates-${alert.fingerprint}`,
      requireInteraction: true,
    });
    notification.onclick = () => {
      window.focus();
      navigate("/codes?tab=coverage&issue=duplicate");
      notification.close();
    };
    writeStorage(key, alert.fingerprint);
  }, [alert, desktopPermission, pending, user, navigate]);

  const acknowledge = useCallback(() => {
    if (loadNotifyPrefs().desktop===false||inQuietHours(loadNotifyPrefs())||!user || !alert) return;
    writeStorage(storageKey(user.id, "ack"), alert.fingerprint);
    setAckedFingerprint(alert.fingerprint);
  }, [alert, user]);

  const requestDesktopPermission = useCallback(async () => {
    if (!("Notification" in window)) { setDesktopPermission("unsupported"); return; }
    setDesktopPermission(await Notification.requestPermission());
  }, []);

  const value = useMemo<AccountCodeAlertsContextValue>(() => ({
    alert,
    pending,
    isLoading: query.isPending,
    desktopPermission,
    acknowledge,
    requestDesktopPermission,
  }), [acknowledge, alert, desktopPermission, pending, query.isPending, requestDesktopPermission]);

  return <AccountCodeAlertsContext.Provider value={value}>{children}</AccountCodeAlertsContext.Provider>;
}

export function useAccountCodeAlerts(): AccountCodeAlertsContextValue {
  const context = useContext(AccountCodeAlertsContext);
  if (!context) throw new Error("useAccountCodeAlerts must be used within AccountCodeAlertsProvider");
  return context;
}
