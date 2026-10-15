export interface PhaseSlot { phase: string; start: string; end: string; note: string; uncertain: boolean }
export interface ScheduleException { fromDate: string; toDate: string; closed: boolean; reason: string; phases: PhaseSlot[] }
export interface MarketSchedule { marketId: number; name: string; timeZone: string; tradingDays: number[]; phases: PhaseSlot[]; exceptions: ScheduleException[]; calendarReviewedThrough: string; sourceUrl: string; sourceCheckedOn: string; notes: string; revision: string; updatedBy: string | null; updatedAtUtc: string | null }
export const phaseNames = ['pre-open','opening-auction','open','pre-close','closing-auction','tal','closing','closed','halted'];
export function localClock(time: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(time);
  const get = (key: string) => parts.find(p=>p.type===key)!.value;
  return { date:`${get('year')}-${get('month')}-${get('day')}`, time:`${get('hour')}:${get('minute')}:${get('second')}` };
}
function intervals(s: MarketSchedule, date: string) {
  const exception=s.exceptions.find(e=>e.fromDate<=date && date<=e.toDate);
  return exception ? (exception.closed ? [] : exception.phases) : s.tradingDays.includes(new Date(date+'T12:00:00Z').getUTCDay()) ? s.phases : [];
}
// Convert a local exchange timestamp to UTC, recomputing the zone offset across DST changes.
function toUtc(date: string, time: string, zone: string) {
  const target=Date.parse(`${date}T${time}Z`); let guess=target;
  for(let i=0;i<4;i++) { const local=localClock(guess,zone); const delta=target-Date.parse(`${local.date}T${local.time}Z`); guess+=delta; if(!delta) break; }
  return guess;
}
export function marketPhase(s: MarketSchedule, now: number) {
  const local=localClock(now,s.timeZone), slots=intervals(s,local.date);
  const active=slots.find(p=>p.start<=local.time && local.time<p.end);
  let nextAt: number | null=null;
  // Include starts and ends: gaps between intervals are closed, including special-day gaps.
  for(let offset=0;offset<370 && nextAt===null;offset++) {
    const date=new Date(Date.parse(local.date+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);
    for(const p of intervals(s,date)) for(const time of [p.start,p.end]) {
      const candidate=toUtc(date,time,s.timeZone);
      if(candidate>now && (nextAt===null || candidate<nextAt)) nextAt=candidate;
    }
  }
  const nextLocal=nextAt===null?null:localClock(nextAt,s.timeZone);
  const nextPhase=nextLocal===null?null:intervals(s,nextLocal.date).find(p=>p.start<=nextLocal.time && nextLocal.time<p.end)?.phase ?? 'closed';
  const exception=s.exceptions.find(e=>e.fromDate<=local.date && local.date<=e.toDate);
  return { phase:active?.phase ?? 'closed', uncertain:active?.uncertain ?? false, note:active?.note ?? exception?.reason ?? '', local,
    nextAt, nextPhase, seconds:nextAt===null?null:Math.ceil((nextAt-now)/1000), calendarVerified:s.calendarReviewedThrough>=local.date };
}
export function countdown(seconds: number | null) { if(seconds===null) return 'No next session configured'; const days=Math.floor(seconds/86400); return `${days?days+'d ':''}${String(Math.floor(seconds/3600)%24).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`; }

export function phaseLabel(phase: string) {
  const labels: Record<string,string> = {'pre-open':'Pre-open','opening-auction':'Opening auction','open':'Open','pre-close':'Pre-close','closing-auction':'Closing auction','tal':'TAL','closing':'Closing','closed':'Closed','halted':'Halted','unknown':'Unavailable'};
  return labels[phase] ?? phase;
}
export function smallCountdown(seconds: number | null) {
  if(seconds===null)return 'No next phase set';
  const total=Math.max(0,Math.ceil(seconds)),days=Math.floor(total/86400),hours=Math.floor(total/3600)%24,minutes=Math.floor(total/60)%60;
  if(days)return `in ${days}d ${hours}h ${minutes}m`;
  if(hours)return `in ${hours}h ${minutes}m`;
  return `in ${minutes}m ${String(total%60).padStart(2,'0')}s`;
}

/** Exchange-local business day converted to UTC; preserves 23/25-hour DST days. */
export function marketBusinessDay(now:number,zone:string) {
  const date=localClock(now,zone).date;
  const next=new Date(Date.parse(date+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  return {fromUtc:new Date(toUtc(date,'00:00:00',zone)).toISOString(),toUtc:new Date(toUtc(next,'00:00:00',zone)).toISOString()};
}
