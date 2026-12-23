import {fullResults} from '../lib/fullResults';
import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import {FilterDraftNotice} from '../components/FilterDraftNotice';
import {AnalysisSourceLinks} from '../components/AnalysisSourceLinks';
import {brokerReportingDay} from '../lib/brokerAnalysisPeriod';
import {AnalysisContext} from '../components/AnalysisWorkspace';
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
import {usePersistentState} from '../lib/usePersistentState';
import {BrokerGroupSelect} from '../components/BrokerGroupSelect';
import './AtdlAnalysis.css';

const defaults = (): AtdlFilters => ({account:'',side:'',fromDate:brokerReportingDay(),toDate:brokerReportingDay(),broker:'',brokerGroup:'',currency:'',market:'',accessCode:'',tradingCode:'',isin:'',bloomberg:'',codeType:'',mapping:'',conversion:'',search:'',minUsd:'',maxUsd:''});
const tabs: {key:AtdlTab;label:string}[]=[{key:'details',label:'Execution details'},{key:'brokers',label:'Brokers'},{key:'securities',label:'Securities'},{key:'markets',label:'Markets'},{key:'accounts',label:'Account codes'},{key:'daily',label:'Daily trend'}];
const detailKeys=['clientName','orderDate','broker','bloomberg','market','currency','localAmount','usdAmount','orderCount','direction','buyQuantity','sellQuantity','shortSellQuantity','netQuantity','quantity','executionCount','isin','accessCode','tradingCode','dollarRate','mapping','conversion','codeType'];
const labels:Record<string,string>={clientName:'End client',account:'Account pair',side:'Direction',direction:'Direction',buyQuantity:'Buy quantity',sellQuantity:'Sell quantity',shortSellQuantity:'Short sell quantity',netQuantity:'Net executed quantity',orderDate:'Order date',broker:'B2B broker',brokerGroup:'Broker group',market:'Market code',bloomberg:'Bloomberg',isin:'Source ISIN',currency:'Currency',accessCode:'Access code',tradingCode:'Trading code',orderCount:'Executed orders',executionCount:'Execution rows',quantity:'Executed quantity',localAmount:'Amount local',usdAmount:'Amount USD',coveredUsd:'Covered USD',dollarRate:'Local units / USD',mapping:'Bloomberg mapping',conversion:'USD conversion',codeType:'Source identifier type',rateBasis:'Valuation basis',referenceFetchedAtUtc:'Reference snapshot UTC',localTotals:'Local totals by currency',securities:'Securities',accounts:'Account pairs',groups:'Detail groups'};
const dimensions:Record<Exclude<AtdlTab,'details'>,string[]>={brokers:['broker'],securities:['isin','bloomberg','market','mapping'],markets:['market'],accounts:['clientName','accessCode','tradingCode'],daily:['orderDate']};
const usd=(value:number|null|undefined)=>value==null?'Unavailable':`$${formatDecimal(value)}`;
const local=(value:Record<string,number>|undefined)=>Object.entries(value??{}).map(([currency,amount])=>`${currency} ${formatDecimal(amount)}`).join(' · ')||'—';
const percent=(value:number,total:number)=>total>0?Math.max(0,value/total*100):0;

function AtdlTrend({rows,onSelect}:{rows:AtdlRow[];onSelect:(date:string)=>void}){
  const values=rows.map(row=>Math.max(0,row.coveredUsd??0)),max=Math.max(...values,1);
  const points=values.map((value,index)=>`${rows.length<2?50:index/(rows.length-1)*100},${94-value/max*76}`).join(' ');
  const area=points?`0,96 ${points} 100,96`:'';
  return <section className="atdl-viz-card atdl-viz-card--trend"><header><div><span>EXECUTED VALUE</span><h2>Daily covered USD trend</h2></div><strong>{usd(values.reduce((sum,value)=>sum+value,0))}</strong></header>
    <div className="atdl-trend-chart" role="img" aria-label="Daily covered USD trend"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="atdlTrendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#16a56c" stopOpacity=".35"/><stop offset="1" stopColor="#16a56c" stopOpacity=".03"/></linearGradient></defs><path className="atdl-trend-grid" d="M0 20H100M0 40H100M0 60H100M0 80H100"/><polygon points={area} fill="url(#atdlTrendFill)"/><polyline points={points} fill="none" stroke="#087f55" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/></svg></div>
    <div className="atdl-trend-days">{rows.filter((_,index)=>index===0||index===rows.length-1||index===Math.floor(rows.length/2)).map(row=><button type="button" key={row.id} onClick={()=>onSelect(row.orderDate??'')}>{row.orderDate}</button>)}</div>
  </section>;
}

