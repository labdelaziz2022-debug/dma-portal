import {PortalSelect} from '../components/PortalSelect';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import { InboundRouterNav } from '../components/InboundRouterNav';
import { SearchField } from "../components/SearchField";
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { fetchRoutingReference, fetchRoutingSource, fetchRoutingRecords, saveRoutingRecord, routerFromHub, type RecordKind, type RuleRouter, type RoutingRecord, type RoutingRule, type BrokerSource } from '../api/screens/routingRules';
import { useAuth } from '../context/AuthContext';
import { OperationsHeader, OperationsFilters } from '../components/OperationsWorkspace';
import { ErrorBanner } from '../components/ErrorBanner';
import { DataTable, type ColumnDef } from '../components/DataTable';
import '../components/OperationsWorkspace.css';
import { routingInstructions } from '../lib/routingInstructions';

const targets = ['Brokerage', 'DMA', 'Care', 'SSNC Adaptor'];
const defaultMarkets = [1,3,4,14,6,7,10,11];
const label = (key: string) => ({ brokerCode:'Broker code', brokerId:'Broker ID', marketCode:'Market code', securityCode:'Security code', handleInstruction:'Handle instruction', targetSystemId:'Target system ID', accountCode:'Account code', marketIdentifierTypeId:'Market identifier type ID', securityIdentifierTypeId:'Security identifier type ID' }[key] ?? key);
export function RoutingRulesPage({kind}: {kind: RecordKind}) {
  const brokerDirectory=useBrokerIdentities();
  const {user} = useAuth();
  const cache = useQueryClient();
  const [showCreate,setShowCreate] = useState(false);
  const [marketSearch,setMarketSearch] = useState('');
  const [selected,setSelected] = useState<Set<string>>(new Set());
  const rowKey = (row:RoutingRecord) => JSON.stringify([router,kind,row]);
  const [router,setRouter] = useState<RuleRouter>('RorIn');
  const [code,setCode] = useState('');
  const [search,setSearch] = useState('');
  const [marketFilter,setMarketFilter] = useState('');
  const [instructionFilter,setInstructionFilter] = useState('');
  const [targetFilter,setTargetFilter] = useState('');
  const [broker,setBroker] = useState('');
  const [brokerSearch,setBrokerSearch] = useState('');
  const [target,setTarget] = useState(3);
  const [markets,setMarkets] = useState<number[]>(defaultMarkets);
  const [editing,setEditing] = useState<{before:RoutingRecord;after:RoutingRecord;router:RuleRouter}|null>(null);
  const [preview,setPreview] = useState<{rows:RoutingRule[];router:RuleRouter;brokerId:number;target:number;markets:number[];expectedSource:BrokerSource}|null>(null);
  const reference = useQuery({queryKey:['routing-configuration-reference'],queryFn:({signal})=>fetchRoutingReference(signal)});
  const source = useQuery({queryKey:['routing-source',broker],queryFn:({signal})=>fetchRoutingSource(broker,signal),enabled:!!broker});
  const records = useQuery({queryKey:['routing-records',kind,router,code],queryFn:({signal})=>fetchRoutingRecords(kind,router,code,signal)});
  const lookup = reference.data?.data[0];
  const details = source.data?.data[0];
  const candidate = details?.candidates.length===1 ? details.candidates[0] : undefined;
  const selectedRouter = candidate ? routerFromHub(candidate.hubId) : null;
  const canSave = !!lookup?.writesEnabled && user?.role==='admin';
  const [notice,setNotice] = useState('');
  const save = useMutation({mutationFn:()=>saveRoutingRecord(kind,editing!.router,editing!.before,editing!.after),onSuccess:async()=>{setEditing(null);setNotice('Record saved.');await cache.invalidateQueries({queryKey:['routing-records']});}});
  const create = useMutation({mutationFn:()=>apiRequest<{inserted:number}>('/api/screens/router/configuration/create',{method:'POST',body:{brokerId:preview!.brokerId,targetSystemId:preview!.target,marketIds:preview!.markets,expectedSource:preview!.expectedSource}}),onSuccess:async result=>{setNotice(`${result.inserted} routing records inserted. Existing exact matches were retained.`);setPreview(null);await cache.invalidateQueries({queryKey:['routing-records']});}});
  const remove = useMutation({mutationFn:(rules:RoutingRecord[])=>apiRequest<{deleted:number}>('/api/screens/router/configuration/rules',{method:'DELETE',body:{router,rules},reviewContext:{Effect:`Delete ${rules.length} selected routing rules. Broker registrations are retained.`}}),onSuccess:async result=>{setSelected(new Set());setNotice(`${result.deleted} routing rules deleted.`);await cache.invalidateQueries({queryKey:['routing-records']});}});
  const fields = kind==='rules' ? ['brokerCode','marketCode','securityCode','handleInstruction','targetSystemId','accountCode'] : ['brokerId','brokerCode','marketIdentifierTypeId','securityIdentifierTypeId'];
  const rows = (records.data?.data ?? []).filter(row=>(JSON.stringify(row).toLowerCase().includes(search.toLowerCase())||brokerDirectory.matches(row.brokerCode,search))&&(!marketFilter||('marketCode' in row&&row.marketCode===marketFilter))&&(!instructionFilter||('handleInstruction' in row&&String(row.handleInstruction)===instructionFilter))&&(!targetFilter||('targetSystemId' in row&&String(row.targetSystemId)===targetFilter)));
  const columns:ColumnDef<RoutingRecord>[] = fields.map(key=>({key,label:label(key),render:row=>String((row as unknown as Record<string,unknown>)[key] ?? '—'),sortAccessor:row=>(row as unknown as Record<string,string|number>)[key]}));
  columns.push({key:'edit',label:'Actions',render:row=><button className="btn btn--secondary" type="button" onClick={()=>{save.reset();setEditing({before:row,after:{...row},router});}}>Edit</button>});
  const errors = [reference.error,source.error,records.error,save.error,create.error,remove.error].filter(Boolean);
  function generate() {
    if (!details || !candidate || !selectedRouter) return;
    const codes=[...new Set(details.marketCodes.filter(m=>markets.includes(m.marketId)&&(!details.excludeSaudi||m.marketId!==14)).map(m=>m.marketCode))].sort();
    if(!codes.length){setNotice('No matching market codes. Change the selection.');return;}
    setPreview({router:selectedRouter,brokerId:Number(broker),target,markets:[...markets],expectedSource:details,rows:codes.flatMap(marketCode=>routingInstructions(target).map(handleInstruction=>({brokerCode:candidate.brokerCode,marketCode,securityCode:'-1',handleInstruction,targetSystemId:target,accountCode:'-1'})))});
  }
  return <div className="operations-workspace routing-workspace">
    <OperationsHeader title={kind==='rules'?'Routing Rules':'B2B Brokers'} lastUpdatedUtc={records.dataUpdatedAt?new Date(records.dataUpdatedAt).toISOString():null} isRefreshing={records.isFetching} onRefresh={()=>{void records.refetch();void reference.refetch();if(broker)void source.refetch();setPreview(null);}}/>
    <InboundRouterNav>{kind==='rules'&&<button className="btn btn--primary" onClick={()=>setShowCreate(value=>!value)}>{showCreate?'Close add rules':'+ Add routing rules'}</button>}</InboundRouterNav>
    {!lookup?.writesEnabled&&<p className="routing-notice">Database access is read-only. Preview and row editing are available; saving requires ROUTING_WRITES_ENABLED on the compatibility service and an approved SQL write identity.</p>}
    {notice&&<p role="status" className="routing-notice">{notice}</p>}
    {errors.map((error,i)=><ErrorBanner key={i} message={error instanceof Error?error.message:'Routing data could not be loaded.'}/>)}
    {kind==='rules'&&showCreate&&<section className="routing-create"><h2>Add routing rules</h2><p>Broker code, hub and both identifier types come from VW_BS_KSASpecialRouting. Markets come from DMA.Markets.</p><div className="ops-filter-panel">
      <label className="field"><span className="field__label">Find broker code or ID</span><input type="search" value={brokerSearch} onChange={e=>setBrokerSearch(e.target.value)}/></label>
      <label className="field"><span className="field__label">B2B broker · database</span><PortalSelect value={broker} onChange={e=>{setBroker(e.target.value);setPreview(null);}}><option value="">Choose a broker</option>{lookup?.brokers.filter(b=>`${b.code} ${b.id}`.toLowerCase().includes(brokerSearch.toLowerCase())||brokerDirectory.matches(b.code,brokerSearch)||String(b.id)===broker).map(b=><option key={b.id} value={b.id}>{brokerDirectory.label(b.code)} · {b.id}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">Target system</span><PortalSelect value={target} onChange={e=>{setTarget(Number(e.target.value));setPreview(null);}}>{targets.map((t,i)=><option key={t} value={i+1}>{i+1} · {t}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">Broker code / hub / router</span><input readOnly value={candidate?`${candidate.brokerCode} / ${candidate.hubId} / ${selectedRouter??'Unsupported'}`:'Select an unambiguous broker'}/></label>
      <label className="field"><span className="field__label">Market identifier type ID</span><input readOnly value={candidate?.marketIdentifierTypeId??''}/></label>
      <label className="field"><span className="field__label">Security identifier type ID</span><input readOnly value={candidate?.securityIdentifierTypeId??''}/></label>
    </div>{details&&details.candidates.length>1&&<ErrorBanner message="The source view has conflicting broker details. Resolve them before creating rules; no arbitrary TOP (1) is used."/>}
    <details className="routing-market-picker"><summary className="btn btn--secondary">Markets · {markets.length} selected ▾</summary><div className="routing-market-picker__panel"><label className="field"><span className="field__label">Search markets by name or ID</span><input type="search" value={marketSearch} onChange={e=>setMarketSearch(e.target.value)} placeholder="Find a market…"/></label><fieldset className="routing-markets"><legend>All database markets</legend>{lookup?.markets.filter(m=>`${m.name} ${m.id}`.toLowerCase().includes(marketSearch.toLowerCase())).map(m=><label key={m.id}><input type="checkbox" checked={markets.includes(Number(m.id))} disabled={details?.excludeSaudi&&Number(m.id)===14} onChange={e=>{setMarkets(current=>e.target.checked?[...current,Number(m.id)]:current.filter(id=>id!==Number(m.id)));setPreview(null);}}/>{m.name} · {m.id}{Number(m.id)===14&&details?.excludeSaudi?' · Excluded by source policy':''}</label>)}</fieldset>{lookup&&!lookup.markets.some(m=>`${m.name} ${m.id}`.toLowerCase().includes(marketSearch.toLowerCase()))&&<p>No matching markets.</p>}</div></details>
    <p>{target===2?'Instruction 1 only is generated for each distinct eligible market code (DMA).':'Instructions 2 and 3 are generated for each distinct eligible market code.'} Security and account codes are −1. {details?.excludeSaudi?'Saudi is excluded by the broker’s RoutingHub / CompanyCode policy.':''}</p>
    <button className="btn btn--primary" type="button" disabled={!candidate||!selectedRouter||!markets.length||source.isFetching} onClick={generate}>Preview proposed rules</button>
    {preview&&<section className="routing-preview"><h3>{preview.router} · {preview.rows.length} proposed rules + broker registration</h3><DataTable columns={columns.filter(c=>c.key!=='edit')} rows={preview.rows} getRowId={row=>`${row.marketCode}:${row.handleInstruction}`}/><p>On save, current source values are rechecked. Exact existing rules are skipped; conflicting broker registration blocks the transaction.</p><button className="btn btn--primary" disabled={!canSave||create.isPending||source.isFetching} onClick={()=>create.mutate()}>{create.isPending?'Saving…':'Save proposed rules to database'}</button></section>}
    </section>}
    <OperationsFilters label="Record filters" count={rows.length} onReset={()=>{setCode('');setSearch('');setMarketFilter('');setInstructionFilter('');setTargetFilter('');}} active={[code&&`Broker: ${code}`,search&&`Search: ${search}`,marketFilter&&`Market: ${marketFilter}`,instructionFilter&&`Instruction: ${instructionFilter}`,targetFilter&&`Target: ${targetFilter}`].filter(Boolean)}><div className="ops-filter-panel">
      <label className="field"><span className="field__label">Router</span><PortalSelect value={router} onChange={e=>setRouter(e.target.value as RuleRouter)}>{['RorIn','BlpIn','FdsIn'].map(r=><option key={r}>{r}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">B2B broker code · database</span><PortalSelect value={code} onChange={e=>setCode(e.target.value)}><option value="">All brokers</option>{lookup?.brokers.map(b=><option key={b.id} value={b.code}>{brokerDirectory.label(b.code)} · {b.id}</option>)}</PortalSelect></label>
      <label className="field"><span className="field__label">Search loaded records</span><SearchField label="Search loaded records" value={search} onChange={setSearch} placeholder="Market, code, instruction or ID" hint="Filters every loaded record; use Broker to narrow capped database results."/></label>
      {kind==='rules'&&<><label className="field"><span className="field__label">Market code</span><PortalSelect value={marketFilter} onChange={e=>setMarketFilter(e.target.value)}><option value="">All market codes</option>{[...new Set((records.data?.data??[]).flatMap(row=>'marketCode' in row?[row.marketCode]:[])),...(marketFilter?[marketFilter]:[])].filter((v,i,a)=>a.indexOf(v)===i).sort().map(m=><option key={m}>{m}</option>)}</PortalSelect></label><label className="field"><span className="field__label">Handle instruction</span><PortalSelect value={instructionFilter} onChange={e=>setInstructionFilter(e.target.value)}><option value="">All instructions</option>{[1,2,3].map(i=><option key={i}>{i}</option>)}</PortalSelect></label><label className="field"><span className="field__label">Target system</span><PortalSelect value={targetFilter} onChange={e=>setTargetFilter(e.target.value)}><option value="">All targets</option>{targets.map((t,i)=><option key={t} value={i+1}>{i+1} · {t}</option>)}</PortalSelect></label></>}
    </div></OperationsFilters>
    {kind==='rules'&&<div className="routing-bulk-toolbar"><span>{rows.filter(row=>selected.has(rowKey(row))).length} selected</span><button className="btn btn--secondary" disabled={remove.isPending} onClick={()=>setSelected(new Set(rows.map(rowKey)))}>Select filtered rules</button><button className="btn btn--ghost" disabled={remove.isPending} onClick={()=>setSelected(new Set())}>Clear selection</button><button className="btn btn--primary" disabled={!canSave||remove.isPending||!rows.some(row=>selected.has(rowKey(row)))||rows.filter(row=>selected.has(rowKey(row))).length>200} onClick={()=>remove.mutate(rows.filter(row=>selected.has(rowKey(row))))}>{remove.isPending?'Deleting…':'Delete selected'}</button><small>Up to 200 rules per transaction</small></div>}
    {records.isPending?<p role="status">Loading database records…</p>:<DataTable columns={columns} rows={rows} getRowId={rowKey} selectable={kind==='rules'&&!remove.isPending} selectedIds={selected} onToggleSelect={id=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})}/>}
    {records.data?.hasMore&&<p className="routing-notice">First 1,000 records shown. Select a broker to narrow the database query.</p>}
    {editing&&<dialog ref={node=>{if(node&&!node.open)node.showModal();}} className="routing-editor" aria-label="Edit routing record" onCancel={event=>{event.preventDefault();if(!save.isPending)setEditing(null);}}><h2>Edit {kind==='rules'?'routing rule':'B2B broker'} · {editing.router}</h2><p>The original record must still match exactly when saving.</p><div className="routing-editor-fields">{fields.map(key=><label className="field" key={key}><span className="field__label">{label(key)}</span><input value={String((editing.after as unknown as Record<string,unknown>)[key])} type={typeof(editing.after as unknown as Record<string,unknown>)[key]==='number'?'number':'text'} onChange={e=>setEditing(current=>current?{...current,after:{...current.after,[key]:typeof(current.after as unknown as Record<string,unknown>)[key]==='number'?Number(e.target.value):e.target.value} as RoutingRecord}:null)}/></label>)}</div>{!canSave&&<p className="routing-notice">Draft only: administrator permissions and enabled database writes are required to save.</p>}{save.error&&<ErrorBanner message={save.error.message}/>}<div className="routing-page-links"><button className="btn btn--secondary" disabled={save.isPending} onClick={()=>setEditing(null)}>Cancel</button><button className="btn btn--primary" disabled={!canSave||save.isPending} onClick={()=>save.mutate()}>{save.isPending?'Saving…':'Save to database'}</button></div></dialog>}
  </div>;
}
