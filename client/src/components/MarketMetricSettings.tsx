import {PortalSelect} from './PortalSelect';
import {useEffect,useState} from 'react';
import {refreshMinutes,type MarketRefresh} from '../lib/marketMetrics';
export function MarketMetricSettings({value,onSave,onEditPhases,canEditPhases,saving,error}:{value:MarketRefresh;onSave:(value:MarketRefresh)=>Promise<void>;onEditPhases:()=>void;canEditPhases:boolean;saving:boolean;error:string}) {
  const [draft,setDraft]=useState(value);
  useEffect(()=>setDraft(value),[value]);
  return <form className="market-settings-menu" onSubmit={e=>{e.preventDefault();void onSave(draft);}}><div><strong>Market settings</strong>{canEditPhases&&<button type="button" className="market-edit-link" onClick={onEditPhases}>Edit phases →</button>}</div>
    {(['latency','orders','amount'] as const).map(kind=><label key={kind}><span>{kind==='latency'?'Latency':kind==='orders'?'Orders':'Amount'} refresh</span><PortalSelect value={draft[kind]} disabled={saving} onChange={e=>setDraft({...draft,[kind]:Number(e.target.value)})}>{refreshMinutes.map(minutes=><option key={minutes} value={minutes}>{minutes} min</option>)}</PortalSelect></label>)}
    <small>Your refresh rates. Amount = today's executed DMA trades in USD.</small>
    {error&&<p role="alert">{error}</p>}<button className="btn btn--primary" disabled={saving}>{saving?'Saving…':'Save'}</button>
  </form>;
}
