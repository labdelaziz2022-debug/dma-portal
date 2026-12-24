import { isApiRejectionMuted, type ApiRejectionMute } from '../lib/apiRejectionMutes';
import { groupMonitoringEvents, shouldNotifyIssue, type NotificationReceipt } from "../lib/notificationGroups";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  acknowledgeMonitoringCard as acknowledgeMonitoringCardRequest,
  fetchMonitoringCards,
  fetchMonitoringEvents,
  muteMonitoringCard as muteMonitoringCardRequest,
} from "../api/screens/monitoring";
import { queryKeys } from "../api/queryKeys";
import type { MonitoringAlertEvent, MonitoringCardSnapshot, MonitoringMuteScope } from "../api/types";
import { inQuietHours, playAlertBeep } from "../lib/alerts";
import { canAccessScreen } from "../lib/permissions";
import { monitoringRejectionLabel } from "../lib/monitoringEvent";
import { useAuth } from "./AuthContext";
import { openNotificationRoute } from "../lib/notificationClick";
import { useAlertsStore } from "./AlertsContext";
import { fetchApiRejections, type ApiRejection, type ApiRejectionsReport } from "../api/screens/portalApis";

interface MonitoringAlertsContextValue {
  cards: MonitoringCardSnapshot[];
  events: MonitoringAlertEvent[];
  pendingEvents: MonitoringAlertEvent[];
  isLoading: boolean;
  pollingError: boolean;
  lastSyncAtUtc:string|null;
  desktopPermission: NotificationPermission | "unsupported";
  requestDesktopPermission: () => Promise<void>;
  apiRejections: ApiRejectionsReport | undefined;
  apiRejectionsLoading: boolean;
  apiRejectionsError: boolean;
  apiRefreshSeconds: number;
  setApiRefreshSeconds: (seconds:number) => void;
  apiRejectionPendingCount: number;
  apiRejectionPendingRows: ApiRejection[];
  apiRejectionMutes: ApiRejectionMute[];
  addApiRejectionMute: (rule: ApiRejectionMute) => void;
  removeApiRejectionMute: (id: string) => void;
  acknowledgeApiRejections: () => void;
  refreshApiRejections: () => Promise<void>;
  ringingEvents: MonitoringAlertEvent[];
  acknowledgeRinging: (includeSilent?:boolean) => Promise<number>;
  acknowledge: (cardId: string, eventId?: string) => Promise<void>;
  mute: (cardId: string, scope: MonitoringMuteScope) => Promise<void>;
}

