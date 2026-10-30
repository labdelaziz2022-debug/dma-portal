import './AnalysisWorkspace.css';
export interface BreakdownItem { label:string; value:number|null; detail:string;id?:string;selection?:string }
export function AnalysisBreakdown({title,description,items,onSelect}:{title:string;description:string;items:BreakdownItem[];onSelect:(label:string)=>void}) {
 const maximum=Math.max(1,...items.map(item=>Math.abs(item.value??0)));
 return <section className="analysis-breakdown"><header><h2>{title}</h2><p>{description}</p></header>
  {items.length?<div className="analysis-breakdown__rows">{items.map(item=><button type="button" key={item.id??item.label} onClick={()=>onSelect(item.selection??item.label)} title={`Filter by ${item.label}`}>
   <span><strong>{item.label}</strong><small>{item.detail}</small></span><i aria-hidden="true"><b style={{width:`${Math.abs(item.value??0)/maximum*100}%`}}/></i><strong>{item.value===null?'USD unavailable':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(item.value)}</strong><span aria-hidden="true">↗</span>
  </button>)}</div>:<p className="analysis-breakdown__empty">No activity matches these filters.</p>}
 </section>;
}
export function AnalysisInsightCards({items}:{items:{label:string;value:string;hint:string}[]}){
 return <section className="analysis-insight-cards" aria-label="Full-dataset analysis insights">{items.map(item=><article key={item.label}><span>{item.label}</span><strong>{item.value}</strong><small>{item.hint}</small></article>)}</section>;
}
export function AnalysisContext({from,to,count,basis,identity}:{from:string;to:string;count:number;basis:string;identity:string}) {
 return <div className="analysis-context"><div><span>Reporting period</span><strong>{from} → {to}</strong></div><div><span>Matching detail groups</span><strong>{count.toLocaleString()}</strong></div><div><span>Calculation basis</span><strong>{basis}</strong></div><div><span>Identifier visibility</span><strong>{identity}</strong></div></div>;
}
