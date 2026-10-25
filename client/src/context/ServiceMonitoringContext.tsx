import { serviceAlertKind } from '../lib/serviceAlertPolicy';
import { ApiError } from '../api/client';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { canAccessScreen } from '../lib/permissions';
import { fetchServices, acknowledgeService, statusLabel, type ServiceSnapshot } from '../api/screens/serviceMonitoring';
interface Value {data:ServiceSnapshot|undefined;isPending:boolean;isError:boolean;error:Error|null;refresh:()=>void;acknowledge:(id:string,incident:string)=>Promise<void>;alertsEnabled:boolean;enableAlerts:()=>Promise<void>;disableAlerts:()=>void;alertMessage:string}
const Context=createContext<Value|null>(null);
export function ServiceMonitoringProvider({children}:{children:ReactNode}){
  const {user}=useAuth(),navigate=useNavigate(),queryClient=useQueryClient();
  const userId=user?.id;
  const enabled=Boolean(user&&canAccessScreen(user.role,'service-monitoring'));
  const query=useQuery({queryKey:['service-monitoring',user?.id],queryFn:({signal})=>fetchServices(signal),enabled,refetchInterval:5000,refetchIntervalInBackground:true,staleTime:2000});
  const [alertsEnabled,setAlertsEnabled]=useState(false),[alertMessage,setAlertMessage]=useState('');
  const receipts=useRef(new Map<string,number>()),previous=useRef(new Map<string,string>()),audio=useRef<AudioContext|null>(null),notifications=useRef(new Map<string,Notification>());
  useEffect(()=>{let opted=false;try{opted=Boolean(userId&&localStorage.getItem(`dma-service-alerts:${userId}`)==='1');}catch{/* optional preference */}setAlertsEnabled(opted);setAlertMessage(opted?'Alerts enabled for this browser. Interact with the portal to allow sound if the browser requires it.':'');receipts.current.clear();previous.current.clear();for(const note of notifications.current.values())note.close();notifications.current.clear();},[userId]);
  useEffect(()=>{if(!alertsEnabled)return;const unlock=()=>{try{audio.current??=new AudioContext();void audio.current.resume().catch(()=>undefined);}catch{/* visual fallback */}};window.addEventListener('pointerdown',unlock,{once:true});window.addEventListener('keydown',unlock,{once:true});return()=>{window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);};},[alertsEnabled]);
  useEffect(()=>()=>{void audio.current?.close().catch(()=>undefined);for(const note of notifications.current.values())note.close();},[]);
  const enableAlerts=async()=>{
    try{audio.current??=new AudioContext();void audio.current.resume().catch(()=>undefined);}catch{/* Text alerts remain available. */}
    let permitted=false;
    if('Notification' in window){try{permitted=(await Notification.requestPermission())==='granted';}catch{/* browser policy */}}
    try{if(user)localStorage.setItem(`dma-service-alerts:${user.id}`,'1');}catch{/* optional preference */}
    setAlertsEnabled(true);setAlertMessage(permitted?'Browser notifications and sound enabled for this browser.':'Sound enabled where supported. Browser notifications are unavailable or denied; visual alerts remain active.');
  };
  const disableAlerts=()=>{try{if(user)localStorage.setItem(`dma-service-alerts:${user.id}`,'0');}catch{/* optional preference */}setAlertsEnabled(false);setAlertMessage('Sound and browser notifications disabled for this browser.');for(const note of notifications.current.values())note.close();notifications.current.clear();};
  useEffect(()=>{
    if(!enabled||!query.data||query.isError||query.data.monitorError)return;
    const ids=new Set(query.data.services.map(service=>service.id));
    for(const [id,note] of notifications.current)if(!ids.has(id)){note.close();notifications.current.delete(id);previous.current.delete(id);}
    const now=Date.now();let sound=false,critical=false,notified=0;
    for(const service of query.data.services){
      if(service.ack||!service.notifications||['inactive','paused','checking'].includes(service.status)){notifications.current.get(service.id)?.close();notifications.current.delete(service.id);}
      const last=previous.current.get(service.id);previous.current.set(service.id,service.status);
      const decision=serviceAlertKind(service,last,service.incidentId?receipts.current.get(service.incidentId):undefined,now);
      const recovery=decision==='recovery';
      if(!alertsEnabled||!decision)continue;
      if(service.incidentId)receipts.current.set(service.incidentId,now);
      if(service.sound){sound=true;critical ||= service.status==='disconnected';}
      if(service.notifications&&'Notification' in window&&Notification.permission==='granted'&&notified<5){
        const key=service.id;notifications.current.get(key)?.close();
        try { const note=new Notification(`${recovery?'Recovered':service.status==='disconnected'?'CRITICAL':statusLabel(service.status)} · ${service.name}`,{body:`${service.category} · ${recovery?'Connected':statusLabel(service.status)} · Select to open service monitoring.`,tag:`dma-service-${service.id}`,requireInteraction:service.status==='disconnected'});
        note.onclick=()=>{window.focus();navigate(`/service-monitoring?service=${encodeURIComponent(service.id)}`);note.close();};notifications.current.set(key,note);notified++; } catch { setAlertMessage('Browser notifications could not be shown. Visual alerts remain active.'); }
      }
    }
    if(receipts.current.size>300)receipts.current=new Map([...receipts.current].slice(-200));
    if(sound&&audio.current?.state==='running'){
      try{const ctx=audio.current,osc=ctx.createOscillator(),gain=ctx.createGain();osc.type=critical?'triangle':'sine';osc.frequency.value=critical?440:880;gain.gain.setValueAtTime(.001,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.15,ctx.currentTime+.03);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.7);osc.connect(gain);gain.connect(ctx.destination);osc.onended=()=>{osc.disconnect();gain.disconnect();};osc.start();osc.stop(ctx.currentTime+.75);}catch{/* visual fallback */}
    }
  },[query.data,query.isError,enabled,alertsEnabled,navigate]);
  const refresh=()=>{void query.refetch();};
  const acknowledge=async(id:string,incident:string)=>{await acknowledgeService(id,incident);notifications.current.get(id)?.close();await queryClient.invalidateQueries({queryKey:['service-monitoring',user?.id]});};
  const denied=query.error instanceof ApiError&&[401,403].includes(query.error.status);
  return <Context.Provider value={{data:enabled&&!denied?query.data:undefined,isPending:enabled&&query.isPending,isError:enabled&&query.isError,error:query.error,refresh,acknowledge,alertsEnabled,enableAlerts,disableAlerts,alertMessage}}>{children}</Context.Provider>;
}
export function useServiceMonitoring(){const value=useContext(Context);if(!value)throw new Error('Service monitoring provider is required.');return value;}
