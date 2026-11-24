import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import { getStoredToken } from "../api/client";
import { fetchUserSettings, updateUserSettings } from "../api/screens/userSettings";
import type { InvestigationItem, SavedPortalView, UserSettings } from "../api/types";
import { useAuth } from "./AuthContext";

interface WorkspaceContextValue {
  savedViews: SavedPortalView[];
  investigationItems: InvestigationItem[];
  isLoading: boolean;
  saveError: string | null;
  saveView: (view: Omit<SavedPortalView, "id" | "createdAtUtc">) => Promise<void>;
  removeView: (id: string) => Promise<void>;
  restoreView: (view: SavedPortalView) => Promise<void>;
  pinItem: (item: Omit<InvestigationItem, "id" | "createdAtUtc">) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  restoreItem: (item: InvestigationItem) => Promise<void>;
  clearInvestigation: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const EMPTY_SETTINGS: UserSettings = {
  autoRefresh: {},
  monitoringView: { search: "", severity: "all", state: "all", resultFilters: [] },
  savedViews: [],
  investigationItems: [],
  updatedAtUtc: null,
};

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const writeVersion = useRef(0);
  const loadFailed = useRef(false);
  const [saveError,setSaveError] = useState<string|null>(null);
  const [settings, setSettings] = useState<UserSettings>(EMPTY_SETTINGS);
  const [isLoading, setIsLoading] = useState(false);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!user || !token) {
      ++writeVersion.current;settingsRef.current=EMPTY_SETTINGS;setSettings(EMPTY_SETTINGS);setSaveError(null);setIsLoading(false);
      return;
    }
    let cancelled = false;
    const version = ++writeVersion.current;
    loadFailed.current=false;
    settingsRef.current = EMPTY_SETTINGS;setSettings(EMPTY_SETTINGS);setSaveError(null);
    setIsLoading(true);
    void queryClient.fetchQuery({ queryKey:queryKeys.userSettings(user.id), queryFn:({signal})=>fetchUserSettings(signal), staleTime:300000 })
      .then((response) => {
        if (!cancelled && version===writeVersion.current && response.data[0]) { settingsRef.current=response.data[0];setSettings(response.data[0]); }
      })
      .catch(() => { if (!cancelled && version===writeVersion.current) { loadFailed.current=true;setSaveError('Workspace settings could not be loaded. Reload the portal before editing saved views or investigation items.'); } })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [token, user, queryClient]);

  const persist = useCallback(async (next: UserSettings) => {
    if (loadFailed.current) return;
    const version = ++writeVersion.current;
    const ownerToken = getStoredToken();
    const previous = settingsRef.current;
    settingsRef.current = next;setSettings(next);
    const operation = saveQueue.current.catch(() => undefined).then(async () => {
      if (ownerToken !== getStoredToken()) return;
      try {
        const response = await updateUserSettings({ savedViews:next.savedViews, investigationItems:next.investigationItems });
        if (version===writeVersion.current && ownerToken===getStoredToken() && response.data[0]) {
          settingsRef.current=response.data[0];setSettings(response.data[0]);setSaveError(null);
          queryClient.setQueryData(queryKeys.userSettings(user?.id),response);
        }
      } catch (error) {
        if (version===writeVersion.current && ownerToken===getStoredToken()) {
          if(error instanceof Error && error.message==='Change cancelled. No request was sent.') {
            settingsRef.current=previous;setSettings(previous);setSaveError(null);
          } else setSaveError('Workspace changes could not be saved. They remain available in this session; your next edit will retry.');
        }
      }
    });
    saveQueue.current=operation;
    await operation;
  }, [queryClient,user?.id]);

  const saveView = useCallback(async (view: Omit<SavedPortalView, "id" | "createdAtUtc">) => {
    const current = settingsRef.current;
    const duplicate = current.savedViews.find((item) => item.path === view.path);
    const savedViews = duplicate
      ? current.savedViews.map((item) => item.id === duplicate.id ? { ...item, name: view.name } : item)
      : [{ ...view, id: newId("view"), createdAtUtc: new Date().toISOString() }, ...current.savedViews].slice(0, 30);
    await persist({ ...current, savedViews });
  }, [persist]);

  const removeView = useCallback(async (id: string) => {
    const current = settingsRef.current;
    await persist({ ...current, savedViews: current.savedViews.filter((item) => item.id !== id) });
  }, [persist]);

  const restoreView = useCallback(async (view: SavedPortalView) => {
    const current=settingsRef.current;
    if(current.savedViews.some(item=>item.id===view.id))return;
    await persist({...current,savedViews:[view,...current.savedViews].slice(0,30)});
  },[persist]);

  const pinItem = useCallback(async (item: Omit<InvestigationItem, "id" | "createdAtUtc">) => {
    const current = settingsRef.current;
    const duplicate = current.investigationItems.find((entry) => entry.kind === item.kind && entry.path === item.path);
    if (duplicate) return;
    const investigationItems = [
      { ...item, id: newId("case"), createdAtUtc: new Date().toISOString() },
      ...current.investigationItems,
    ].slice(0, 100);
    await persist({ ...current, investigationItems });
  }, [persist]);

  const removeItem = useCallback(async (id: string) => {
    const current = settingsRef.current;
    await persist({ ...current, investigationItems: current.investigationItems.filter((item) => item.id !== id) });
  }, [persist]);

  const restoreItem = useCallback(async (item: InvestigationItem) => {
    const current=settingsRef.current;
    if(current.investigationItems.some(entry=>entry.id===item.id))return;
    await persist({...current,investigationItems:[item,...current.investigationItems].slice(0,100)});
  },[persist]);

  const clearInvestigation = useCallback(async () => {
    const current = settingsRef.current;
    await persist({ ...current, investigationItems: [] });
  }, [persist]);

  const value = useMemo<WorkspaceContextValue>(() => ({
    savedViews: settings.savedViews ?? [],
    investigationItems: settings.investigationItems ?? [],
    isLoading,
    saveError,
    saveView,
    removeView,
    restoreView,
    pinItem,
    removeItem,
    restoreItem,
    clearInvestigation,
  }), [settings.savedViews, settings.investigationItems, isLoading, saveError, saveView, removeView, restoreView, pinItem, removeItem, restoreItem, clearInvestigation]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return context;
}
