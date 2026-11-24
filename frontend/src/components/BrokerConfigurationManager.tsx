import {PortalSelect} from './PortalSelect';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { canAccessScreen } from '../lib/permissions';
import { DataTable, type ColumnDef } from './DataTable';
import './BrokerConfigurationManager.css';
import {sqlUpdateControlsVisible} from '../lib/sqlUpdates';

interface Field {name:string;label:string;kind:'id'|'text'|'decimal'|'boolean';lookup?:string}
interface Row {values:Record<string,string>;revision:string}
interface View {label:string;fields:Field[];singleton:boolean;writesEnabled:boolean;options:Record<string,{id:number|string;label:string}[]>;rows:Row[]}
export function BrokerConfigurationManager({brokerId,brokerCode,section,label}:{brokerId:string;brokerCode:string;section:string;label:string}){
  const {user}=useAuth();
  const [open,setOpen]=useState(false);
  const allowed=sqlUpdateControlsVisible&&!!user&&(user.role==='admin'||user.isSuperAdmin)&&canAccessScreen(user.role,'access-control');
  if(!allowed)return null;
  return <><button type="button" className="btn btn--secondary" onClick={()=>setOpen(true)}>{label}</button>{open&&<Editor key={`${brokerId}:${section}`} brokerId={brokerId} brokerCode={brokerCode} section={section} close={()=>setOpen(false)}/>}</>;
}
function Editor({brokerId,brokerCode,section,close}:{brokerId:string;brokerCode:string;section:string;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null),client=useQueryClient();
  const [editing,setEditing]=useState<{row:Row|null;values:Record<string,string>}|null>(null);
  const [search,setSearch]=useState(''),[notice,setNotice]=useState('');
  const path=`/api/screens/b2broker/${encodeURIComponent(brokerId)}/manage/${encodeURIComponent(section)}`;
  const key=['broker-maintenance',brokerId,section];
  const query=useQuery({queryKey:key,queryFn:({signal})=>apiRequest<{data:View[]}>(path,{signal})});
  const view=query.data?.data[0];
  useEffect(()=>{const node=dialog.current;node?.showModal();return()=>node?.close();},[]);
  const mutation=useMutation({mutationFn:({operation,row,values}:{operation:string;row:Row|null;values?:Record<string,string>})=>apiRequest<void>(`${path}/${operation}`,{method:'POST',body:{revision:row?.revision,before:row?{...row.values,b2bBrokerId:brokerId}:undefined,after:values,b2bBrokerId:brokerId,brokerCode}}),onSuccess:async()=>{
    setEditing(null);setNotice('Database change saved.');
    await Promise.all([client.invalidateQueries({queryKey:key}),client.invalidateQueries({queryKey:['screen','b2broker']})]);
  }});
  function edit(row:Row|null){mutation.reset();setNotice('');setEditing({row,values:row?Object.fromEntries(Object.entries(row.values).map(([key,value])=>[key,value??''])):Object.fromEntries((view?.fields??[]).map(f=>[f.name,f.kind==='boolean'?'0':'']))});}
  function display(row:Row,field:Field){const value=row.values[field.name];if(field.kind==='boolean')return value==='1'?'Yes':'No';return field.lookup?(view?.options[field.lookup]?.find(option=>String(option.id)===String(value))?.label??`ID ${value}`):value;}
  const columns:ColumnDef<Row>[]=(view?.fields??[]).map(field=>({key:field.name,label:field.label,render:row=>display(row,field),sortAccessor:row=>display(row,field)}));
  columns.push({key:'actions',label:'Actions',render:row=><div className="broker-maintenance-actions"><button type="button" className="btn btn--secondary" disabled={!view?.writesEnabled||mutation.isPending} onClick={()=>edit(row)}>Edit</button>{!view?.singleton&&<button type="button" className="btn btn--ghost" disabled={!view?.writesEnabled||mutation.isPending} onClick={()=>{setNotice('');mutation.mutate({operation:'delete',row});}}>Delete</button>}</div>});
  const rows=view?.rows.filter(row=>view.fields.some(field=>`${display(row,field)} ${row.values[field.name]}`.toLowerCase().includes(search.trim().toLowerCase())))??[];
  return <dialog ref={dialog} className="broker-maintenance" aria-label={`${view?.label??'Broker configuration'} · ${brokerCode}`} onCancel={event=>{if(mutation.isPending)event.preventDefault();else close();}}>
    <header><div><small>B2B BROKER WORKSPACE · {brokerId}</small><h2>{view?.label??'Broker configuration'}</h2><p>Selected connection: <strong>{brokerCode}</strong></p></div><button type="button" className="btn btn--ghost" disabled={mutation.isPending} onClick={close} aria-label="Close broker configuration">Close</button></header>
    {query.isPending&&<p role="status">Loading database configuration…</p>}
    {query.isError&&<p role="alert">Could not load maintenance data. <button type="button" onClick={()=>void query.refetch()}>Retry</button></p>}
    {view&&<><p className="broker-maintenance-note">{section==='fix-templates'?'Assign existing FIX templates to this broker. Shared template definitions and tag rules stay unchanged.':section==='configuration'?'Only explicit broker overrides appear here. Deleting an override restores the system default shown in the workspace.':section==='market-code-type'?'Updates the selected broker’s market identifier code type. This does not change its hub or the shared market-code catalogue.':'Changes apply to the selected broker connection. Deleting a record removes that assignment; it does not create a replacement.'}</p>
      {!view.writesEnabled&&<p role="status">Database maintenance is disabled by server configuration.</p>}
      <div className="broker-maintenance-toolbar"><label>Search assignments<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search names, identifiers or values"/></label>{!view.singleton&&<button type="button" className="btn btn--primary" disabled={!view.writesEnabled||mutation.isPending} onClick={()=>edit(null)}>Add {view.label.toLowerCase()}</button>}<button type="button" className="btn btn--secondary" disabled={mutation.isPending} onClick={()=>void query.refetch()}>Refresh</button></div>
      {notice&&<p role="status">{notice}</p>}{mutation.isError&&<p role="alert">{mutation.error.message}</p>}
      {editing&&<form className="broker-maintenance-form" onSubmit={e=>{e.preventDefault();mutation.mutate({operation:editing.row?'update':'create',row:editing.row,values:editing.values});}}><h3>{editing.row?'Edit assignment':'New assignment'}</h3><div>{view.fields.map(field=><label key={field.name}>{field.label}{field.lookup?<PortalSelect aria-label={field.label} required disabled={mutation.isPending} value={editing.values[field.name]} onChange={e=>setEditing({...editing,values:{...editing.values,[field.name]:e.target.value}})}><option value="">Choose…</option>{view.options[field.lookup]?.map(option=><option key={option.id} value={String(option.id)}>{option.label} · #{option.id}</option>)}</PortalSelect>:field.kind==='boolean'?<PortalSelect aria-label={field.label} disabled={mutation.isPending} value={editing.values[field.name]} onChange={e=>setEditing({...editing,values:{...editing.values,[field.name]:e.target.value}})}><option value="0">No</option><option value="1">Yes</option></PortalSelect>:<input aria-label={field.label} disabled={mutation.isPending} required={field.kind!=='text'} type="text" inputMode={field.kind==='decimal'?'decimal':undefined} maxLength={field.kind==='text'?4000:78} value={editing.values[field.name]} onChange={e=>setEditing({...editing,values:{...editing.values,[field.name]:e.target.value}})}/>}</label>)}</div><footer><button type="button" className="btn btn--secondary" disabled={mutation.isPending} onClick={()=>setEditing(null)}>Cancel edit</button><button type="submit" className="btn btn--primary" disabled={mutation.isPending||!view.writesEnabled}>{mutation.isPending?'Reviewing / saving…':'Review and save'}</button></footer></form>}
      {rows.length?<DataTable columns={columns} rows={rows} getRowId={row=>row.revision} caption={view.label}/>:<p>{view.rows.length?'No assignments match. Clear or adjust your search.':'No explicit assignments yet.'}</p>}
    </>}
  </dialog>;
}
