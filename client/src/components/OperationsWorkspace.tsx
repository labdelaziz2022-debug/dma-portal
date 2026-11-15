import {ActionIcon} from './ActionIcon';
import { DataFreshness } from "./DataFreshness";
import { useId, useState, type ReactNode } from 'react';
import { exportWorkspaceRows } from '../lib/workspaceExport';
import './OperationsWorkspace.css';

const descriptions:Record<string,string>={
 'Inbound Router':'Inspect inbound routes, validate mappings, and manage broker configurations.',
 'Routing Rules':'Review market routing, target systems, and broker-specific instructions.',
 'B2B Brokers':'Maintain router registrations and inspect market and security identifier types.',
 'Local Brokers':'Manage market defaults and B2B assignments with a clear view of every change.',
 'DMA Securities':'Find securities, inspect their identifiers, and trace associated activity.',
 'B2Broker Workspace':'Explore broker profiles, matching criteria, routing, and operational limits.',
 'Team Tasks':'Keep ownership, priorities, and follow-ups visible across the team.',
 'Investigation':'Bring related records together and keep your working notes in one place.',
 'FIX Parser':'Inspect FIX messages and follow an order through its full journey.',
 'Access Control':'Manage access, monitoring policies, and workspace preferences.',
};

export function OperationsHeader({title,lastUpdatedUtc,isRefreshing,onRefresh,children,error}:{title:string;lastUpdatedUtc:string|null|undefined;isRefreshing:boolean;onRefresh:()=>void;children?:ReactNode;error?:boolean}) {
 return <header className="operations-header"><div className="operations-header__main"><div className="operations-header__identity"><span className="workspace-eyebrow">Operations workspace</span><h1>{title}</h1>{descriptions[title]&&<details className="portal-page-help"><summary aria-label={`About ${title}`}>About this screen</summary><p>{descriptions[title]}</p></details>}</div><div className="operations-header__refresh"><DataFreshness screenTitle={title} updatedAtUtc={lastUpdatedUtc} fetching={isRefreshing} error={error}/><button type="button" className="btn btn--secondary" onClick={onRefresh} disabled={isRefreshing} aria-busy={isRefreshing}><ActionIcon name="refresh"/>{isRefreshing?'Refreshing…':'Refresh'}</button></div></div>{children}</header>;
}
/** Collapsing preserves mounted controls, draft values and active filters. */
export function ActiveFilterSummary({filters,onReset,onRemove}:{filters:readonly string[];onReset?:()=>void;onRemove?:(index:number)=>void}) {
 if(!filters.length)return null;
 return <div className="portal-active-filters" aria-label="Applied filters"><span>Applied</span>{filters.map((value,index)=><span className="portal-filter-value" key={`${value}:${index}`} title={value}>{value}{onRemove&&<button type="button" className="portal-filter-remove" aria-label={`Remove ${value}`} onClick={()=>onRemove(index)}>×</button>}</span>)}{onReset&&<button type="button" className="btn btn--ghost" onClick={onReset}><ActionIcon name="clear"/>Clear filters</button>}</div>;
}
export function OperationsFilters({children,label='Filters',count,active=[],onReset,defaultOpen=false}:{children:ReactNode;label?:string;count?:number;active?:readonly string[];onReset?:()=>void;defaultOpen?:boolean}){
 const id=useId();const [open,setOpen]=useState(defaultOpen);
 return <section className="portal-filter-group"><details className="operations-filters" open={open} onToggle={event=>setOpen(event.currentTarget.open)}><summary aria-controls={id} aria-expanded={open}><svg className="workspace-filter-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg><strong>{label}</strong>{active.length>0&&<span className="portal-filter-count">{active.length} active</span>}{count!==undefined&&<span className="workspace-filter-results">{count.toLocaleString()} shown</span>}<small>{open?'Hide filters':'Show filters'} <span aria-hidden="true">{open?'−':'+'}</span></small></summary><div id={id} className="workspace-filter-body">{children}</div></details><ActiveFilterSummary filters={active} onReset={onReset}/></section>;
}
export function OperationsRecord({row,title='Selected details'}:{row:object;title?:string}){
 return <section className="operations-record" aria-label={title}><h3>{title}</h3><dl>{Object.entries(row).map(([key,value])=><div key={key}><dt>{key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')}</dt><dd>{value===null||value===undefined||value===''?'Not supplied':typeof value==='boolean'?value?'Yes':'No':typeof value==='object'?JSON.stringify(value):String(value)}</dd></div>)}</dl></section>;
}
export function OperationsExport({rows,filename,label='Export loaded results'}:{rows:readonly object[];filename:string;label?:string}){
 const [excluded,setExcluded]=useState<string[]>([]);
 const columns=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 const selected=columns.filter(key=>!excluded.includes(key));
 return <div className="workspace-export-options"><details className="orders-export-columns"><summary className="btn btn--secondary">Export columns · {selected.length}</summary><fieldset><legend>Choose CSV columns</legend>{columns.map(key=><label key={key}><input type="checkbox" checked={!excluded.includes(key)} onChange={event=>setExcluded(current=>event.target.checked?current.filter(item=>item!==key):[...current,key])}/>{key.replace(/([a-z])([A-Z])/g,'$1 $2')}</label>)}<button className="btn btn--ghost" onClick={()=>setExcluded([])}>Select all</button></fieldset></details><button type="button" className="btn btn--secondary" disabled={!rows.length||!selected.length} onClick={()=>exportWorkspaceRows(filename,rows,selected)}><ActionIcon name="download"/>{label}</button></div>;
}
