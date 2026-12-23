import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import {TradeAnalysisLenses,TradeAnalysisQuality} from '../components/TradeAnalysisLenses';
import {ordersRangeSupported,type FlowLens} from '../lib/tradeAnalysisLenses';
import {ActionIcon} from '../components/ActionIcon';
import {analysisCsv} from '../lib/clientAnalysisExport';
import { DataFreshness } from "../components/DataFreshness";
import { ActiveFilterSummary } from "../components/OperationsWorkspace";
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAnalysis } from '../api/screens/analysis';
import { queryKeys } from '../api/queryKeys';
import { useScreenQuery, STALE_TIME } from '../lib/useScreenQuery';
import { ErrorBanner } from '../components/ErrorBanner';
import { EmptyState } from '../components/EmptyState';
import { LoadingSkeleton } from '../components/LoadingSkeleton';
import { Tabs } from '../components/Tabs';
import { formatCurrency, formatDecimal, formatUsdCompact, downloadCsv } from '../lib/format';
import type { AnalysisQueryParams, TurnoverMatrixRow, AnalysisBaseRow } from '../api/types';
import { DataTable, type ColumnDef } from '../components/DataTable';
import './AnalysisWorkspace.css';
import {usePersistentState} from '../lib/usePersistentState';
import {BrokerGroupSelect} from '../components/BrokerGroupSelect';

