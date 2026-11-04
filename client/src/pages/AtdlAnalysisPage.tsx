import {PortalSelect} from '../components/PortalSelect';
import {FilterDraftNotice} from '../components/FilterDraftNotice';
import {AnalysisSourceLinks} from '../components/AnalysisSourceLinks';
import {brokerReportingDay} from '../lib/brokerAnalysisPeriod';
import {AnalysisInsightCards,AnalysisBreakdown,AnalysisContext} from '../components/AnalysisWorkspace';
import {ActiveFilterSummary} from '../components/OperationsWorkspace';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAtdlReport, exportAtdlReport, type AtdlFilters, type AtdlParams, type AtdlRow, type AtdlTab } from '../api/screens/atdlAnalysis';
import { useAuth } from '../context/AuthContext';
import { ScreenHeader } from '../components/ScreenHeader';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { SearchField } from '../components/SearchField';
import { ErrorBanner } from '../components/ErrorBanner';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { Badge } from '../components/Badge';
import { formatNumber, formatDecimal } from '../lib/format';
import { downloadClientAnalysis } from '../lib/clientAnalysisExport';
import './AtdlAnalysis.css';

const defaults = (): AtdlFilters => ({account:'',side:'',fromDate:brokerReportingDay(),toDate:brokerReportingDay(),broker:'',currency:'',market:'',accessCode:'',tradingCode:'',isin:'',bloomberg:'',codeType:'',mapping:'',conversion:'',search:'',minUsd:'',maxUsd:''});
const tabs: {key:AtdlTab;label:string}[]=[{key:'details',label:'Execution details'},{key:'brokers',label:'Brokers'},{key:'securities',label:'Securities'},{key:'markets',label:'Markets'},{key:'accounts',label:'Account codes'},{key:'daily',label:'Daily trend'}];
const detailKeys=['clientName','orderDate','broker','bloomberg','market','currency','localAmount','usdAmount','orderCount','direction','buyQuantity','sellQuantity','shortSellQuantity','netQuantity','quantity','executionCount','isin','accessCode','tradingCode','dollarRate','mapping','conversion','codeType'];
const labels:Record<string,string>={clientName:'End client',account:'Account pair',side:'Direction',direction:'Direction',buyQuantity:'Buy quantity',sellQuantity:'Sell quantity',shortSellQuantity:'Short sell quantity',netQuantity:'Net executed quantity',orderDate:'Order date',broker:'B2B broker',market:'Market code',bloomberg:'Bloomberg',isin:'Source ISIN',currency:'Currency',accessCode:'Access code',tradingCode:'Trading code',orderCount:'Executed orders',executionCount:'Execution rows',quantity:'Executed quantity',localAmount:'Amount local',usdAmount:'Amount USD',coveredUsd:'Covered USD',dollarRate:'Local units / USD',mapping:'Bloomberg mapping',conversion:'USD conversion',codeType:'Source identifier type',rateBasis:'Valuation basis',referenceFetchedAtUtc:'Reference snapshot UTC',localTotals:'Local totals by currency',securities:'Securities',accounts:'Account pairs',groups:'Detail groups'};
const dimensions:Record<Exclude<AtdlTab,'details'>,string[]>={brokers:['broker'],securities:['isin','bloomberg','market','mapping'],markets:['market'],accounts:['clientName','accessCode','tradingCode'],daily:['orderDate']};
const usd=(value:number|null|undefined)=>value==null?'Unavailable':`$${formatDecimal(value)}`;
const local=(value:Record<string,number>|undefined)=>Object.entries(value??{}).map(([currency,amount])=>`${currency} ${formatDecimal(amount)}`).join(' · ')||'—';