const MonitoringAlertsContext = createContext<MonitoringAlertsContextValue | null>(null);
const SEEN_EVENTS_KEY = "dma-portal.monitoring.seen-events";
const API_ACK_KEY = "dma-portal.api-rejections.acknowledged";
const cairoDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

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
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notifyPrefs } = useAlertsStore();
  const queryClient = useQueryClient();
  const hasAccess = Boolean(user && canAccessScreen(user, "monitoring"));
  const receipts = useRef(new Map<string,NotificationReceipt>());
  const lastSound = useRef({at:0,critical:false});
  const seenEvents = useRef(loadSeenEvents());
  const activeNotifications = useRef(new Map<string, Notification>());
  const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | "unsupported">(
    currentNotificationPermission,
  );
  const [apiRefreshSeconds,setRefreshSeconds]=useState(3);
  useEffect(()=>{try{const value=Number(localStorage.getItem(`dma-api-refresh:${user?.id}`));setRefreshSeconds([3,5,10,15,30,60].includes(value)?value:3);}catch{setRefreshSeconds(3);}},[user?.id]);
  const setApiRefreshSeconds=useCallback((seconds:number)=>{if(![3,5,10,15,30,60].includes(seconds))return;setRefreshSeconds(seconds);try{localStorage.setItem(`dma-api-refresh:${user?.id}`,String(seconds));}catch{/* Optional persistence. */}},[user?.id]);
  const [apiAcknowledgedIds,setApiAcknowledgedIds]=useState<Set<number>>(new Set());

  const cardsQuery = useQuery({
    queryKey: queryKeys.monitoringCards(),
    queryFn: ({ signal }) => fetchMonitoringCards(signal),
    enabled: hasAccess,
    refetchInterval: hasAccess ? 4_000 : false,
    refetchIntervalInBackground: false,
    staleTime: 1_000,
  });
  const eventsQuery = useQuery({
    queryKey: [...queryKeys.monitoringEvents(), user?.id],
    queryFn: ({ signal }) => fetchMonitoringEvents(signal),
    enabled: hasAccess,
    refetchInterval: hasAccess ? 4_000 : false,
    refetchIntervalInBackground: false,
    staleTime: 1_000,
  });
  const apiRejectionsQuery=useQuery({
    queryKey:['api-rejected-orders',user?.id,user?.role,user?.desks,user?.canRevealNin],
    queryFn:({signal})=>fetchApiRejections(signal),enabled:hasAccess,
    refetchInterval:hasAccess?apiRefreshSeconds*1000:false,refetchIntervalInBackground:true,retry:false,staleTime:1_000,
  });
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(`${API_ACK_KEY}:${user?.id}:${cairoDay()}`)??'[]');setApiAcknowledgedIds(new Set(Array.isArray(saved)?saved.filter(Number.isSafeInteger):[]));}catch{setApiAcknowledgedIds(new Set());}},[user?.id]);
  const muteKey = user?.id == null ? null : `dma-portal.api-rejection-mutes:${user.id}`;
  const [storedMutes, setStoredMutes] = useState<{ key: string | null; rules: ApiRejectionMute[] }>({ key: null, rules: [] });
  const [muteClock, setMuteClock] = useState(Date.now);
  useEffect(() => {
    let rules: ApiRejectionMute[] = [];
    try {
      const saved: unknown = muteKey ? JSON.parse(localStorage.getItem(muteKey) ?? '[]') : [];
      if (Array.isArray(saved)) rules = saved.filter(rule => rule && typeof rule.id === 'string' &&
        rule.fields && typeof rule.fields === 'object' && (rule.expiresAt === null || Number.isFinite(rule.expiresAt)));
    } catch {/* Keep the current session usable. */}
    setStoredMutes({ key: muteKey, rules });
  }, [muteKey]);
  useEffect(() => {
    if (!storedMutes.rules.some(rule => rule.expiresAt !== null && rule.expiresAt > muteClock)) return;
    const timer = window.setTimeout(() => setMuteClock(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [muteClock, storedMutes.rules]);
  const apiRejectionMutes = useMemo(() => storedMutes.key === muteKey
    ? storedMutes.rules.filter(rule => rule.expiresAt === null || rule.expiresAt > muteClock) : [],
    [storedMutes, muteKey, muteClock]);
  function saveApiRejectionMutes(rules: ApiRejectionMute[]) {
    if (!muteKey) return;
    setMuteClock(Date.now());
    setStoredMutes({ key: muteKey, rules });
    try { localStorage.setItem(muteKey, JSON.stringify(rules)); } catch {/* Keep rules for this session. */}
  }
  const apiPendingRows=useMemo(()=>[...(apiRejectionsQuery.data?.data.filter(row=>!apiAcknowledgedIds.has(row.dmaServiceMessageID) && !isApiRejectionMuted(row, apiRejectionMutes, muteClock))??[])].sort((left,right)=>{
    const timeDifference=Date.parse(right.orderDateTime)-Date.parse(left.orderDateTime);
    return Number.isFinite(timeDifference)&&timeDifference!==0?timeDifference:right.dmaServiceMessageID-left.dmaServiceMessageID;
  }),[apiRejectionsQuery.data?.data,apiAcknowledgedIds,apiRejectionMutes,muteClock]);
  const acknowledgeApiRejections=useCallback(()=>{const ids=new Set([...apiAcknowledgedIds,...apiPendingRows.map(row=>row.dmaServiceMessageID)]);setApiAcknowledgedIds(ids);try{localStorage.setItem(`${API_ACK_KEY}:${user?.id}:${cairoDay()}`,JSON.stringify([...ids]));}catch{/* Browser persistence is optional. */}activeNotifications.current.get('api-rejected-orders')?.close();activeNotifications.current.delete('api-rejected-orders');},[apiAcknowledgedIds,apiPendingRows,user?.id]);

  const loadedCards = useMemo(() => cardsQuery.data?.data ?? [], [cardsQuery.data?.data]);
  const events = useMemo(() => eventsQuery.data?.data ?? [], [eventsQuery.data?.data]);
  const pendingEvents = useMemo(
    () => events.filter((event) => !event.acknowledgedAtUtc && !event.thresholdSuppressed),
    [events],
  );

  const cards = useMemo(() => {
    const pendingByCard=new Map<string,number>();
    for(const event of pendingEvents)pendingByCard.set(event.cardId,(pendingByCard.get(event.cardId)??0)+1);
    return loadedCards.map((card) => ({ ...card, pendingAlertCount: pendingByCard.get(card.id)??0 }));
  }, [loadedCards, pendingEvents]);

  useEffect(() => {
    const groups=groupMonitoringEvents(pendingEvents.filter(event=>!event.muted));
    const pendingIds=new Set(groups.map(group=>`${user?.id}:${group.key}`));
    activeNotifications.current.forEach((notification,key)=>{if(key!=='api-rejected-orders'&&!pendingIds.has(key)){notification.close();activeNotifications.current.delete(key);}});
    for(const key of receipts.current.keys())if(key!=='api-rejected-orders'&&!pendingIds.has(key))receipts.current.delete(key);
    if(notifyPrefs.desktop===false||desktopPermission!=="granted"||inQuietHours(notifyPrefs))return;
    for(const group of groups){
      const key=`${user?.id}:${group.key}`;
      const unseen=group.events.filter(event=>!seenEvents.current.has(`${user?.id}:${event.id}`));
      if(!unseen.length)continue;
      if(!shouldNotifyIssue(receipts.current.get(key),group.rows,group.critical,Date.now())){
        unseen.forEach(event=>seenEvents.current.add(`${user?.id}:${event.id}`));continue;
      }
      try{
        const event=group.latest;
        const notification=new Notification(`${group.critical?'CRITICAL':event.severity.toUpperCase()} · ${event.cardTitle}`,{silent:true,body:`${monitoringRejectionLabel(event)} · ${group.rows} new rows across ${group.events.length} pending event(s)`,tag:`dma:${key}`,requireInteraction:group.critical});
        notification.onclick=(click)=>openNotificationRoute(click, `/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`, navigate, ()=>notification.close());
        activeNotifications.current.get(key)?.close();activeNotifications.current.set(key,notification);
        receipts.current.set(key,{at:Date.now(),rows:group.rows,critical:group.critical});
        unseen.forEach(item=>seenEvents.current.add(`${user?.id}:${item.id}`));
      }catch{/* The bell retains all events when desktop delivery is blocked. */}
    }
    saveSeenEvents(seenEvents.current);
  }, [desktopPermission, pendingEvents, user?.id, navigate, notifyPrefs]);

  useEffect(()=>{
    if(!apiPendingRows.length){activeNotifications.current.get('api-rejected-orders')?.close();activeNotifications.current.delete('api-rejected-orders');return;}
    if(notifyPrefs.desktop===false||desktopPermission!=="granted"||inQuietHours(notifyPrefs))return;
    const fingerprint=apiPendingRows.map(row=>row.dmaServiceMessageID).sort((a,b)=>a-b).join(',');
    const receipt=receipts.current.get('api-rejected-orders');
    if(receipt?.fingerprint===fingerprint)return;
    try{const latest=apiPendingRows[0];const notification=new Notification('Rejected Orders API',{silent:true,body:`${apiPendingRows.length} unacknowledged rejection${apiPendingRows.length===1?'':'s'}${latest?.rejectionReason?` · ${latest.rejectionReason}`:''}`,tag:'dma:api-rejected-orders',requireInteraction:true});notification.onclick=click=>openNotificationRoute(click,'/monitoring?apiRejectedOrders=1',navigate,()=>notification.close());activeNotifications.current.get('api-rejected-orders')?.close();activeNotifications.current.set('api-rejected-orders',notification);receipts.current.set('api-rejected-orders',{at:Date.now(),rows:apiPendingRows.length,critical:true,fingerprint});}catch{/* Bell and visual alert remain available. */}
  },[apiPendingRows,desktopPermission,navigate,notifyPrefs]);

  const ringingEvents=useMemo(()=>pendingEvents.filter(event=>!event.muted&&event.alertMode==='sound'&&(!event.backgroundSound||event.acknowledgementMode==='individual')),[pendingEvents]);
  useEffect(() => {
    const audible=ringingEvents;
    if(!audible.length&&!apiPendingRows.length){lastSound.current={at:0,critical:false};return;}
    const critical=apiPendingRows.length>0||audible.some(event=>event.priority==='star'||event.severity==='critical');
    if(!critical)lastSound.current.critical=false;
    const beep=()=>{if(notifyPrefs.sound&&!inQuietHours(notifyPrefs)&&((critical&&!lastSound.current.critical)||Date.now()-lastSound.current.at>=(critical?15000:60000))){playAlertBeep(critical?'star':'standard');lastSound.current={at:Date.now(),critical};}};
    beep();const timer=window.setInterval(beep,1000);return()=>window.clearInterval(timer);
  }, [ringingEvents, apiPendingRows.length, notifyPrefs]);

  useEffect(() => {
    const notifications = activeNotifications.current;
    const notificationReceipts=receipts.current;
    return () => { notifications.forEach(notification=>notification.close());notifications.clear();notificationReceipts.clear();lastSound.current={at:0,critical:false}; };
  }, [user?.id]);

  const requestDesktopPermission = useCallback(async () => {
    if (!("Notification" in window)) {
      setDesktopPermission("unsupported");
      return;
    }
    const permission = await Notification.requestPermission();
    setDesktopPermission(permission);
    if (permission === "granted"&&notifyPrefs.sound&&!inQuietHours(notifyPrefs)) playAlertBeep();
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
        ringingEvents,
        acknowledgeRinging: async (includeSilent=false) => {
          const snapshot=includeSilent?pendingEvents:ringingEvents;
          if(apiPendingRows.length) acknowledgeApiRejections();
          // Only acknowledge IDs in this snapshot. Later events stay pending.
          let failures=0;
          for(let i=0;i<snapshot.length;i+=5){
            const results=await Promise.allSettled(snapshot.slice(i,i+5).map(event=>
              acknowledgeMonitoringCardRequest(event.cardId,event.id)));
            failures+=results.filter(result=>result.status==='rejected').length;
          }
          if(snapshot.length)await invalidateMonitoring();
          return failures;
        },
        isLoading: cardsQuery.isPending || eventsQuery.isPending,
        pollingError: cardsQuery.isError || eventsQuery.isError,
        lastSyncAtUtc:cardsQuery.dataUpdatedAt&&eventsQuery.dataUpdatedAt?new Date(Math.min(cardsQuery.dataUpdatedAt,eventsQuery.dataUpdatedAt)).toISOString():null,
        desktopPermission,
        requestDesktopPermission,
        apiRejections:apiRejectionsQuery.data,
        apiRejectionsLoading:apiRejectionsQuery.isPending||apiRejectionsQuery.isFetching,
        apiRejectionsError:apiRejectionsQuery.isError,
        apiRefreshSeconds,
        setApiRefreshSeconds,
        apiRejectionPendingCount:apiPendingRows.length,
        apiRejectionPendingRows:apiPendingRows,
        apiRejectionMutes,
        addApiRejectionMute: rule => saveApiRejectionMutes([...apiRejectionMutes, rule]),
        removeApiRejectionMute: id => saveApiRejectionMutes(apiRejectionMutes.filter(rule => rule.id !== id)),
        acknowledgeApiRejections,
        refreshApiRejections:async()=>{await apiRejectionsQuery.refetch();},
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
