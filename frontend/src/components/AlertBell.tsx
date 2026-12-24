import {formatLocalDateTime,timestampMilliseconds} from '../lib/time';
import { groupMonitoringEvents } from "../lib/notificationGroups";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAlertsStore } from '../context/AlertsContext';
import { useMonitoringAlerts } from '../context/MonitoringAlertsContext';
import { useAccountCodeAlerts } from '../context/AccountCodeAlertsContext';
import { useAuth } from '../context/AuthContext';
import { canAccessScreen } from '../lib/permissions';
import { monitoringRejectionLabel } from '../lib/monitoringEvent';
import { inQuietHours, playAlertBeep } from '../lib/alerts';
import { fetchTaskReminders, acknowledgeTaskReminder } from '../api/screens/tasks';
import { rejectionFixSide, rejectionOrdersPath } from '../lib/rejectionOrders';

function rejectionAge(value:string,now=Date.now()):string{
 const seconds=Math.max(0,Math.floor((now-timestampMilliseconds(value))/1000));
 if(seconds<60)return `${seconds}s ago`;
 const minutes=Math.floor(seconds/60);if(minutes<60)return `${minutes}m ago`;
 const hours=Math.floor(minutes/60);if(hours<24)return `${hours}h ago`;
 return `${Math.floor(hours/24)}d ago`;
}