export function AtdlAnalysisPage() {
  const {user}=useAuth();
  const revealAccounts=true;
  const [draft,setDraft]=useState<AtdlFilters>(defaults),[applied,setApplied]=useState<AtdlFilters>(defaults);
  const [tab,setTab]=useState<AtdlTab>('details'),[page,setPage]=useState(1),[sortKey,setSortKey]=useState('orderDate'),[sortDirection,setSortDirection]=useState<'asc'|'desc'>('desc');
  const [refresh,setRefresh]=useState(0),[selected,setSelected]=useState<Set<string>>(new Set());
  const [hidden,setHidden]=useState<string[]>([]),[excluded,setExcluded]=useState<string[]>([]),[scope,setScope]=useState('current');
  const [formError,setFormError]=useState(''),[exportError,setExportError]=useState(''),[exporting,setExporting]=useState(false);
  const params=useMemo<AtdlParams>(()=>({...applied,tab,page,sortKey,sortDirection,revealAccounts,refresh}),[applied,tab,page,sortKey,sortDirection,revealAccounts,refresh]);
  const query=useQuery({queryKey:['atdl-analysis',user?.id,user?.role,user?.desks,params],queryFn:({signal})=>fetchAtdlReport(params,signal),staleTime:20000});
  const report=query.data;
  const canRevealAccounts=report?.canRevealAccounts??Boolean(user?.canRevealNin);
  const keys=tab==='details'?detailKeys:[...dimensions[tab],'orderCount','executionCount','buyQuantity','sellQuantity','shortSellQuantity','netQuantity','quantity','coveredUsd','usdAmount','localTotals',...(tab==='securities'?[]:['securities']),...(tab==='accounts'?[]:['accounts'])];
  const exportKeys=[...(scope==='details'?detailKeys:keys),'rateBasis','referenceFetchedAtUtc'];
  const chosen=exportKeys.filter(key=>!excluded.includes(key));
  const visibleKeys=keys.filter(key=>!hidden.includes(key));
  const columns:ColumnDef<AtdlRow>[]=visibleKeys.map(key=>({key,label:labels[key],render:row=>{
    const value=(row as unknown as Record<string,unknown>)[key];
    if(key==='mapping'||key==='conversion')return <Badge tone={value==='matched'||value==='converted'?'good':'warn'}>{String(value??'—')}</Badge>;
    if(['buyQuantity','sellQuantity','shortSellQuantity','netQuantity'].includes(key)&&value==null)return 'Unavailable';
    if(key==='localTotals')return local(row.localTotals);
    if(key==='usdAmount'||key==='coveredUsd')return usd(value as number|null);
    if(key==='localAmount')return `${row.currency??''} ${formatDecimal(Number(value))}`;
    if(key==='dollarRate')return value==null?'—':formatDecimal(Number(value));
    if(typeof value==='number')return formatNumber(value);
    return value==null||value===''?'—':String(value);
  },sortAccessor:key==='localTotals'?undefined:row=>{const value=(row as unknown as Record<string,unknown>)[key];return typeof value==='number'?value:String(value??'');}}));
  function resetPage(){setPage(1);setSelected(new Set());setExportError('');}
  function apply(event:React.FormEvent){event.preventDefault();const days=(Date.parse(draft.toDate)-Date.parse(draft.fromDate))/86400000+1;if(!Number.isFinite(days)||days<1||days>366){setFormError('Choose an inclusive range of 1–366 days.');return;}setFormError('');setApplied({...draft});resetPage();}
  function switchTab(next:AtdlTab){setTab(next);setHidden([]);setSortKey(next==='daily'||next==='details'?'orderDate':'coveredUsd');setSortDirection(next==='daily'?'asc':'desc');resetPage();}
  function drill(key:'broker'|'fromDate',value:string){const next={...applied,[key]:value,...(key==='fromDate'?{toDate:value}:{})};setDraft(next);setApplied(next);switchTab('details');}
  async function download(format:'csv'|'xlsx'){
    setExporting(true);setExportError('');
    try{
      const result=await exportAtdlReport(params,scope,[...selected]);
      const rows=result.data.map(row=>Object.fromEntries(chosen.map(key=>[labels[key],row[key]])));
      await downloadClientAnalysis(rows,chosen.map(key=>labels[key]),format,`atdl-${scope}-${applied.fromDate}-${applied.toDate}`);
      if(result.warnings.length)setExportError(`Exported with warnings: ${result.warnings.join(' ')}`);
    }catch(error){setExportError(error instanceof Error?error.message:'Export failed.');}finally{setExporting(false);}
  }
  return <div className="atdl-page operations-workspace">
    <ScreenHeader title="ATDL Trade Analysis" lastUpdatedUtc={report?.lastUpdatedUtc} isRefreshing={query.isFetching} onRefresh={()=>{setRefresh(value=>value+1);setSelected(new Set());}}/>
    <p className="atdl-intro">Executed activity from PostTrade · Order-date basis · Bloomberg resolved from ISIN · Latest-reference USD valuation</p>
    <AnalysisSourceLinks/>
      <form className="atdl-filters" onSubmit={apply}>
      <div className="atdl-filter-main">
        <label>From date<input type="date" value={draft.fromDate} onChange={e=>setDraft({...draft,fromDate:e.target.value})} required/></label>
        <label>To date<input type="date" value={draft.toDate} onChange={e=>setDraft({...draft,toDate:e.target.value})} required/></label>
        <label className="atdl-search">Search matching results<SearchField label="Search ATDL results" value={draft.search} onChange={search=>setDraft({...draft,search})} placeholder="Broker, Bloomberg, ISIN, market…"/></label>
        <label>Direction<PortalSelect aria-label="ATDL direction" disabled={!report?.directionConfigured} value={draft.side} onChange={e=>setDraft({...draft,side:e.target.value})}><option value="">All directions</option><option>Buy</option><option>Sell</option><option>Short sell</option></PortalSelect></label>
        <button className="btn btn--primary" type="submit">Apply filters</button>
        <button className="btn btn--secondary" type="button" onClick={()=>{const next=defaults();setDraft(next);setApplied(next);setFormError('');resetPage();}}>Clear filters</button>
      </div>
      <details open className="atdl-more-filters"><summary>Refine execution analysis</summary><div>
        {(['broker','market','currency','isin','bloomberg','codeType','accessCode','tradingCode','minUsd','maxUsd'] as const).map(key=><label key={key}>{key==='minUsd'?'Minimum USD / detail group':key==='maxUsd'?'Maximum USD / detail group':labels[key]}
          <input value={draft[key]} disabled={['accessCode','tradingCode'].includes(key)&&!canRevealAccounts} type={key==='minUsd'||key==='maxUsd'?'number':'text'} min={key==='minUsd'||key==='maxUsd'?0:undefined} step="any" onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
        <label>Bloomberg mapping<PortalSelect aria-label="Filter by Bloomberg mapping" value={draft.mapping} onChange={e=>setDraft({...draft,mapping:e.target.value})}><option value="">All mappings</option><option value="matched">Matched</option><option value="missing">Missing</option><option value="ambiguous">Ambiguous</option></PortalSelect></label>
        <label>USD conversion<PortalSelect aria-label="Filter by USD conversion" value={draft.conversion} onChange={e=>setDraft({...draft,conversion:e.target.value})}><option value="">All conversions</option><option value="converted">Converted</option><option value="missing-rate">Missing rate</option><option value="stale-rate">Stale rate</option></PortalSelect></label>
      </div></details>
      <small>Source fields use exact matches. Bloomberg and search use partial matches across the matching dataset. Account-code search requires reveal permission.</small>
    <FilterDraftNotice draft={draft} applied={applied}/>
    </form>
    {formError&&<p className="atdl-warning" role="alert">{formError}</p>}
    {query.isError&&<ErrorBanner message={query.error instanceof Error?query.error.message:'ATDL could not be loaded.'} onRetry={()=>void query.refetch()}/>}
    {query.isPending&&<LoadingSkeleton rows={7}/>}
    {report&&<>
      <div className="atdl-reference-status"><span><b>Reference snapshot</b> {report.reference.fetchedAtUtc?new Date(report.reference.fetchedAtUtc).toLocaleString():'Unavailable'}</span><Badge tone={report.reference.stale?'warn':'good'}>{report.reference.stale?'Stale / unavailable':'Current'} · Latest rates</Badge>

      </div>
      {report.warnings.length>0&&<div className="atdl-warning" role="status">{report.warnings.map(warning=><p key={warning}>{warning}</p>)}</div>}
      <AnalysisContext from={applied.fromDate} to={applied.toDate} count={report.summary.groups} basis="Order date · latest cached FX" identity={canRevealAccounts?'Full account codes · authorized access':'Masked · restricted access'}/>
      <ActiveFilterSummary filters={Object.entries(applied).filter(([key,value])=>value&&!['fromDate','toDate'].includes(key)).map(([key,value])=>['accessCode','tradingCode','account'].includes(key)?`${labels[key]} filter active`:`${labels[key]??key}: ${value}`)} onRemove={index=>{const key=Object.entries(applied).filter(([key,value])=>value&&!['fromDate','toDate'].includes(key))[index][0];setApplied(current=>({...current,[key]:''}));setDraft(current=>({...current,[key]:''}));resetPage();}} onReset={()=>{const next=defaults();setDraft(next);setApplied(next);resetPage();}}/>
      {applied.account&&<button type="button" className="btn btn--secondary" onClick={()=>{const next={...applied,account:''};setDraft(next);setApplied(next);resetPage();}}>Clear account-pair drill-down ×</button>}
      <div className="analysis-flow"><span><strong>1. Overview</strong> Compare orders, quantity and covered USD.</span><span><strong>2. Explore</strong> Select a broker or date to narrow activity.</span><span><strong>3. Reconcile</strong> Review mapping and rate exceptions before exporting.</span></div>
      <div className="analysis-quality-actions" aria-label="Reference exception shortcuts">{(['missing','ambiguous'] as const).map(mapping=><button type="button" key={mapping} onClick={()=>{const next={...applied,mapping};setDraft(next);setApplied(next);switchTab('details');}}>Review {mapping} Bloomberg mappings ↗</button>)}<button type="button" onClick={()=>{const next={...applied,conversion:'missing-rate'};setDraft(next);setApplied(next);switchTab('details');}}>Review missing currency rates ↗</button><button type="button" onClick={()=>{const next={...applied,conversion:'stale-rate'};setDraft(next);setApplied(next);switchTab('details');}}>Review stale rates ↗</button></div>
      <section className="atdl-kpis" aria-label="All matching ATDL results">
        {[['Covered executed USD',usd(report.summary.coveredUsd),report.summary.unconverted?`${report.summary.unconverted} groups excluded from USD`:'Complete conversion coverage'],['Executed orders',formatNumber(report.summary.orderCount),'Distinct orders, including all result pages'],['Execution rows',formatNumber(report.summary.executionCount),'Execution records in the supplied source'],['Executed quantity',formatNumber(report.summary.quantity),'Across all matching results'],['Securities',formatNumber(report.summary.securities),'Distinct source ISIN / market pairs'],['Mapping exceptions',formatNumber(report.summary.unmapped),'Missing or ambiguous Bloomberg mappings']].map(([label,value,hint])=><article key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>)}
      </section>
      <section className="analysis-turnover" aria-label="ATDL buy and sell quantity">{[['Buy quantity',report.summary.buyQuantity],['Sell quantity',report.summary.sellQuantity],['Short sell quantity',report.summary.shortSellQuantity],['Net executed quantity',report.summary.netQuantity]].map(([label,value])=><div key={String(label)}><span>{label}</span><strong>{value==null?'Unavailable':formatNumber(Number(value))}</strong><small>{label==='Net executed quantity'?'Buy − Sell − Short sell; not holdings':'Across all matching results'}</small></div>)}</section>
      {report.insights&&<AnalysisInsightCards items={[
        {label:'Average converted order value',value:usd(report.insights.averageCoveredOrderUsd),hint:'Covered USD / executed orders with usable FX'},
        {label:'Execution rows per order',value:report.insights.executionRowsPerOrder==null?'Unavailable':report.insights.executionRowsPerOrder.toFixed(2),hint:'All matching execution rows / executed orders'},
        {label:'Top broker concentration',value:report.insights.topBrokerShare==null?'Unavailable':`${report.insights.topBrokerShare.toFixed(1)}%`,hint:'Largest broker share of covered USD'},
        {label:'Top security concentration',value:report.insights.topSecurityShare==null?'Unavailable':`${report.insights.topSecurityShare.toFixed(1)}%`,hint:'Largest source ISIN/market share of covered USD'},
        {label:'USD conversion coverage',value:report.insights.conversionCoverage==null?'Unavailable':`${report.insights.conversionCoverage.toFixed(1)}%`,hint:'Detail groups with usable current rates'},
        {label:'Bloomberg mapping coverage',value:report.insights.mappingCoverage==null?'Unavailable':`${report.insights.mappingCoverage.toFixed(1)}%`,hint:'Detail groups with one unambiguous mapping'}]}/>}
      <section className="atdl-local" aria-label="Local currency totals"><b>Local executed value</b><span>{local(report.summary.localTotals)}</span></section>
      <div className="analysis-insights">
        <AnalysisBreakdown title="Account-pair concentration · covered USD" description="Access/trading code pairs across all matching brokers and securities. Labels follow your disclosure permissions." items={(report.topAccounts??[]).map(row=>({id:row.id,selection:row.accountKey,label:`${row.accessCode||'No access code'} / ${row.tradingCode||'No trading code'}`,value:row.coveredUsd,detail:`${formatNumber(row.orderCount)} executed orders · ${formatNumber(row.quantity)} quantity`}))} onSelect={account=>{const next={...applied,account};setDraft(next);setApplied(next);switchTab('details');}}/>

        <AnalysisBreakdown title="Security concentration · covered USD" description="Compare source ISIN/market activity, including explicit mapping exceptions." items={(report.topSecurities??[]).map(row=>({id:row.id,selection:row.id,label:`${row.bloomberg||row.isin||'No source ISIN'} · ${row.market||'Unknown market'}`,value:row.coveredUsd,detail:`${formatNumber(row.quantity)} quantity · ${formatNumber(row.orderCount)} orders`}))} onSelect={id=>{const row=report.topSecurities?.find(item=>item.id===id);if(!row)return;const next={...applied,isin:row.isin??'',market:row.market??''};setDraft(next);setApplied(next);switchTab('details');}}/>

        <AnalysisBreakdown title="Broker activity · covered USD" description="All matching detail groups. Select a broker to inspect the underlying activity." items={report.topBrokers.map(row=>({label:row.broker||'Not supplied',value:row.coveredUsd,detail:`${formatNumber(row.orderCount)} orders · ${formatNumber(row.executionCount)} execution rows`}))} onSelect={broker=>drill('broker',broker)}/>
        <AnalysisBreakdown title="Daily execution trend" description="Order-date totals across the complete filtered set. Select a date to drill down." items={report.daily.map(row=>({label:row.orderDate??'',value:row.coveredUsd,detail:`${formatNumber(row.orderCount)} orders · ${formatNumber(row.quantity)} quantity`}))} onSelect={date=>drill('fromDate',date)}/>
      </div>
      <section className="atdl-panel atdl-results">
        <div className="atdl-results-actions"><div className="atdl-tabs" role="tablist" aria-label="ATDL analysis views">{tabs.map(item=><button key={item.key} role="tab" aria-selected={tab===item.key} onClick={()=>switchTab(item.key)}>{item.label}</button>)}</div>
          <div className="atdl-table-tools">
            <details><summary className="btn btn--secondary">Table columns · {visibleKeys.length}</summary><fieldset><legend>Visible columns</legend>{keys.map(key=><label key={key}><input type="checkbox" checked={!hidden.includes(key)} disabled={!hidden.includes(key)&&visibleKeys.length===1} onChange={e=>setHidden(current=>e.target.checked?current.filter(k=>k!==key):[...current,key])}/>{labels[key]}</label>)}</fieldset></details>
            <details className="atdl-export"><summary className="btn btn--secondary">Export results</summary><div><label>Export scope<PortalSelect value={scope} onChange={e=>setScope(e.target.value)}><option value="current">All matching rows · current view</option><option value="details">All matching execution details</option><option value="selected">Selected rows · current view</option></PortalSelect></label><fieldset><legend>Export columns</legend>{exportKeys.map(key=><label key={key}><input type="checkbox" checked={!excluded.includes(key)} onChange={e=>setExcluded(current=>e.target.checked?current.filter(k=>k!==key):[...current,key])}/>{labels[key]}</label>)}</fieldset><small>Latest-rate valuation. Reference snapshot: {report.reference.fetchedAtUtc??'Unavailable'}. Exports use your account permissions and the same filters.</small><div className="atdl-export-buttons">{(['csv','xlsx'] as const).map(format=><button key={format} className="btn btn--primary" disabled={exporting||!chosen.length||!report.summary.groups||(scope==='selected'&&!selected.size)} onClick={()=>void download(format)}>{exporting?'Exporting…':format==='csv'?'CSV':'Excel'}</button>)}</div></div></details>
          </div>
        </div>
        {exportError&&<p role="status" className="atdl-warning">{exportError}</p>}
        <h2>{tabs.find(item=>item.key===tab)?.label}</h2>
        <p className="analysis-view-note">{({details:'One row per order date, broker, currency, account pair, market and source ISIN. Amounts and counts include all executions in that group.',brokers:'Compare broker turnover, executed orders and account coverage across all matching records.',securities:'See which ISINs traded, their Bloomberg mapping and market. Ambiguous listings remain explicit.',markets:'Compare activity by source market code. Local totals remain separated by currency.',accounts:'Compare AccessCode and TradingCode pairs with order counts, quantities and amounts.',daily:'Track daily execution activity by order date across the complete filtered dataset.'})[tab]}</p>
        <DataTable columns={columns} rows={report.data} getRowId={row=>row.id} caption="ATDL matching results" selectable selectedIds={selected} onToggleSelect={id=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})} sorting={{key:sortKey,direction:sortDirection}} onSortChange={(key,direction)=>{setSortKey(key);setSortDirection(direction);resetPage();}}/>
        <nav className="atdl-pagination" aria-label="ATDL pagination"><span>{formatNumber(report.totalCount)} matching rows · {selected.size} selected</span><button className="btn btn--ghost" disabled={!report.data.length} onClick={()=>setSelected(new Set(report.data.map(row=>row.id)))}>Select page</button><button className="btn btn--ghost" disabled={!selected.size} onClick={()=>setSelected(new Set())}>Clear selection</button><button className="btn btn--secondary" disabled={page<=1||query.isFetching} onClick={()=>{setPage(value=>value-1);setSelected(new Set());}}>Previous</button><span>{page} / {Math.max(1,Math.ceil(report.totalCount/50))}</span><button className="btn btn--secondary" disabled={page*50>=report.totalCount||query.isFetching} onClick={()=>{setPage(value=>value+1);setSelected(new Set());}}>Next</button></nav>
      </section>
    </>}
    <p className="atdl-basis">Source: pti.Orders + pti.Executions · Amount = Σ(LastShares × execution Price). Only executed orders are included. Quantities span securities; local values stay separated by currency. USD uses latest cached rates, not historical trade-date FX. Direction: OrderSideID 1 = Buy, 2 = Sell, other values = Short sell. Unknown directions from custom mappings are not treated as zero. Client names appear only when both account codes consistently identify one client in the verified market. Unresolved account pairs are not labelled as end-client identities. Net quantity is execution activity, not holdings or profit.</p>
  </div>;
}
