import {PortalSelect} from './PortalSelect';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { changeLocalBroker, type LocalBrokerReference, type LocalBrokerAction } from '../api/screens/localBrokers';
import type { LocalBrokerMarketRow } from '../api/types';
import { ErrorBanner } from './ErrorBanner';

export function LocalBrokerEditor({action,row,reference,assignments,onClose,onSaved}:{action:LocalBrokerAction;row?:LocalBrokerMarketRow;reference:LocalBrokerReference;assignments:LocalBrokerMarketRow[];onClose:()=>void;onSaved:()=>void}) {
  const [replacementId,setReplacementId] = useState('');
  const [marketId,setMarketId] = useState(row?String(row.marketId):'');
  const [localBrokerId,setLocalBrokerId] = useState(row?.localBrokerId??'');
  const [b2bBrokerId,setB2bBrokerId] = useState(action==='create'?'':row?.b2bBrokerId??'');
  const [search,setSearch] = useState('');
  const [isDefault,setIsDefault] = useState(action==='default'?!row?.isDefault:action==='create'?false:row?.isDefault??false);
  const needsReplacement = action!=='create' && !!row?.isDefault && (action==='delete'||!isDefault);
  const assignment = action==='create'||action==='update';
  const save = useMutation({mutationFn:()=>changeLocalBroker(action,{before:row,marketId,localBrokerId,b2bBrokerId,isDefault,replacementId}),onSuccess:onSaved});
  const title = action==='create'?'Add B2B assignment':action==='update'?'Edit B2B assignment':action==='delete'?'Delete B2B assignment':row?.isDefault?'Replace DMA default':'Set DMA default';
  return <dialog className="routing-editor local-broker-editor" aria-label={title} ref={node=>{if(node&&!node.open)node.showModal();}} onCancel={event=>{event.preventDefault();if(!save.isPending)onClose();}}>
    <form onSubmit={event=>{event.preventDefault();save.mutate();}}><h2>{title}</h2>
    {assignment?<div className="routing-editor-fields">
      <label className="field"><span className="field__label">Market</span><PortalSelect aria-label="Assignment market" required disabled={action==='update'||save.isPending} value={marketId} onChange={e=>{setMarketId(e.target.value);setIsDefault(!assignments.some(item=>String(item.marketId)===e.target.value&&item.isDefault));}}><option value="">Select market</option>{reference.markets.map(m=><option key={m.id} value={m.id}>{m.name} · {m.id}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">Local broker</span><PortalSelect aria-label="Assignment local broker" required disabled={save.isPending} value={localBrokerId} onChange={e=>setLocalBrokerId(e.target.value)}><option value="">Select local broker</option>{reference.localBrokers.map(b=><option key={b.id} value={b.id}>{b.code} · {b.id}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">Find B2B broker</span><input disabled={save.isPending} type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Broker code or ID"/></label>
      <label className="field"><span className="field__label">B2B broker</span><PortalSelect aria-label="Assignment B2B broker" required disabled={save.isPending} value={b2bBrokerId} onChange={e=>setB2bBrokerId(e.target.value)}><option value="">Select B2B broker</option>{reference.b2bBrokers.filter(b=>`${b.code} ${b.id}`.toLowerCase().includes(search.toLowerCase())||String(b.id)===b2bBrokerId).map(b=><option key={b.id} value={b.id}>{b.code} · {b.id}</option>)}</PortalSelect></label>
      <label className="local-broker-default-toggle"><input type="checkbox" checked={isDefault} disabled={save.isPending} onChange={e=>setIsDefault(e.target.checked)}/>Set as DMA default for this market</label>
    </div>:<p><strong>{row?.market} · {row?.localBrokerCode}</strong><br/>{row?.b2bBroker??'Market-wide rule (no B2B broker)'}</p>}
    {isDefault&&action!=='delete'&&<p className="routing-notice">Saving first clears all other DMA defaults in this market, then sets this assignment as default in one transaction. Other markets stay unchanged.</p>}
    {needsReplacement&&<label className="field"><span className="field__label">Replacement default · same market</span><PortalSelect required value={replacementId} onChange={event=>setReplacementId(event.target.value)}><option value="">Choose the new default</option>{assignments.filter(item=>String(item.marketId)===String(row?.marketId)&&item.localBrokerMarketId!==row?.localBrokerMarketId).map(item=><option key={item.localBrokerMarketId} value={item.localBrokerMarketId}>{item.localBrokerCode} · {item.b2bBroker||'Market-wide'} · #{item.localBrokerMarketId}</option>)}</PortalSelect><small>The market always keeps exactly one default.</small></label>}
    {action==='delete'&&<p className="routing-notice">This removes only the selected B2B-specific assignment.{row?.isDefault?' Choose its replacement default before deleting.':''}</p>}
    {save.error&&<ErrorBanner message={save.error.message}/>}
    <div className="routing-page-links"><button className="btn btn--secondary" type="button" disabled={save.isPending} onClick={onClose}>Cancel</button><button className={`btn ${action==='delete'?'btn--danger':'btn--primary'}`} disabled={save.isPending||!reference.writesEnabled||(needsReplacement&&!replacementId)} type="submit">{save.isPending?'Saving…':action==='delete'?'Delete assignment':'Save changes'}</button></div>
    </form>
  </dialog>;
}
