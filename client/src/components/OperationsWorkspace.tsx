import { useId, type ReactNode } from 'react';
import { exportWorkspaceRows } from '../lib/workspaceExport';
import './OperationsWorkspace.css';

export function OperationsHeader({title,lastUpdatedUtc,isRefreshing,onRefresh,children}:{title:string;lastUpdatedUtc:string|null|undefined;isRefreshing:boolean;onRefresh:()=>void;children?:ReactNode}) {
 return <header className="operations-header"><div className="operations-header__main"><h1>{title}</h1><div><span>{lastUpdatedUtc?`Updated ${new Date(lastUpdatedUtc).toLocaleString()}`:'Waiting for data'}</span><button type="button" className="btn btn--secondary" onClick={onRefresh} disabled={isRefreshing} aria-busy={isRefreshing}>{isRefreshing?'Refreshing…':'↻ Refresh'}</button></div></div>{children}</header>;
}
/** Collapsing preserves mounted controls, draft values and active filters. */
export function OperationsFilters({children,label='Filters',count}:{children:ReactNode;label?:string;count?:number}){
 const id=useId();
 return <details className="operations-filters" open><summary aria-controls={id}>{label}{count!==undefined&&<span>{count.toLocaleString()} shown</span>}<small>Expand / collapse</small></summary><div id={id}>{children}</div></details>;
}
export function OperationsRecord({row,title='Selected details'}:{row:object;title?:string}){
 return <section className="operations-record" aria-label={title}><h3>{title}</h3><dl>{Object.entries(row).map(([key,value])=><div key={key}><dt>{key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ')}</dt><dd>{value===null||value===undefined||value===''?'Not supplied':typeof value==='boolean'?value?'Yes':'No':typeof value==='object'?JSON.stringify(value):String(value)}</dd></div>)}</dl></section>;
}
export function OperationsExport({rows,filename,label='Export loaded results'}:{rows:readonly object[];filename:string;label?:string}){
 return <button type="button" className="btn btn--secondary" disabled={!rows.length} onClick={()=>exportWorkspaceRows(filename,rows)}>{label}</button>;
}