const MARKETS = [{id:1,code:'EGX',name:'EGX',color:'#1bb1b3'},{id:3,code:'ADX',name:'ADX',color:'#387ee5'},{id:4,code:'DFM',name:'DFM',color:'#9b82ed'},{id:9,code:'NASDAQ',name:'Nasdaq',color:'#75b9f7'},{id:14,code:'KSA',name:'Saudi',color:'#e9ae4e'},{id:7,code:'KWT',name:'KSE',color:'#a5cca6'},{id:11,code:'QSE',name:'Qatar',color:'#c474ce'},{id:10,code:'OMAN',name:'Oman',color:'#9eaab2'}];
const marketName=(code:string)=>MARKETS.find(m=>m.code===code)?.name??code;
const color=(code:string)=>MARKETS.find(m=>m.code===code)?.color??'#95a4b8';
const TABS=[{key:'broker-flow',label:'Overview'},{key:'brokers',label:'Brokers'},{key:'advisers',label:'Advisers'},{key:'clients',label:'Client accounts'},{key:'securities',label:'Securities'},{key:'markets',label:'Markets'},{key:'currencies',label:'Currencies'},{key:'turnover',label:'Consolidated turnover'},{key:'time',label:'Time trends'},{key:'quality',label:'Data quality'}];
const FLOW_LENSES:FlowLens[]=['brokers','advisers','clients','securities','markets','currencies'];
const today=()=>new Date().toISOString().slice(0,10);
interface Filters { source:'today'|'historical';fromDate:string;toDate:string;marketId:string;broker:string;brokerGroup:string;side:''|'buy'|'sell';security:string }
const defaults=():Filters=>({source:'today',fromDate:today(),toDate:today(),marketId:'',broker:'',brokerGroup:'',side:'',security:''});
function paramsFor(f:Filters):AnalysisQueryParams { return {source:f.source,fromDate:f.source==='historical'?f.fromDate:undefined,toDate:f.source==='historical'?f.toDate:undefined,marketId:f.marketId||undefined,ibOrClientList:f.brokerGroup||f.broker||undefined,side:f.side||undefined,securitySearch:f.security||undefined}; }
function pivot(rows:TurnoverMatrixRow[],markets:string[]) {
 const groups=new Map<string,Record<string,number>>();
 const totals:Record<string,number>=Object.fromEntries(markets.map(m=>[m,0]));
 for(const row of rows){ if(!markets.includes(row.market))continue;const values=groups.get(row.clientListGroup)??{};values[row.market]=(values[row.market]??0)+row.totalTurnover;groups.set(row.clientListGroup,values);totals[row.market]+=row.totalTurnover; }
 return {rows:[...groups].map(([broker,values])=>({broker,values,total:markets.reduce((sum,m)=>sum+(values[m]??0),0)})).sort((a,b)=>b.total-a.total||a.broker.localeCompare(b.broker)),totals};
}
export function AnalysisPage(){
 const [draft,setDraft]=usePersistentState<Filters>('efg-et:trade-analysis:draft',defaults),[applied,setApplied]=usePersistentState<Filters>('efg-et:trade-analysis:applied',defaults);
 const [filtersOpen,setFiltersOpen]=useState(false),[activeTab,setActiveTab]=usePersistentState('efg-et:trade-analysis:tab','broker-flow'),[usdRequested,setUsdRequested]=usePersistentState('efg-et:trade-analysis:usd',true);
 const [selection,setSelection]=useState<{broker:string;market:string}|null>(null);
 useInstantFilters(draft,value=>{if(JSON.stringify(value)===JSON.stringify(applied))return;const days=(Date.parse(value.toDate)-Date.parse(value.fromDate))/86400000+1;if(value.source==='historical'&&(!Number.isFinite(days)||days<1||days>366))return;setApplied(value);setSelection(null);},500);
 const filterChips=([{key:'marketId',label:`Market: ${MARKETS.find(m=>String(m.id)===applied.marketId)?.name??applied.marketId}`},{key:'broker',label:`Broker: ${applied.broker}`},{key:'brokerGroup',label:`Broker group: ${applied.brokerGroup}`},{key:'side',label:`Side: ${applied.side}`},{key:'security',label:`Bloomberg: ${applied.security}`} ] as const).filter(item=>Boolean(applied[item.key]));
 const params=useMemo(()=>paramsFor(applied),[applied]);
 const query=useScreenQuery({queryKey:queryKeys.analysis(params),queryFn:signal=>fetchAnalysis(params,signal),staleTime:STALE_TIME.reporting,screenKey:'analysis'});
 const bundle=query.data?.data[0];
 const usdAvailable=bundle?.usdAvailable!==false;
 const useUsd=usdRequested&&usdAvailable;
 const markets=useMemo(()=>{
  const codes=new Set(bundle?.turnoverMatrixLocal.map(r=>r.market)??[]);
  return [...codes].sort((a,b)=>{const ai=MARKETS.findIndex(m=>m.code===a),bi=MARKETS.findIndex(m=>m.code===b);return (ai<0?99:ai)-(bi<0?99:bi)||a.localeCompare(b);});
 },[bundle]);
 const usd=useMemo(()=>pivot(bundle?.turnoverMatrixUsd??[],markets),[bundle,markets]);
 const local=useMemo(()=>{const value=pivot(bundle?.turnoverMatrixLocal??[],markets);value.rows.sort((a,b)=>a.broker.localeCompare(b.broker));return value;},[bundle,markets]);
 const matrix=useUsd?usd:local;
 const total=markets.reduce((sum,m)=>sum+(usd.totals[m]??0),0);
 const buy=bundle?.turnoverMatrixUsd.reduce((sum,r)=>sum+r.buyTurnover,0)??0;
 const sell=bundle?.turnoverMatrixUsd.reduce((sum,r)=>sum+r.sellTurnover,0)??0;
 const top3=usd.rows.slice(0,3).reduce((sum,r)=>sum+r.total,0);
 const share=(value:number)=>total>0?`${(value/total*100).toFixed(1)}%`:'—';
 const contributions=selection?bundle?.base.filter(row=>row.broker===selection.broker&&row.marketName===selection.market)??[]:[];
 const [visibleContributions,setVisibleContributions]=useState(100);
 function inspect(broker:string,market:string){setSelection({broker,market});setVisibleContributions(100);}
 function exportClientFlow(){if(!bundle)return;const rows=bundle.base.map(row=>({'Broker code':row.rawB2BrokerCode,'International broker':row.internationalBrokerName,'Adviser':row.adviserName,'Account code':row.accountCode,'End client':row.clientName,'Bloomberg':row.bloomberg,'Market':row.marketName,'Side':row.direction,'Quantity':row.quantity,'Local amount':row.totalAmountLocalCurrency,'Currency':row.currencyCode,'USD amount':row.totalAmountUSD}));downloadCsv(`dma-client-flow-${applied.source}.csv`,analysisCsv(rows,['Broker code','International broker','Adviser','Account code','End client','Bloomberg','Market','Side','Quantity','Local amount','Currency','USD amount']));}
 function exportMatrix(){
  if(!bundle)return;const headers=['Broker',...markets.map(m=>useUsd?`${marketName(m)} USD`:`${marketName(m)} ${bundle.turnoverMatrixLocal.find(r=>r.market===m)?.currency??''}`),...(useUsd?['Total USD','Share']:[])];
  const values=[headers,...matrix.rows.map(row=>[row.broker,...markets.map(m=>row.values[m]??0),...(useUsd?[row.total,share(row.total)]:[])])];
  const csv=values.map(row=>row.map(value=>{const text=String(value);return `"${(/^[=+@-]/.test(text)?"'":'')+text.replace(/"/g,'""')}"`;}).join(',')).join('\r\n');downloadCsv(`dma-trade-analysis-${applied.source}-${useUsd?'usd':'local'}.csv`,csv);
 }
 let sweep=0;const gradient=markets.filter(m=>(usd.totals[m]??0)>0).map(m=>{const start=sweep;sweep+=(usd.totals[m]/Math.max(total,1))*100;return `${color(m)} ${start}% ${sweep}%`;}).join(',');
 type MatrixDisplayRow={broker:string;values:Record<string,number>;total:number;isTotal?:boolean};
 const matrixRows:MatrixDisplayRow[]=[...matrix.rows,{broker:'Total',values:matrix.totals,total,isTotal:true}];
 const matrixColumns:ColumnDef<MatrixDisplayRow>[]=[
  {key:'broker',label:'Broker',render:row=><strong>{row.broker}</strong>},
  ...markets.map((market):ColumnDef<MatrixDisplayRow>=>({key:`market-${market}`,label:`${marketName(market)}${!useUsd?` · ${bundle?.turnoverMatrixLocal.find(row=>row.market===market)?.currency??''}`:''}`,render:row=>{const value=row.values[market]??0;if(row.isTotal)return useUsd?formatUsdCompact(value):formatDecimal(value);return value?<button type="button" title="Inspect contributing executed flow" style={{background:`rgba(56,126,229,${(matrix.totals[market]>0?value/matrix.totals[market]:0)*.3})`}} onClick={()=>inspect(row.broker,market)}>{useUsd?formatUsdCompact(value):formatDecimal(value)}</button>:'—';},align:'right'})),
  ...(useUsd?[{key:'total',label:'Total USD',render:(row:MatrixDisplayRow)=><strong>{formatUsdCompact(row.total)}</strong>,align:'right' as const},{key:'share',label:'Share',render:(row:MatrixDisplayRow)=>row.isTotal?(total>0?'100.0%':'—'):share(row.total),align:'right' as const}]:[])
 ];
 const contributionColumns:ColumnDef<AnalysisBaseRow>[]=[
  {key:'broker',label:'Broker code',render:row=>row.rawB2BrokerCode,sortAccessor:row=>row.rawB2BrokerCode},
  {key:'client',label:'End client',render:row=>row.clientName||'—',sortAccessor:row=>row.clientName??''},
  {key:'ib',label:'International broker',render:row=>row.internationalBrokerName||'—',sortAccessor:row=>row.internationalBrokerName??''},
  {key:'adviser',label:'Adviser',render:row=>row.adviserName||'—',sortAccessor:row=>row.adviserName??''},
  {key:'bloomberg',label:'Bloomberg',render:row=>row.bloomberg||'—',sortAccessor:row=>row.bloomberg??''},
  {key:'side',label:'Side',render:row=>row.direction,sortAccessor:row=>row.direction},
  {key:'quantity',label:'Quantity',render:row=>formatDecimal(row.quantity),sortAccessor:row=>row.quantity,align:'right'},
  {key:'value',label:'Executed value',render:row=>useUsd?formatCurrency(row.totalAmountUSD):`${formatDecimal(row.totalAmountLocalCurrency)} ${row.currencyCode}`,sortAccessor:row=>useUsd?row.totalAmountUSD??0:row.totalAmountLocalCurrency,align:'right'},
  {key:'inspect',label:'Investigate',render:row=>{const p=new URLSearchParams({source:applied.source,marketId:String(row.marketId),orderSideId:row.direction==='Sell'?'2':'1',securityId:String(row.securityId),b2bBrokerId:String(row.b2bBrokerId)});if(row.accountCode){p.set('account',row.accountCode);p.set('accountMode','in');}if(applied.source==='historical'){p.set('fromUtc',`${applied.fromDate}T00:00:00Z`);p.set('toUtc',new Date(Date.parse(`${applied.toDate}T00:00:00Z`)+86400000).toISOString());}return ordersRangeSupported(applied.source,applied.fromDate,applied.toDate)?<Link to={`/orders?${p}`}>View matching orders ↗</Link>:<span>Narrow archive range to 31 days for Orders</span>;}}
 ];
 return <div className="trade-analysis ta-workspace">
  <header className="ta-workspace-header"><div><h1>DMA Trade Analysis</h1><p>Executed turnover · broker concentration · market exposure</p></div><div><DataFreshness screenTitle="DMA Trade Analysis" updatedAtUtc={query.data?.lastUpdatedUtc} fetching={query.isRefreshing} error={query.isError}/><button className="btn btn--secondary" type="button" disabled={query.isRefreshing} onClick={query.refresh}><ActionIcon name="refresh"/>{query.isRefreshing?'Refreshing…':'Refresh'}</button><details className="et-analysis-export"><summary className="btn btn--secondary"><ActionIcon name="download"/>Export results</summary><div><small>Complete matching report, within the reporting API limit. No page-only export.</small><button className="btn btn--secondary" type="button" disabled={!bundle} onClick={exportMatrix}>Export turnover matrix</button><button className="btn btn--secondary" type="button" disabled={!bundle?.base.length} onClick={exportClientFlow}>Export client flow</button></div></details></div></header>
  <div className="et-report-sources" aria-label="Analysis sources"><Link to="/analysis" aria-current="page">DMA Trade Analysis</Link><Link to="/broker-client-analysis">Broker & Client</Link><Link to="/atdl-analysis">ATDL Trade Analysis</Link><small>Separate sources · totals are not added together</small></div>
  <form className="ta-workspace-filters" onSubmit={e=>{e.preventDefault();setApplied({...draft});setSelection(null);}}>
   <div className="et-analysis-primary">
    <label>Source<PortalSelect value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value as Filters['source']})}><option value="today">Today · Live</option><option value="historical">Historical</option></PortalSelect></label>
    {draft.source==='historical'&&<><label>From · UTC<input type="date" value={draft.fromDate} onChange={e=>setDraft({...draft,fromDate:e.target.value})}/></label><label>To · UTC<input type="date" value={draft.toDate} onChange={e=>setDraft({...draft,toDate:e.target.value})}/></label></>}
    <label>Market<PortalSelect value={draft.marketId} onChange={e=>setDraft({...draft,marketId:e.target.value})}><option value="">All entitled markets</option>{MARKETS.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</PortalSelect></label>
    <label>Broker / client list<input value={draft.broker} onChange={e=>setDraft({...draft,broker:e.target.value,brokerGroup:''})} placeholder="Code, international broker or adviser"/></label>
    <BrokerGroupSelect value={draft.brokerGroup??''} onChange={brokerGroup=>setDraft({...draft,brokerGroup,broker:brokerGroup?'':draft.broker})}/>
    <button type="button" className="btn btn--secondary" aria-expanded={filtersOpen} aria-controls="ta-filter-fields" onClick={()=>setFiltersOpen(open=>!open)}><ActionIcon name="filter"/>More filters{(applied.side||applied.security)?' · Active':''}</button>
    <span className="instant-search-hint">Updates automatically</span><button className="btn btn--ghost" type="button" onClick={()=>{const next=defaults();setDraft(next);setApplied(next);setSelection(null);}}>Reset</button>
   </div>
   <div className="et-advanced-filters" id="ta-filter-fields" hidden={!filtersOpen}>
    <label>Side<PortalSelect value={draft.side} onChange={e=>setDraft({...draft,side:e.target.value as Filters['side']})}><option value="">Both</option><option value="buy">Buy</option><option value="sell">Sell</option></PortalSelect></label>
    <label>Bloomberg<input value={draft.security} onChange={e=>setDraft({...draft,security:e.target.value})} placeholder="Bloomberg code"/></label>
   </div>
   {JSON.stringify(draft)!==JSON.stringify(applied)&&<span className="et-draft-note" role="status">Changes not applied · select Apply</span>}
  </form>
  <ActiveFilterSummary filters={filterChips.map(item=>item.label)} onRemove={index=>{const key=filterChips[index].key;setApplied(current=>({...current,[key]:''}));setDraft(current=>({...current,[key]:''}));setSelection(null);}} onReset={()=>{const next=defaults();setDraft(next);setApplied(next);setSelection(null);}}/>
  <p className="ta-basis">Gross executed value · buys + sells · {applied.source==='today'?'Today (UTC)':'Historical (UTC)'}{applied.source==='historical'?` · ${applied.fromDate} – ${applied.toDate}`:''} · {usdAvailable?'USD equivalent':'Local currency view'}{bundle?.fxBasis==='demo'?' · Demo data':bundle?.fxBasis==='sql-query'?' · USD supplied by the SQL query':''}</p>
  {query.isError&&<ErrorBanner message={query.error instanceof Error?query.error.message:'Trade analysis unavailable.'} onRetry={query.refresh}/>}
  {query.isPending&&<LoadingSkeleton variant="block"/>}
  {bundle&&!usdAvailable&&<ErrorBanner message="USD values are unavailable for part of this selection. USD totals and concentration are hidden; local-currency turnover remains available."/>}
  {bundle&&<div role="tabpanel" id={`tabpanel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
   <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab}/>
   <section className="ta-workspace-kpis" aria-label="Executed turnover summary">
    <article className="ta-turnover-hero"><span>Executed turnover · USD</span><strong>{usdAvailable?formatUsdCompact(total):'—'}</strong><small>Buy {usdAvailable?formatUsdCompact(buy):'—'} · Sell {usdAvailable?formatUsdCompact(sell):'—'}</small>{usdAvailable&&total>0&&<div className="ta-side-bar"><span style={{width:`${buy/total*100}%`}}>Buy {share(buy)}</span><span style={{width:`${sell/total*100}%`}}>Sell {share(sell)}</span></div>}</article>
    <article><span>Largest broker</span><strong>{usdAvailable?usd.rows[0]?.broker??'—':'—'}</strong><small>{usdAvailable&&usd.rows[0]?`${formatUsdCompact(usd.rows[0].total)} · ${share(usd.rows[0].total)} of flow`:usdAvailable?'No executed turnover':'USD conversion required'}</small></article>
    <article><span>Active brokers</span><strong>{bundle.overview.activeBrokers}</strong><small>Across {markets.length} markets</small></article>
    <article><span>Top 3 share</span><strong>{usdAvailable?share(top3):'—'}</strong><small>Broker concentration</small></article>
   </section>
   {activeTab==='broker-flow'&&<>
    <div className="ta-visual-grid"><section className="ta-workspace-panel"><h2>Broker turnover by market</h2><p>Executed value · USD equivalent · select a segment to inspect</p>{usdAvailable&&total>0?<><div className="ta-horizontal-bars">{usd.rows.map(row=><div className="ta-horizontal-row" key={row.broker}><span>{row.broker}</span><div className="ta-bar-track"><div className="ta-bar-stack" style={{width:`${row.total/Math.max(usd.rows[0]?.total??0,1)*100}%`}}>{markets.filter(m=>row.values[m]>0).map(m=><button key={m} type="button" aria-label={`${row.broker}, ${marketName(m)}, ${formatCurrency(row.values[m])}`} title={`${marketName(m)} · ${formatCurrency(row.values[m])}`} style={{width:`${row.values[m]/row.total*100}%`,background:color(m)}} onClick={()=>inspect(row.broker,m)}/>)}</div></div><b>{formatUsdCompact(row.total)}</b></div>)}</div><div className="ta-market-legend">{markets.map(m=><span key={m}><i style={{background:color(m)}}/>{marketName(m)}</span>)}</div></>:<EmptyState message={usdAvailable?'No executed turnover in this selection.':'USD conversion is required for cross-market charts.'}/>}</section>
    <section className="ta-workspace-panel"><h2>Market concentration</h2>{usdAvailable&&total>0?<><div className="ta-concentration"><div className="ta-donut" role="img" aria-label={`Executed turnover ${formatCurrency(total)}; market shares listed alongside`} style={{background:`conic-gradient(${gradient})`}}><div><strong>{formatUsdCompact(total)}</strong><small>Total executed value</small></div></div><ul>{markets.map(m=><li key={m}><i style={{background:color(m)}}/><span>{marketName(m)}</span><strong>{formatUsdCompact(usd.totals[m])}</strong><small>{share(usd.totals[m])}</small></li>)}</ul></div><p>Share of selected executed turnover</p></>:<EmptyState message="No comparable USD concentration available."/>}</section></div>
    <section className="ta-workspace-panel"><h2>Top broker per market</h2><div className="ta-top-market-grid">{markets.map(m=>{const best=(usdAvailable?usd:local).rows.filter(row=>(row.values[m]??0)>0).sort((a,b)=>b.values[m]-a.values[m])[0];return <button type="button" key={m} disabled={!best} onClick={()=>best&&inspect(best.broker,m)}><span><i style={{background:color(m)}}/>{marketName(m)}</span><strong>{best?.broker??'—'}</strong><small>{best?(usdAvailable?formatUsdCompact(best.values[m]):`${formatDecimal(best.values[m])} ${bundle.turnoverMatrixLocal.find(row=>row.market===m)?.currency??''}`):'No trades'}</small></button>;})}</div></section>
   </>}
   {(activeTab==='broker-flow'||activeTab==='turnover')&&<section className="ta-workspace-panel"><header className="ta-matrix-heading"><h2>Consolidated turnover</h2><div role="group" aria-label="Turnover currency"><button type="button" className={useUsd?'is-active':''} disabled={!usdAvailable} onClick={()=>setUsdRequested(true)}>USD equivalent</button><button type="button" className={!useUsd?'is-active':''} onClick={()=>setUsdRequested(false)}>Local currency</button></div></header>
   {!useUsd&&<p>Each market column keeps its own currency. Cross-currency totals and shares are omitted.</p>}
   {matrix.rows.length?<DataTable caption="Executed turnover by broker and market" columns={matrixColumns} rows={matrixRows} getRowId={row=>row.isTotal?'__total':row.broker}/>:<EmptyState message="No executed turnover for the selected filters."/>}
   </section>}
   {FLOW_LENSES.includes(activeTab as FlowLens)&&<TradeAnalysisLenses key={activeTab+JSON.stringify(applied)} bundle={bundle} lens={activeTab as FlowLens} source={applied.source} fromDate={applied.fromDate} toDate={applied.toDate}/>}
   {activeTab==='quality'&&<TradeAnalysisQuality bundle={bundle}/>}
   {activeTab==='time'&&<section className="ta-workspace-panel"><h2>Time trends & execution quality</h2><p>The current DMA flow dataset is grouped across the selected period. It does not expose the dated rows or order denominators required for these measures. No trend or execution-quality ratio is inferred from turnover.</p><div className="et-analysis-explainer"><article><h3>Dated flow</h3><p>Hourly/daily flow and equal-period comparisons require a dated reporting endpoint and agreed market-session calendar.</p><Link to="/broker-client-analysis/historical">Explore dated client history →</Link></article><article><h3>Order execution</h3><p>Orders provides ordered/executed quantities and completion counts across matching orders. An execution-only report cannot provide rejection or fill-rate denominators.</p><Link to="/orders">Open DMA Orders →</Link></article><article><h3>Measured latency</h3><p>Performance preserves Average latency breakdown and matched-message samples. Latency cannot be calculated from trade aggregates.</p><Link to="/performance">Open DMA Performance →</Link></article></div></section>}
   {selection&&<section className="ta-workspace-panel ta-contribution-panel" aria-label="Contributing executed flow"><header><h2>{selection.broker} · {marketName(selection.market)}</h2><button type="button" className="btn btn--ghost" onClick={()=>setSelection(null)}>Close</button></header><p>Grouped executed flow, not individual fills. Matching-order links preserve broker, security, side, market, and the selected date range.</p><DataTable caption="Contributing executed flow" columns={contributionColumns} filterRows={contributions} rows={contributions.slice(0,visibleContributions)} getRowId={row=>`${row.rawB2BrokerCode}:${row.marketId}:${row.securityId}:${row.accountCode??''}:${contributions.indexOf(row)}`} showBrokerParents={false}/>{contributions.length>visibleContributions&&<button type="button" className="btn btn--secondary" onClick={()=>setVisibleContributions(count=>count+100)}>Show 100 more</button>}{!contributions.length&&<EmptyState message="No contributing rows returned."/>}</section>}
   <details className="ta-workspace-panel"><summary>Broker grouping applied</summary><p>Many raw broker codes may form one client-list group.</p><div className="ta-grouping-grid">{bundle.brokerGrouping.map(group=><div key={group.groupLabel}><strong>{group.groupLabel}</strong><span>{group.rawCodes.join(', ')}</span></div>)}</div></details>
  </div>}
 </div>;
}