export function AlertBell() {
 const navigate=useNavigate(); const client=useQueryClient();const {user}=useAuth();
 const { evaluated, notifyPrefs, setNotifyPrefs }=useAlertsStore();
 const {ringingEvents,acknowledgeRinging,pendingEvents,acknowledge,mute,desktopPermission,requestDesktopPermission,apiRefreshSeconds,apiRejectionPendingCount,apiRejectionPendingRows,acknowledgeApiRejections}=useMonitoringAlerts();
 const [busy,setBusy]=useState(false),[failure,setFailure]=useState("");
 const ringing=ringingEvents.length+apiRejectionPendingCount;
 async function ackAll(){
  setBusy(true);setFailure("");
  try{const failed=await acknowledgeRinging();if(failed)setFailure(failed+" alerts failed. Retry.");}
  catch{setFailure("Check alerts and retry.");}finally{setBusy(false);}
 }
 const {pending:codePending,acknowledge:acknowledgeCodes,alert:codeAlert}=useAccountCodeAlerts();
 const [open,setOpen]=useState(false);const wrapper=useRef<HTMLDivElement>(null);
 const reminderQuery=useQuery({queryKey:['task-reminders',user?.id],queryFn:({signal})=>fetchTaskReminders(signal),enabled:!!user&&canAccessScreen(user,'tasks'),refetchInterval:10000,refetchIntervalInBackground:true});
 const reminders=useMemo(()=>reminderQuery.data?.data??[],[reminderQuery.data]);
 const reminderAck=useMutation({mutationFn:acknowledgeTaskReminder,onSuccess:()=>client.invalidateQueries({queryKey:['task-reminders']})});
 const seen=useRef(new Set<string>());
 useEffect(()=>{
  if(notifyPrefs.desktop===false||inQuietHours(notifyPrefs)||desktopPermission!=='granted')return;
  for(const reminder of reminders) {
   const key=`${user?.id}:${reminder.id}`;if(seen.current.has(key))continue;
   const notification=new Notification('Task follow-up',{silent:true,body:reminder.title,tag:reminder.id});
   notification.onclick=()=>{window.focus();window.location.assign(`/tasks?taskId=${encodeURIComponent(reminder.taskId)}`);notification.close();};
   seen.current.add(key);if(notifyPrefs.sound)playAlertBeep();
  }
 },[reminders,desktopPermission,user?.id,notifyPrefs]);
 useEffect(()=>{const onClick=(event:MouseEvent)=>{if(wrapper.current&&!wrapper.current.contains(event.target as Node))setOpen(false);};if(open)document.addEventListener('mousedown',onClick);return()=>document.removeEventListener('mousedown',onClick);},[open]);
 const groups=groupMonitoringEvents(pendingEvents);
 const [seenBreaches,setSeenBreaches]=useState<string[]>([]);
 useEffect(()=>{setSeenBreaches(current=>current.filter(id=>evaluated.some(item=>item.alert.enabled&&item.breached&&item.alert.id===id)));},[evaluated]);
 useEffect(()=>{setSeenBreaches([]);},[user?.id]);
 const breaches=evaluated.filter(item=>item.alert.enabled&&item.breached&&!seenBreaches.includes(item.alert.id));
 async function acknowledgeInbox(){
  setBusy(true);setFailure('');
  try{
   setSeenBreaches(current=>[...current,...breaches.map(item=>item.alert.id)]);
   if(codePending)acknowledgeCodes();
   let failures=await acknowledgeRinging(true);
   for(const reminder of reminders){
    try{await acknowledgeTaskReminder(reminder.id);}catch{failures++;}
   }
   if(reminders.length)await client.invalidateQueries({queryKey:['task-reminders']});
   if(failures)setFailure(failures+' acknowledgements failed. Retry.');
  }catch{setFailure('Could not acknowledge all items. Refresh and retry.');}
  finally{setBusy(false);}
 }
 const rejectionRows=useMemo(()=>apiRejectionPendingRows.slice().sort((a,b)=>Date.parse(b.orderDateTime)-Date.parse(a.orderDateTime)),[apiRejectionPendingRows]);
 const count=groups.length+reminders.length+breaches.length+(codePending?1:0)+(apiRejectionPendingCount?1:0);
 const go=(path:string)=>{setOpen(false);navigate(path);};
 return <div className="alert-bell" ref={wrapper}>
  {failure&&<span role="alert">{failure}</span>}
  {(ringing>0||busy)&&<button className="btn btn--secondary ack-ringing" disabled={busy} onClick={ackAll}>{busy?"Acknowledging…":"Acknowledge all ringing ("+ringing+")"}</button>}
  {apiRejectionPendingCount>0&&<button type="button" className="alert-bell__rejections" aria-label={`${apiRejectionPendingCount} unacknowledged API rejections`} aria-expanded={open} title="Show unacknowledged rejected orders" onClick={()=>setOpen(!open)}><span aria-hidden="true">!</span><b>{apiRejectionPendingCount}</b></button>}
  <button type="button" className={`alert-bell__btn${count&&notifyPrefs.bellFlash?' alert-bell__btn--flashing':''}`} aria-label={`${count} notifications`} aria-expanded={open} onClick={()=>setOpen(!open)}><span aria-hidden="true">🔔</span>{count>0&&<span className="alert-bell__badge">{count}</span>}</button>
  {open&&<div className="alert-bell__dropdown">
   <header className="notification-inbox-header"><div><strong>Work inbox</strong><small>{count} item{count===1?'':'s'} need attention</small></div><button type="button" className="btn btn--primary" disabled={!count||busy||reminderAck.isPending} onClick={acknowledgeInbox}>Acknowledge all</button>{user?.role==='admin'&&<button type="button" className="portal-text-link" onClick={()=>go('/access-control?section=monitoring')}>Rules</button>}</header>
   {reminderQuery.isError&&<p role="alert">Task follow-ups could not be loaded.</p>}
   {!count&&<p className="empty-state__message">No notifications need attention.</p>}
   {!!reminders.length&&<><h3>Task follow-ups</h3>{reminders.map(item=><article key={item.id} className="notification-inbox-item"><button type="button" className="alert-bell__monitor-link" onClick={()=>go(`/tasks?taskId=${encodeURIComponent(item.taskId)}`)}><strong>{item.title}</strong><small>{new Date(item.createdAtUtc).toLocaleString()} · {item.audience==='team'?'Team follow-up':'Your follow-up'}</small></button><button type="button" className="btn btn--secondary" disabled={reminderAck.isPending} onClick={()=>reminderAck.mutate(item.id)}>Acknowledge</button></article>)}</>}
   {!!apiRejectionPendingCount&&<><h3>API rejections · newest first</h3><section className="alert-bell__rejection-list" aria-label="Unacknowledged rejected orders">{rejectionRows.slice(0,20).map(row=>{const side=String(row.side??row.orderSide??rejectionFixSide(row.rejectionFIXMessage));const path=rejectionOrdersPath({...row,side},[]);const security=row.bloombergCode||row.ricCode||row.isinCode||'Unknown security';return <article key={row.dmaServiceMessageID} className="notification-inbox-item notification-inbox-item--star"><button type="button" className="alert-bell__monitor-link" disabled={!path} onClick={()=>path&&go(path)}><strong>{row.b2BBrokerCode} · {security} · {side==='1'?'Buy':side==='2'?'Sell':side||'Unknown side'}</strong><span>{row.rejectionReason}</span><small>{formatLocalDateTime(row.orderDateTime)} · {rejectionAge(row.orderDateTime)}</small></button></article>;})}</section><article className="notification-inbox-item notification-inbox-item--star"><button type="button" className="alert-bell__monitor-link" onClick={()=>go(`/monitoring?apiRejectedOrders=1`)}><strong>View all Rejected Orders API results</strong><span>{apiRejectionPendingCount} unacknowledged rejection{apiRejectionPendingCount===1?'':'s'}</span><small>Refreshes every {apiRefreshSeconds} seconds</small></button><button type="button" className="btn btn--secondary" onClick={acknowledgeApiRejections}>Ack rejections</button></article></>}
   {!!groups.length&&<><h3>Monitoring · {groups.length} issues / {pendingEvents.length} events</h3>{groups.map(group=><article key={group.key} className={`notification-inbox-item${group.critical?' notification-inbox-item--star':''}`}><button type="button" className="alert-bell__monitor-link" onClick={()=>go(`/monitoring/${encodeURIComponent(group.latest.cardId)}?event=${encodeURIComponent(group.latest.id)}`)}><strong>{group.critical?'★ ':''}{group.latest.cardTitle}</strong><span>{monitoringRejectionLabel(group.latest)}</span><small>{group.rows} new rows · {group.events.length} pending events</small></button><details><summary>Event details &amp; acknowledgements</summary>{group.events.map(event=><div key={event.id}><small>{new Date(event.createdAtUtc).toLocaleString()} · {event.newRowCount} rows{event.muted?' · Muted':''}</small><button type="button" className="btn btn--secondary" onClick={()=>void acknowledge(event.cardId,event.id)}>Acknowledge event</button></div>)}</details><button type="button" className="btn btn--ghost" onClick={()=>void mute(group.latest.cardId,'today')}>Mute sound today</button>{user?.role==='admin'&&<button type="button" className="portal-text-link" onClick={()=>go(`/access-control?monitorCardId=${encodeURIComponent(group.latest.cardId)}`)}>Edit</button>}</article>)}</>}

   {codePending&&codeAlert&&<article className="notification-inbox-item"><button type="button" className="alert-bell__monitor-link" onClick={()=>go('/codes?tab=coverage')}><strong>Client code coverage</strong><span>{codeAlert.duplicateGroups} duplicate groups</span></button><button type="button" className="btn btn--secondary" onClick={acknowledgeCodes}>Acknowledge</button></article>}
   {!!breaches.length&&<><h3>Performance alerts</h3>{breaches.map(item=><article key={item.alert.id} className="notification-inbox-item"><strong>{item.alert.label}</strong><span>{item.currentValue?.toLocaleString()??'—'}</span></article>)}</>}
   <details><summary>Notification preferences</summary><p>Repeated issues are grouped. Visual alerts remain available during quiet hours.</p><div className="alert-bell__notify-prefs">{(['bellFlash','edgeFlash','sound'] as const).map(key=><label key={key}><input type="checkbox" checked={notifyPrefs[key]} onChange={e=>setNotifyPrefs({...notifyPrefs,[key]:e.target.checked})} />{key==='bellFlash'?'Flashing bell':key==='edgeFlash'?'Screen edges':'Sound'}</label>)}<label>Volume {notifyPrefs.volume??70}%<input type="range" min="0" max="100" value={notifyPrefs.volume??70} onChange={e=>setNotifyPrefs({...notifyPrefs,volume:Number(e.target.value)})}/></label>
    <label>Alert sound · {notifyPrefs.audioName||'Default'}<input type="file" accept="audio/*" onChange={e=>{
      const file=e.target.files?.[0]; if(!file)return;
      if(file.size>500000||!file.type.startsWith('audio/'))return window.alert('Choose an audio file under 500 KB.');
      const reader=new FileReader();
      reader.onload=()=>setNotifyPrefs({...notifyPrefs,sound:true,audioName:file.name,audioUrl:String(reader.result)});
      reader.readAsDataURL(file);
    }}/></label>
    <button type="button" className="btn btn--ghost" onClick={()=>playAlertBeep()}>Test sound</button>
    <button type="button" className="btn btn--ghost" onClick={()=>setNotifyPrefs({...notifyPrefs,audioUrl:undefined,audioName:undefined})}>Restore default sound</button>
    <label><input type="checkbox" checked={desktopPermission==='granted'&&notifyPrefs.desktop!==false} onChange={e=>{
      setNotifyPrefs({...notifyPrefs,desktop:e.target.checked});
      if(e.target.checked&&desktopPermission!=='granted')void requestDesktopPermission();
    }}/>Desktop notifications</label>
    {desktopPermission==='denied'&&<small>Allow notifications in browser site settings.</small>}
    {desktopPermission==='unsupported'&&<small>Desktop notifications require a supported browser and HTTPS.</small>}
    {desktopPermission==='granted'&&notifyPrefs.desktop!==false&&<button type="button" className="btn btn--ghost" onClick={()=>new Notification('DMA Portal',{body:'Desktop alerts are enabled.',silent:true})}>Test desktop notification</button>}
    <label>Quiet from<input type="time" value={notifyPrefs.quietFrom} onChange={event=>setNotifyPrefs({...notifyPrefs,quietFrom:event.target.value})}/></label><label>Quiet to<input type="time" value={notifyPrefs.quietTo} onChange={event=>setNotifyPrefs({...notifyPrefs,quietTo:event.target.value})}/></label></div></details>
  </div>}
 </div>;
}

export function AlertEdgeFlash() {
  const { notifyPrefs, evaluated } = useAlertsStore();
  const { pendingEvents,apiRejectionPendingCount } = useMonitoringAlerts();
  const breachedCount = evaluated.filter((e) => e.alert.enabled && e.breached).length;
  const monitoringScreenFlash = (pendingEvents.length > 0||apiRejectionPendingCount>0) && notifyPrefs.edgeFlash;
  if (!(monitoringScreenFlash || (breachedCount > 0 && notifyPrefs.edgeFlash))) return null;
  const critical = apiRejectionPendingCount>0||pendingEvents.some((event) => event.severity === "critical");
  return <div className={`alert-edge-flash${critical ? " alert-edge-flash--critical" : ""}`} aria-hidden="true" />;
}
