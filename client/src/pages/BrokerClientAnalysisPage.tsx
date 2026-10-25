import {AnalysisBreakdown,AnalysisContext} from '../components/AnalysisWorkspace';
import {useMemo,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {fetchClientAnalysis,exportClientAnalysis,type AnalysisTab,type ClientAnalysisFilters,type ClientAnalysisRow} from '../api/screens/brokerClientAnalysis';
import {DataTable,type ColumnDef} from '../components/DataTable';
import {ScreenHeader} from '../components/ScreenHeader';
import {ErrorBanner} from '../components/ErrorBanner';
import {LoadingSkeleton} from '../components/LoadingSkeleton';
import {EmptyState} from '../components/EmptyState';
import {useAuth} from '../context/AuthContext';
import {analysisColumnLabel,downloadClientAnalysis,executionColumns,summaryColumns} from '../lib/clientAnalysisExport';
import {formatNumber,formatCurrency} from '../lib/format';
import './BrokerClientAnalysis.css';
const tabs:{key:AnalysisTab;label:string}[]=[{key:'clients',label:'Clients'},{key:'securities',label:'Securities'},{key:'brokers',label:'Brokers'},{key:'trades',label:'Execution details'}];
const defaults=():ClientAnalysisFilters=>({fromDate:new Date(Date.now()-6*86400000).toISOString().slice(0,10),toDate:new Date().toISOString().slice(0,10),broker:'',market:'',side:'',nin:'',security:'',currency:'',system:'',minUsd:'',client:''});
const usd=(value:number|null|undefined)=>value==null?'—':formatCurrency(value);
const local=(value:Record<string,number>|undefined)=>Object.entries(value??{}).map(([code,amount])=>`${formatNumber(amount)} ${code}`).join(' · ')||'—';
export function BrokerClientAnalysisPage(){
 const {user}=useAuth();
 const [draft,setDraft]=useState(defaults),[applied,setApplied]=useState(defaults),[tab,setTab]=useState<AnalysisTab>('clients');
 const [sortKey,setSortKey]=useState('grossUsd'),[sortDirection,setSortDirection]=useState<'asc'|'desc'>('desc');
 const [refresh,setRefresh]=useState(0);
 const revealNin=true;
 const [page,setPage]=useState(1),[clientKey,setClientKey]=useState(''),[selected,setSelected]=useState<Set<string>>(new Set());
 const [scope,setScope]=useState('summary'),[excluded,setExcluded]=useState<string[]>([]),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState(''),[formError,setFormError]=useState('');
 const params=useMemo(()=>({...applied,tab,page,clientKey,revealNin,refresh,sortKey,sortDirection}),[applied,tab,page,clientKey,revealNin,refresh,sortKey,sortDirection]);
 const query=useQuery({queryKey:['broker-client-analysis',user?.id,params],queryFn:({signal})=>fetchClientAnalysis(params,signal),staleTime:20000});
 const report=query.data,summary=report?.summary,profile=report?.profile;
 const groupKeys=tab==='clients'?['nin','broker','bloomberg','market']:tab==='securities'?['bloomberg','market','clients','brokers']:['broker','clients','securities'];
 const displayKeys=tab==='trades'?executionColumns:[...groupKeys,'buyUsd','sellUsd','grossUsd','netUsd','quantity','localTotals'];
 const openClient=(key:string)=>{setClientKey(key);setExportError('');};
 const columns:ColumnDef<ClientAnalysisRow>[]=displayKeys.map(key=>({key,label:analysisColumnLabel(key),render:row=>{
  const value=(row as unknown as Record<string,unknown>)[key];
  if(key==='nin'&&row.clientKey)return <button type="button" className="bca-client-link" onClick={()=>openClient(row.clientKey)}>{String(value)}</button>;
  if(key==='localTotals')return local(row.localTotals);
  if(/Usd$|^usdAmount$/.test(key))return usd(value as number|null);
  if(typeof value==='number')return formatNumber(value);
  return value==null||value===''?'—':String(value);
 },sortAccessor:key==='localTotals'?undefined:row=>{const value=(row as unknown as Record<string,unknown>)[key];return typeof value==='number'?value:String(value??'');}}));
 if(tab==='securities'||tab==='brokers')columns.push({key:'inspect',label:'Explore',render:row=><button className="btn btn--ghost" onClick={()=>{const next={...applied,...(tab==='securities'?{security:row.bloomberg??'',market:row.market??''}:{broker:row.broker??''})};setApplied(next);setDraft(next);setTab('clients');setPage(1);setSelected(new Set());setClientKey('');}}>View clients →</button>});
 const availableExportColumns=scope==='details'||tab==='trades'?executionColumns:summaryColumns.filter(key=>!['nin','broker','bloomberg','market'].includes(key)||groupKeys.includes(key));
 const chosen=availableExportColumns.filter(key=>!excluded.includes(key));
 function apply(event:React.FormEvent){event.preventDefault();setFormError('');const days=(Date.parse(draft.toDate)-Date.parse(draft.fromDate))/86400000+1;if(!Number.isFinite(days)||days<1||days>366){setFormError('Choose an inclusive date range of 1–366 days.');return;}setApplied({...draft,client:''});setPage(1);setSelected(new Set());setClientKey('');}
 async function exportData(format:'csv'|'xlsx'){
  setExportError('');setExporting(true);
  try{const response=await exportClientAnalysis(params,scope,[...selected]);await downloadClientAnalysis(response.data,chosen,format,`broker-client-analysis-${scope}-${applied.fromDate}-${applied.toDate}`);}
  catch(error){setExportError(error instanceof Error?error.message:'Export could not be completed.');}finally{setExporting(false);}
 }
 const setFilter=(key:keyof ClientAnalysisFilters,value:string)=>setDraft(current=>({...current,[key]:value}));
 const switchTab=(next:AnalysisTab)=>{setTab(next);setSortKey(next==='trades'?'orderDate':'grossUsd');setSortDirection('desc');setPage(1);setSelected(new Set());};
 return <div className="bca-page">
  <ScreenHeader title="Broker & Client Analysis" lastUpdatedUtc={report?.lastUpdatedUtc} isRefreshing={query.isFetching} onRefresh={()=>{setSelected(new Set());setRefresh(Date.now());}}/>
  <p className="bca-subtitle">Which clients executed in which securities, through which brokers? Compare buy/sell activity across markets.</p>
  <form className="bca-filters" onSubmit={apply}>
   <label>Order date · from<input required type="date" value={draft.fromDate} onChange={e=>setFilter('fromDate',e.target.value)}/></label>
   <label>Through · inclusive<input required type="date" value={draft.toDate} onChange={e=>setFilter('toDate',e.target.value)}/></label>
   <label>Broker<input aria-label="Broker" list="bca-brokers" value={draft.broker} onChange={e=>setFilter('broker',e.target.value)} placeholder="All brokers"/><datalist id="bca-brokers">{report?.options.brokers.map(value=><option key={value} value={value}/>)}</datalist></label>
   <label>Market<input list="bca-markets" value={draft.market} onChange={e=>setFilter('market',e.target.value)} placeholder="All markets"/><datalist id="bca-markets">{report?.options.markets.map(value=><option key={value} value={value}/>)}</datalist></label>
   <label>Direction<select value={draft.side} onChange={e=>setFilter('side',e.target.value)}><option value="">Buy + Sell</option><option>Buy</option><option>Sell</option></select></label>
   <label>Bloomberg<input type="search" value={draft.security} onChange={e=>setFilter('security',e.target.value)} placeholder="Search security…"/></label>
   <button className="btn btn--primary" type="submit" disabled={query.isFetching}>Apply filters</button>
   <button className="btn btn--ghost" type="button" onClick={()=>{const next=defaults();setDraft(next);setApplied(next);setClientKey('');setSelected(new Set());setPage(1);setFormError('');}}>Reset</button>
   <details className="bca-more-filters"><summary>More filters</summary><div>
    <label>NIN · exact match<input disabled={!(report?.canRevealNin??user?.canRevealNin)} value={draft.nin} onChange={e=>setFilter('nin',e.target.value)} placeholder={(report?.canRevealNin??user?.canRevealNin)?'Enter NIN':'NIN permission required'}/></label>
    <label>Currency<input list="bca-currencies" value={draft.currency} onChange={e=>setFilter('currency',e.target.value)} placeholder="All currencies"/><datalist id="bca-currencies">{report?.options.currencies.map(value=><option key={value} value={value}/>)}</datalist></label>
    <label>Internal system<input list="bca-systems" value={draft.system} onChange={e=>setFilter('system',e.target.value)} placeholder="All systems"/><datalist id="bca-systems">{report?.options.systems.map(value=><option key={value} value={value}/>)}</datalist></label>
    <label>Minimum record USD<input type="number" min="0" step="any" value={draft.minUsd} onChange={e=>setFilter('minUsd',e.target.value)} placeholder="No minimum"/></label>
   </div></details>
  </form>
  <div className="bca-scope"><span>{applied.fromDate} – {applied.toDate}</span>{(['broker','market','side','security','currency','system','minUsd'] as const).filter(key=>applied[key]).map(key=><span key={key}>{analysisColumnLabel(key)}: {applied[key]}</span>)}{applied.nin&&<span>NIN filter active</span>}{clientKey&&<button className="btn btn--ghost" onClick={()=>setClientKey('')}>Close client profile ×</button>}{applied.client&&<button className="btn btn--ghost" onClick={()=>{setApplied(current=>({...current,client:''}));setPage(1);setSelected(new Set());}}>Clear client drill-down ×</button>}</div>
  {formError&&<ErrorBanner message={formError}/>}{query.error&&<ErrorBanner message={query.error instanceof Error?query.error.message:'Analysis could not be loaded.'} onRetry={()=>void query.refetch()}/>}{exportError&&<ErrorBanner message={exportError}/>}{report?.warnings.map(warning=><p className="routing-notice" key={warning}>{warning}</p>)}
  <section className="bca-kpis" aria-label="All matching execution totals">{[['Executed value · USD',usd(summary?.grossUsd)],['Active NINs',summary?formatNumber(summary.clients):'—'],['Securities traded',summary?formatNumber(summary.securities):'—'],['Active brokers',summary?formatNumber(summary.brokers):'—'],['Executed quantity',summary?formatNumber(summary.quantity):'—']].map(([label,value])=><article key={label}><span>{label}</span><strong>{value}</strong></article>)}</section>
  {summary&&<>
   <AnalysisContext from={applied.fromDate} to={applied.toDate} count={summary.recordCount} basis="Gross = Buy + Sell · order date" identity={report?.canRevealNin?'Full NINs · authorized access':'Masked · restricted access'}/>
   <section className="analysis-turnover" aria-label="Buy and sell breakdown">{[['Buy value',usd(summary.buyUsd),'Gross executed buy value'],['Sell value',usd(summary.sellUsd),'Gross executed sell value'],['Net buying',usd(summary.netUsd),'Buy − Sell; not profit or position']].map(([label,value,hint])=><div key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></div>)}</section>
   <div className="atdl-local"><b>Local executed value by currency</b><span>{local(summary.localTotals)}</span></div>
   <div className="analysis-flow"><span><strong>1. Find activity</strong> Set dates, broker or security.</span><span><strong>2. Understand the flow</strong> Select a broker/market below to narrow the report.</span><span><strong>3. Investigate a client</strong> Select a NIN to see its securities and brokers.</span></div>
   <div className="analysis-insights">
    <AnalysisBreakdown title="Broker concentration" description="All matching executed USD, with active client and security counts. Select a broker to drill down." items={(report?.brokerBreakdown??[]).map(row=>({label:row.label,value:row.grossUsd,detail:`${row.clients} clients · ${row.securities} securities`}))} onSelect={broker=>{const next={...applied,broker};setDraft(next);setApplied(next);setClientKey('');switchTab('clients');}}/>
    <AnalysisBreakdown title="Market activity" description="Compare execution value by market. Select a market to inspect its clients." items={(report?.marketBreakdown??[]).map(row=>({label:row.label,value:row.grossUsd,detail:`${row.clients} clients · ${row.brokers} brokers`}))} onSelect={market=>{const next={...applied,market};setDraft(next);setApplied(next);setClientKey('');switchTab('clients');}}/>
    <AnalysisBreakdown title="Daily traded value" description="All matching execution-analysis records by order date. Select a date to inspect its clients." items={(report?.dailyBreakdown??[]).map(row=>({label:row.label,value:row.grossUsd,detail:`${row.clients} clients · ${row.recordCount} analysis records`}))} onSelect={date=>{const next={...applied,fromDate:date,toDate:date};setDraft(next);setApplied(next);setClientKey('');switchTab('clients');}}/>
   </div>
  </>}
  <div className="bca-workspace-toolbar"><div className="bca-tabs" role="tablist" aria-label="Analysis views">{tabs.map(item=><button role="tab" aria-selected={tab===item.key} key={item.key} onClick={()=>switchTab(item.key)}>{item.label}</button>)}</div>
   <details className="bca-export"><summary className="btn btn--primary">Export ▾</summary><div className="bca-export-panel"><label>Export scope<select aria-label="Export scope" value={scope} onChange={e=>setScope(e.target.value)}><option value="details">All matching execution records</option><option value="summary">All rows in current view</option><option value="selected">Selected rows in current view</option></select></label><small>{scope==='selected'?`${selected.size} selected`:'Includes matching records outside the visible page'}</small><details><summary>Choose columns · {chosen.length}</summary><div className="bca-export-columns">{availableExportColumns.map(key=><label key={key}><input type="checkbox" checked={!excluded.includes(key)} onChange={e=>setExcluded(current=>e.target.checked?current.filter(value=>value!==key):[...current,key])}/>{analysisColumnLabel(key)}</label>)}</div></details><div className="bca-export-buttons">{(['xlsx','csv'] as const).map(format=><button className="btn btn--secondary" key={format} disabled={!report||query.isFetching||exporting||!chosen.length||(scope==='selected'&&!selected.size)} onClick={()=>void exportData(format)}>{exporting?'Preparing…':format==='xlsx'?'Excel':'CSV'}</button>)}</div><small>NIN visibility follows your account permissions automatically.</small></div></details>
  </div>
  {query.isPending&&<LoadingSkeleton rows={6}/>}
  {report&&<div className={`bca-content${profile?' bca-content--profile':''}`}><div className="bca-results"><section className="bca-panel"><h2>{tab==='clients'?'Which clients traded what?':tab==='securities'?'Client activity by security':tab==='brokers'?'Broker execution activity':'Matching execution-analysis records'}</h2><p>{tab==='clients'?'One row per NIN, broker, security and market. Select a NIN for the client profile.':tab==='securities'?'One row per security and market. Use View clients to see who traded it.':tab==='brokers'?'One row per broker. Use View clients to explore its execution flow.':'Source analysis records across the complete filtered set; these may already be aggregated.'} Gross = Buy + Sell · Net buying = Buy − Sell.</p>
   {!report.data.length?<EmptyState message="No execution-analysis records match these filters."/>:<DataTable columns={columns} rows={report.data} getRowId={row=>row.id} selectable selectedIds={selected} onToggleSelect={id=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})} sorting={{key:sortKey,direction:sortDirection}} onSortChange={(key,direction)=>{setSortKey(key);setSortDirection(direction);setPage(1);setSelected(new Set());}} caption={tabs.find(item=>item.key===tab)?.label}/>}
   <div className="bca-pagination"><span>{report.totalCount.toLocaleString()} matching {tab==='trades'?'analysis records':'groups'} · {selected.size} selected</span><button className="btn btn--ghost" disabled={!report.data.length} onClick={()=>setSelected(new Set(report.data.map(row=>row.id)))}>Select page</button><button className="btn btn--ghost" disabled={!selected.size} onClick={()=>setSelected(new Set())}>Clear selection</button><button className="btn btn--secondary" disabled={page===1||query.isFetching} onClick={()=>{setPage(value=>value-1);setSelected(new Set());}}>Previous</button><span>{page} / {Math.max(1,Math.ceil(report.totalCount/50))}</span><button className="btn btn--secondary" disabled={page*50>=report.totalCount||query.isFetching} onClick={()=>{setPage(value=>value+1);setSelected(new Set());}}>Next</button></div>
  </section><section className="bca-panel"><h2>Most traded securities · USD</h2><p>Gross executed value across the complete filtered set.</p>{report.topSecurities.map(row=><button key={row.id} className="bca-security-bar" onClick={()=>{const next={...applied,security:row.bloomberg??'',market:row.market??''};setDraft(next);setApplied(next);switchTab('clients');setClientKey('');}}><span>{row.bloomberg||'Unknown security'} · {row.market}</span><i><b style={{width:`${Math.min(100,Math.max(0,(row.grossUsd??0)/(report.topSecurities[0]?.grossUsd||1)*100))}%`}}/></i><strong>{usd(row.grossUsd)}</strong></button>)}</section></div>
  {profile&&<aside className="bca-profile" aria-label="Client execution profile"><header><div><h2>{profile.nin}</h2><span>{profile.ninMasked?'Masked NIN':'NIN'} · Client execution profile</span></div><button className="btn btn--ghost" aria-label="Close client profile" onClick={()=>setClientKey('')}>×</button></header><div className="bca-profile-tags"><span>{profile.brokers} brokers</span><span>{profile.securities} securities</span><span>{profile.activeDays} active days</span></div><dl className="bca-profile-metrics">{[['Gross USD',usd(profile.grossUsd)],['Buy USD',usd(profile.buyUsd)],['Sell USD',usd(profile.sellUsd)],['Net buying USD',usd(profile.netUsd)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><h3>Securities traded</h3><div className="bca-profile-list">{profile.securitiesTraded.map(row=><div key={row.id}><span>{row.bloomberg} · {row.market}</span><strong>{usd(row.grossUsd)}</strong></div>)}</div><h3>Brokers used</h3><div className="bca-profile-list">{profile.brokersUsed.map(row=><div key={row.id}><span>{row.broker}</span><strong>{usd(row.grossUsd)}</strong><small>{profile.grossUsd&&row.grossUsd!=null?`${(row.grossUsd/profile.grossUsd*100).toFixed(1)}% of gross`:'USD unavailable'}</small></div>)}</div><h3>Local executed value</h3><p>{local(profile.localTotals)}</p><h3>Recent activity</h3><div className="bca-profile-list">{profile.recent.map(row=><div key={row.id}><span>{row.orderDate} · {row.bloomberg}</span><small>{row.direction} · {row.broker}</small><strong>{usd(row.usdAmount)}</strong></div>)}</div><button className="btn btn--secondary" onClick={()=>{setApplied(current=>({...current,client:profile.clientKey}));switchTab('trades');}}>View matching execution records →</button></aside>}
  </div>}
  <p className="bca-basis">Amounts and quantities come from the reporting view. Records may already be aggregated; record count is not a trade count. Local values remain separate by currency. Net buying is not profit.</p>
 </div>;
}
