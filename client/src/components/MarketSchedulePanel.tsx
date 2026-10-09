import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { countdown, marketPhase, phaseNames, type MarketSchedule, type PhaseSlot } from '../lib/marketSchedules';
const blankPhase = (): PhaseSlot => ({phase:'pre-open',start:'09:00:00',end:'09:30:00',note:'',uncertain:false});
function PhaseEditor({value,onChange}:{value:PhaseSlot[];onChange:(value:PhaseSlot[])=>void}) {
  function change(index:number,patch:Partial<PhaseSlot>) { onChange(value.map((p,i)=>i===index?{...p,...patch}:p)); }
  return <div>{value.map((p,i)=><fieldset className="schedule-slot" key={i}><legend>Interval {i+1}</legend>
    <label>Phase<select value={p.phase} onChange={e=>change(i,{phase:e.target.value})}>{phaseNames.map(n=><option key={n}>{n}</option>)}</select></label>
    <label>Start<input type="time" step="1" required value={p.start} onChange={e=>change(i,{start:e.target.value.length===5?e.target.value+':00':e.target.value})}/></label>
    <label>End<input type="time" step="1" required value={p.end} onChange={e=>change(i,{end:e.target.value.length===5?e.target.value+':00':e.target.value})}/></label>
    <label>Note<input maxLength={500} value={p.note} onChange={e=>change(i,{note:e.target.value})}/></label>
    <label><input type="checkbox" checked={p.uncertain} onChange={e=>change(i,{uncertain:e.target.checked})}/>Random / uncertain transition</label>
    <button type="button" className="btn btn--ghost" onClick={()=>onChange(value.filter((_,j)=>j!==i))}>Remove interval {i+1}</button>
  </fieldset>)}<button type="button" className="btn btn--secondary" onClick={()=>onChange([...value,blankPhase()])}>Add interval</button></div>;
}
export function MarketSchedulePanel() {
  const machineZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const machineTime=(time:number)=>new Date(time).toLocaleString(undefined,{timeZone:machineZone,hour12:false});
  const {user}=useAuth(), cache=useQueryClient(), key=['market-schedules',user?.id];
  const query=useQuery({queryKey:key,queryFn:({signal})=>apiRequest<{data:MarketSchedule[];lastUpdatedUtc:string;canEdit:boolean}>('/api/screens/market-schedules',{signal}),refetchInterval:60000});
  const [anchor,setAnchor]=useState<{server:number;received:number}|null>(null);
  const [now,setNow]=useState(Date.now()), [edit,setEdit]=useState<MarketSchedule|null>(null),[saving,setSaving]=useState(false),[error,setError]=useState('');
  useEffect(()=>{ if(query.data) setAnchor({server:Date.parse(query.data.lastUpdatedUtc),received:performance.now()}); },[query.data]);
  useEffect(()=>{ if(!anchor)return; const tick=()=>setNow(anchor.server+performance.now()-anchor.received); tick(); const id=window.setInterval(tick,1000);return()=>window.clearInterval(id); },[anchor]);
  useEffect(()=>{setEdit(null);setError('');},[user?.id]);
  async function save() { if(!edit)return;setSaving(true);setError('');try { await apiRequest(`/api/screens/market-schedules/${edit.marketId}`,{method:'PUT',body:edit});setEdit(null);await cache.invalidateQueries({queryKey:key}); }catch(e){setError(e instanceof Error?e.message:'Save failed');}finally{setSaving(false);} }
  return <section className="ops-panel market-schedules"><header><div><span>Exchange schedules · automatic clock</span><h2>Market phases</h2></div><button className="btn btn--ghost" onClick={()=>void query.refetch()}>Refresh schedules</button></header>
    <p className="ops-muted">Your local time: <strong>{machineTime(now)}</strong> · {machineZone} (machine setting).</p>
    <p className="ops-muted">Schedule estimates, not a live exchange status feed. TAL = trade at last / closing price. Holidays require calendar exceptions; unexpected halts must be confirmed from operations.</p>
    {query.isPending&&<p>Loading exchange schedules…</p>}{query.isError&&<p role="alert">Schedules unavailable or cached: {query.error.message}</p>}
    <div className="market-phase-grid">{query.data?.data.map(s=>{const current=marketPhase(s,now);return <article key={s.marketId}>
      <div><strong>{s.name}</strong><small>Market ID {s.marketId} · {s.timeZone}</small></div>
      <b className={`market-phase phase-${query.isError?'unknown':current.phase}`}>{current.phase.toUpperCase()}{current.uncertain?' · random window':''} · estimated</b>
      <small>{current.local.date} {current.local.time} exchange time</small>{current.nextAt!==null&&<small>Next boundary: {machineTime(current.nextAt)} your time · {machineZone}</small>}<p>Next boundary in <strong>{countdown(current.seconds)}</strong></p>
      {current.note&&<p>{current.note}</p>}{!current.calendarVerified&&<p className="schedule-warning">Regular timetable only — holiday calendar not verified for today.</p>}
      <details><summary>Schedule notes</summary><p>{s.notes}</p></details><a href={s.sourceUrl} target="_blank" rel="noreferrer">Published schedule</a><small>Source checked {s.sourceCheckedOn}{s.updatedBy?` · edited by ${s.updatedBy}`:''}</small>
      {query.data.canEdit&&<button className="btn btn--secondary" disabled={query.isError} onClick={()=>{setEdit(structuredClone(s));setError('');}}>Edit schedule</button>}
    </article>;})}</div>
    {edit&&<form className="market-readiness-editor schedule-editor" onSubmit={e=>{e.preventDefault();void save();}}><h3>Edit {edit.name} schedule</h3><p>Edit times in the exchange time zone shown below; dashboard transition times use your machine’s time zone. Save applies to every portal user. Enter intervals in chronological order.</p>
      <label>Time zone<select value={edit.timeZone} onChange={e=>setEdit({...edit,timeZone:e.target.value})}>{['Africa/Cairo','Asia/Dubai','Asia/Riyadh','Asia/Kuwait','Asia/Qatar','Asia/Muscat'].map(z=><option key={z}>{z}</option>)}</select></label>
      <fieldset><legend>Trading days</legend>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=><label className="schedule-day" key={d}><input type="checkbox" checked={edit.tradingDays.includes(i)} onChange={e=>setEdit({...edit,tradingDays:e.target.checked?[...edit.tradingDays,i].sort():edit.tradingDays.filter(n=>n!==i)})}/>{d}</label>)}</fieldset>
      <PhaseEditor value={edit.phases} onChange={phases=>setEdit({...edit,phases})}/>
      <h4>Holidays and special sessions</h4>{edit.exceptions.map((ex,i)=>{const change=(patch:Partial<typeof ex>)=>setEdit({...edit,exceptions:edit.exceptions.map((e,j)=>j===i?{...e,...patch}:e)});return <fieldset key={i}><legend>Exception {i+1}</legend>
        <label>From<input type="date" required value={ex.fromDate} onChange={e=>change({fromDate:e.target.value})}/></label><label>Through<input type="date" required value={ex.toDate} onChange={e=>change({toDate:e.target.value})}/></label>
        <label>Reason<input required maxLength={500} value={ex.reason} onChange={e=>change({reason:e.target.value})}/></label><label><input type="checkbox" checked={ex.closed} onChange={e=>change({closed:e.target.checked,phases:e.target.checked?[]:structuredClone(edit.phases)})}/>Closed all day</label>
        {!ex.closed&&<PhaseEditor value={ex.phases} onChange={phases=>change({phases})}/>}
        <button type="button" className="btn btn--ghost" onClick={()=>setEdit({...edit,exceptions:edit.exceptions.filter((_,j)=>j!==i)})}>Remove exception {i+1}</button></fieldset>;})}
      <button type="button" className="btn btn--secondary" onClick={()=>setEdit({...edit,exceptions:[...edit.exceptions,{fromDate:'',toDate:'',reason:'',closed:true,phases:[]}]})}>Add holiday / special session</button>
      <label>Holiday calendar reviewed through<input type="date" value={edit.calendarReviewedThrough} onChange={e=>setEdit({...edit,calendarReviewedThrough:e.target.value})}/></label>
      <label>Source URL<input type="url" required value={edit.sourceUrl} onChange={e=>setEdit({...edit,sourceUrl:e.target.value})}/></label><label>Source checked on<input type="date" required value={edit.sourceCheckedOn} onChange={e=>setEdit({...edit,sourceCheckedOn:e.target.value})}/></label>
      <label>Notes<textarea maxLength={2000} value={edit.notes} onChange={e=>setEdit({...edit,notes:e.target.value})}/></label>
      {error&&<p role="alert">{error} Your draft is retained. Cancel and reopen after refreshing if another editor changed this schedule.</p>}
      <button className="btn btn--primary" disabled={saving}>{saving?'Saving…':'Save schedule'}</button><button type="button" className="btn btn--ghost" disabled={saving} onClick={()=>setEdit(null)}>Cancel</button>
    </form>}
  </section>;
}