function AtdlBrokerChart({rows,onSelect}:{rows:AtdlRow[];onSelect:(broker:string)=>void}){
  const top=rows.slice(0,5),max=Math.max(...top.map(row=>row.coveredUsd??0),1),total=top.reduce((sum,row)=>sum+(row.coveredUsd??0),0);
  return <section className="atdl-viz-card"><header><div><span>CONCENTRATION</span><h2>Broker contribution</h2></div></header><div className="atdl-ranked-bars">{top.map(row=><button type="button" key={row.id} onClick={()=>onSelect(row.broker??'')}><span>{row.broker||'Not supplied'}</span><i><b style={{width:`${percent(row.coveredUsd??0,max)}%`}}/></i><strong>{percent(row.coveredUsd??0,total).toFixed(1)}%</strong></button>)}</div></section>;
}

export function AtdlAnalysisPage() {
  const {user}=useAuth();
  const revealAccounts=true;
  const stateKey=`efg-et:atdl:${user?.id??'anonymous'}`;
  const [draft,setDraft]=usePersistentState<AtdlFilters>(`${stateKey}:draft`,defaults),[applied,setApplied]=usePersistentState<AtdlFilters>(`${stateKey}:applied`,defaults);
  const [tab,setTab]=usePersistentState<AtdlTab>(`${stateKey}:tab`,'details'),[page,setPage]=usePersistentState(`${stateKey}:page`,1),[sortKey,setSortKey]=usePersistentState(`${stateKey}:sort-key`,'orderDate'),[sortDirection,setSortDirection]=usePersistentState<'asc'|'desc'>(`${stateKey}:sort-direction`,'desc');
  const [refresh,setRefresh]=useState(0),[selected,setSelected]=useState<Set<string>>(new Set());
  const [hidden,setHidden]=useState<string[]>([]),[excluded,setExcluded]=useState<string[]>([]),[scope,setScope]=useState('current');
  const [formError,setFormError]=useState(''),[exportError,setExportError]=useState(''),[exporting,setExporting]=useState(false);
  useInstantFilters(draft,value=>{
   if(JSON.stringify(value)===JSON.stringify(applied))return;
   const days=(Date.parse(value.toDate)-Date.parse(value.fromDate))/86400000+1;
   if(!Number.isFinite(days)||days<1||days>366){setFormError('Choose an inclusive range of 1–366 days.');return;}
   setFormError('');setApplied(value);setPage(1);setSelected(new Set());setExportError('');
  },500);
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
  function drill(key:'broker'|'fromDate',value:string){const next={...applied,[key]:value,...(key==='fromDate'?{toDate:value}:{brokerGroup:''})};setDraft(next);setApplied(next);switchTab('details');}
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
    <div className="atdl-split">
      <form className="atdl-filters" onSubmit={apply}>
      <div className="atdl-filter-main">
        <label>From date<input type="date" value={draft.fromDate} onChange={e=>setDraft({...draft,fromDate:e.target.value})} required/></label>
        <label>To date<input type="date" value={draft.toDate} onChange={e=>setDraft({...draft,toDate:e.target.value})} required/></label>
        <label className="atdl-search">Search matching results<SearchField label="Search ATDL results" value={draft.search} onChange={search=>setDraft({...draft,search})} placeholder="Broker, Bloomberg, ISIN, market…"/></label>
        <label>Direction<PortalSelect aria-label="ATDL direction" disabled={!report?.directionConfigured} value={draft.side} onChange={e=>setDraft({...draft,side:e.target.value})}><option value="">All directions</option><option>Buy</option><option>Sell</option><option>Short sell</option></PortalSelect></label>
        <BrokerGroupSelect value={draft.brokerGroup??''} onChange={brokerGroup=>setDraft({...draft,brokerGroup,broker:brokerGroup?'':draft.broker})}/>
        <span className="instant-search-hint">Updates automatically</span>
        <button className="btn btn--secondary" type="button" onClick={()=>{const next=defaults();setDraft(next);setApplied(next);setFormError('');resetPage();}}>Clear filters</button>
      </div>
      <details className="atdl-more-filters"><summary>Refine execution analysis</summary><div>
        {(['broker','market','currency','isin','bloomberg','codeType','accessCode','tradingCode','minUsd','maxUsd'] as const).map(key=><label key={key}>{key==='minUsd'?'Minimum USD / detail group':key==='maxUsd'?'Maximum USD / detail group':labels[key]}
          <input value={draft[key]} disabled={['accessCode','tradingCode'].includes(key)&&!canRevealAccounts} type={key==='minUsd'||key==='maxUsd'?'number':'text'} min={key==='minUsd'||key==='maxUsd'?0:undefined} step="any" onChange={e=>setDraft({...draft,[key]:e.target.value,...(key==='broker'?{brokerGroup:''}:{})})}/></label>)}
        <label>Bloomberg mapping<PortalSelect aria-label="Filter by Bloomberg mapping" value={draft.mapping} onChange={e=>setDraft({...draft,mapping:e.target.value})}><option value="">All mappings</option><option value="matched">Matched</option><option value="missing">Missing</option><option value="ambiguous">Ambiguous</option></PortalSelect></label>
        <label>USD conversion<PortalSelect aria-label="Filter by USD conversion" value={draft.conversion} onChange={e=>setDraft({...draft,conversion:e.target.value})}><option value="">All conversions</option><option value="converted">Converted</option><option value="missing-rate">Missing rate</option><option value="stale-rate">Stale rate</option></PortalSelect></label>
      </div></details>
      <small>Source fields use exact matches. Bloomberg and search use partial matches across the matching dataset. Account-code search requires reveal permission.</small>
    <FilterDraftNotice draft={draft} applied={applied}/>
    </form><div style={{minWidth:0}}>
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
      <section className="atdl-kpis" aria-label="All matching ATDL results">
        {[['Covered USD',usd(report.summary.coveredUsd),'Across all matching executions'],['Executed orders',formatNumber(report.summary.orderCount),`${formatNumber(report.summary.executionCount)} execution rows`],['Conversion coverage',report.insights?.conversionCoverage==null?'Unavailable':`${report.insights.conversionCoverage.toFixed(1)}%`,report.summary.unconverted?`${report.summary.unconverted} groups need attention`:'All groups converted'],['Mapping exceptions',formatNumber(report.summary.unmapped),report.summary.unmapped?'Review unresolved Bloomberg mappings':'All mappings resolved']].map(([label,value,hint],index)=><article className={index===3&&report.summary.unmapped?'is-alert':''} key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>)}
      </section>
      <div className="atdl-viz-primary"><AtdlTrend rows={report.daily} onSelect={date=>drill('fromDate',date)}/><AtdlBrokerChart rows={report.topBrokers} onSelect={broker=>drill('broker',broker)}/></div>
      <div className="atdl-viz-secondary">
        <section className="atdl-viz-card"><header><div><span>ORDER FLOW</span><h2>Execution direction</h2></div></header><div className="atdl-direction"><div className="atdl-direction-ring" style={{'--buy':`${percent(report.summary.buyQuantity??0,report.summary.quantity)}%`,'--sell':`${percent((report.summary.buyQuantity??0)+(report.summary.sellQuantity??0),report.summary.quantity)}%`} as React.CSSProperties}><strong>{formatNumber(report.summary.quantity)}</strong><span>quantity</span></div><div>{[['Buy',report.summary.buyQuantity],['Sell',report.summary.sellQuantity],['Short sell',report.summary.shortSellQuantity]].map(([label,value],index)=><p key={String(label)}><i data-tone={index}/><span>{label}</span><strong>{value==null?'—':formatNumber(Number(value))}</strong><small>{value==null?'':`${percent(Number(value),report.summary.quantity).toFixed(1)}%`}</small></p>)}</div></div></section>
        <section className="atdl-viz-card atdl-quality"><header><div><span>REFERENCE HEALTH</span><h2>Data quality</h2></div><Badge tone={report.reference.stale?'warn':'good'}>{report.reference.stale?'Needs attention':'Up to date'}</Badge></header><div className="atdl-quality-current"><strong>Reference snapshot</strong><span>{report.reference.fetchedAtUtc?new Date(report.reference.fetchedAtUtc).toLocaleString():'Unavailable'}</span></div><button type="button" onClick={()=>{const next={...applied,mapping:'missing'};setDraft(next);setApplied(next);switchTab('details');}}><span>Missing Bloomberg mapping</span><strong>{formatNumber(report.summary.unmapped)}</strong><b>›</b></button><button type="button" onClick={()=>{const next={...applied,conversion:'missing-rate'};setDraft(next);setApplied(next);switchTab('details');}}><span>Missing currency rates</span><strong>{formatNumber(report.summary.unconverted)}</strong><b>›</b></button><button type="button" onClick={()=>{const next={...applied,conversion:'stale-rate'};setDraft(next);setApplied(next);switchTab('details');}}><span>Stale conversion rates</span><strong>Review</strong><b>›</b></button></section>
        <section className="atdl-viz-card"><header><div><span>RANKING</span><h2>Top securities</h2></div></header><div className="atdl-securities">{(report.topSecurities??[]).slice(0,5).map((row,index)=><button type="button" key={row.id} onClick={()=>{const next={...applied,isin:row.isin??'',market:row.market??''};setDraft(next);setApplied(next);switchTab('details');}}><em>{index+1}</em><span><strong>{row.bloomberg||row.isin||'Unmapped'}</strong><small>{row.market||'Unknown market'}</small></span><i><b style={{width:`${percent(row.coveredUsd??0,Math.max(...(report.topSecurities??[]).map(item=>item.coveredUsd??0),1))}%`}}/></i><strong>{usd(row.coveredUsd)}</strong></button>)}</div></section>
      </div>
      <section className="atdl-local" aria-label="Local currency totals"><b>Local executed value</b><span>{local(report.summary.localTotals)}</span></section>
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
        <DataTable columns={columns} rows={report.data} remoteRows={{key:[params,query.dataUpdatedAt],load:signal=>fullResults(50,page=>fetchAtdlReport({...params,page},signal))}} getRowId={row=>row.id} caption="ATDL matching results" selectable selectedIds={selected} onToggleSelect={id=>setSelected(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next;})} sorting={{key:sortKey,direction:sortDirection}} onSortChange={(key,direction)=>{setSortKey(key);setSortDirection(direction);resetPage();}}/>
        <nav className="atdl-pagination" aria-label="ATDL pagination"><span>{formatNumber(report.totalCount)} matching rows · {selected.size} selected</span><button className="btn btn--ghost" disabled={!report.data.length} onClick={()=>setSelected(new Set(report.data.map(row=>row.id)))}>Select page</button><button className="btn btn--ghost" disabled={!selected.size} onClick={()=>setSelected(new Set())}>Clear selection</button><button className="btn btn--secondary" disabled={page<=1||query.isFetching} onClick={()=>{setPage(value=>value-1);setSelected(new Set());}}>Previous</button><span>{page} / {Math.max(1,Math.ceil(report.totalCount/50))}</span><button className="btn btn--secondary" disabled={page*50>=report.totalCount||query.isFetching} onClick={()=>{setPage(value=>value+1);setSelected(new Set());}}>Next</button></nav>
      </section>
    </>}
    </div></div>
    <p className="atdl-basis">Source: pti.Orders + pti.Executions · Amount = Σ(LastShares × execution Price). Only executed orders are included. Quantities span securities; local values stay separated by currency. USD uses latest cached rates, not historical trade-date FX. Direction: OrderSideID 1 = Buy, 2 = Sell, other values = Short sell. Unknown directions from custom mappings are not treated as zero. Client names appear only when both account codes consistently identify one client in the verified market. Unresolved account pairs are not labelled as end-client identities. Net quantity is execution activity, not holdings or profit.</p>
  </div>;
}
