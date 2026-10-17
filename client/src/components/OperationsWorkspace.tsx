import { DataFreshness } from "./DataFreshness";
import { useId, useState, type ReactNode } from 'react';
import { exportWorkspaceRows } from '../lib/workspaceExport';
import './OperationsWorkspace.css';

export function OperationsHeader({title,lastUpdatedUtc,isRefreshing,onRefresh,children,error}:{title:string;lastUpdatedUtc:string|null|undefined;isRefreshing:boolean;onRefresh:()=>void;children?:ReactNode;error?:boolean}) {
 return <header className="operations-header"><div className="operations-header__main"><h1>{title}</h1><div><DataFreshness screenTitle={title} updatedAtUtc={lastUpdatedUtc} fetching={isRefreshing} error={error}/><button type="button" className="btn btn--secondary" onClick={onRefresh} disabled={isRefreshing} aria-busy={isRefreshing}>{isRefreshing?'Refreshing…':'↻ Refresh'}</button></div></div>{children}</header>;
}
/** Collapsing preserves mounted controls, draft values and active filters. */
export function ActiveFilterSummary({filters,onReset}:{filters:readonly string[];onReset?:()=>void}) {
 if(!filters.length)return null;
 return <div className="portal-active-filters" aria-label="Applied filters"><span>Applied</span>{filters.map((value,index)=><span className="portal-filter-value" key={`${value}:${index}`} title={value}>{value}</span>)}{onReset&&<button type="button" className="btn btn--ghost" onClick={onReset}>Clear filters</button>}</div>;
}
export function OperationsFilters({children,label='Filters',count,active=[],onReset}:{children:ReactNode;label?:string;count?:number;active?:readonly string[];onReset?:()=>void}){
 const id=useId();const [open,setOpen]=useState(true);
 return <section className="portal-filter-group"><details className="operations-filters" open={open} onToggle={event=>setOpen(event.currentTarget.open)}><summary aria-controls={id} aria-expanded={open}>{label}{active.length>0&&<span className="portal-filter-count">{active.length} active</span>}{count!==undefined&&<span>{count.toLocaleString()} shown</span>}<small>{open?'Hide filters':'Show filters'}</small></summary><div id={id}>{children}</div></details><ActiveFilterSummary filters={active} onReset={onReset}/></section>;
}
export function OperationsRecord({row,title='Selected details'}:{row:object;title?:string}){
 return <section className="operations-record" aria-label={title}><h3>{title}</h3><dl>{Object.entries(row).map(([key,value])=><div key={key}><dt>{key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')}</dt><dd>{value===null||value===undefined||value===''?'Not supplied':typeof value==='boolean'?value?'Yes':'No':typeof value==='object'?JSON.stringify(value):String(value)}</dd></div>)}</dl></section>;
}
export function OperationsExport({rows,filename,label='Export loaded results'}:{rows:readonly object[];filename:string;label?:string}){
 return <button type="button" className="btn btn--secondary" disabled={!rows.length} onClick={()=>exportWorkspaceRows(filename,rows)}>{label}</button>;
}
