import {fullResults} from '../lib/fullResults';
import {useAccountCodeBatches} from '../lib/accountCodeBatches';
import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import { DataFreshness } from "../components/DataFreshness";
import { ActiveFilterSummary } from "../components/OperationsWorkspace";
import { describeActiveFilters } from "../lib/filterSummary";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { exportAccountCodes, fetchAccountCodeCoverage, fetchAccountCodesReference, searchAccountCodes } from "../api/screens/accountCodes";
import { queryKeys } from "../api/queryKeys";
import type { AccountCodeMatchMode, AccountCodeResultRow, AccountCodeCoverageIssueRow, AccountCodesSearchRequest, AccountCodeResultStatus } from "../api/types";
import { Badge } from "../components/Badge";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { downloadEnrichedAccountCodeWorkbook, loadAccountCodeFile, selectUploadedCodes, type UploadedCodeTable } from "../lib/accountCodeWorkbook";
import { downloadCsv } from "../lib/format";
import "./OperationsSuite.css";
import "./AccountCodesPage.css";
const PAGE_SIZE = 100;
export function AccountCodesPage() {
 const [params, setParams] = useSearchParams();
 const [tab, setTab] = useState(params.get('tab') === 'coverage' ? 'coverage' : 'reconcile');
 const [searchKind, setSearchKind] = useState<'codes' | 'client'>(params.has('clientId') || params.get('searchKind') === 'client' ? 'client' : 'codes');
 const [bulkText, setBulkText] = useState('');
 const [clientQuery, setClientQuery] = useState(params.get('clientId') ?? params.get('clientQuery') ?? '');
 const [matchMode, setMatchMode] = useState<AccountCodeMatchMode>('exact');
 const [status, setStatus] = useState<AccountCodeResultStatus>('all');
 const [market, setMarket] = useState('all');
 const [accountCodeTypeId, setAccountCodeTypeId] = useState('');
 const [resultSearch, setResultSearch] = useState('');
 const [filtersOpen, setFiltersOpen] = useState(false);
 const [page, setPage] = useState(1);
 const [uploaded, setUploaded] = useState<UploadedCodeTable | null>(null);
 const [uploadCodeColumn, setUploadCodeColumn] = useState(0);
 const [isReadingFile, setIsReadingFile] = useState(false);
 const [isEnriching, setIsEnriching] = useState(false);
 const [isExporting, setIsExporting] = useState(false);
 const [actionError, setActionError] = useState<string | null>(null);
 const [exportWarnings, setExportWarnings] = useState<string[]>([]);
 const fileInputRef = useRef<HTMLInputElement>(null);
 const parsedCodes = useMemo(() => uploaded ? selectUploadedCodes(uploaded, uploadCodeColumn).codes : bulkText.split(/[\r\n,;\t]+/).map(value => value.trim()).filter(Boolean).slice(0, 2000), [uploaded, uploadCodeColumn, bulkText]);
 const [submitted, setSubmitted] = useState<AccountCodesSearchRequest | null>(() => clientQuery ? { searchKind: 'client', clientQuery, codes: [], matchMode: 'exact', status: 'all', market: 'all', clientState: 'all', resultSearch: '', page: 1, pageSize: PAGE_SIZE } : null);
 const linkedClientId = params.get('clientId');
 const submittedClientId = useRef<string|null>(clientQuery||null);
 useEffect(() => {
  if (!linkedClientId || linkedClientId===submittedClientId.current) return;
  submittedClientId.current=linkedClientId;
  setMatchMode('exact');setStatus('all');setMarket('all');setAccountCodeTypeId('');setResultSearch('');
  setTab('reconcile');setClientQuery(linkedClientId);setSearchKind('client');setPage(1);setSubmitted({searchKind:'client',clientQuery:linkedClientId,codes:[],matchMode:'exact',status:'all',market:'all',clientState:'all',resultSearch:'',page:1,pageSize:PAGE_SIZE});
 }, [linkedClientId]);
 const referenceQuery = useQuery({ queryKey: queryKeys.accountCodesReference(), queryFn: ({signal}) => fetchAccountCodesReference(signal) });
 const reference = referenceQuery.data?.data[0];
 const bulkRequest = submitted?.searchKind === 'codes' ? submitted : null;
 const batch = useAccountCodeBatches(bulkRequest);
 const [showFailed, setShowFailed] = useState(false);
 const request = submitted?.searchKind === 'client' ? { ...submitted, page } : null;
 const resultQuery = useQuery({ queryKey: queryKeys.accountCodes(request ?? {}), queryFn: ({signal}) => searchAccountCodes(request!, signal), enabled: !!request, placeholderData: keepPreviousData });
 const filteredBatchRows = batch.rows.filter(row => {
  const match = status === 'all' || (status === 'missing' ? row.matchStatus === 'Missing' :
    status === 'multiple' ? row.matchStatus === 'Duplicate slot' : row.matchStatus !== 'Missing');
  const needle = resultSearch.trim().toLowerCase();
  return match && (!needle || [row.requestedValue,row.accountCodeValue,row.clientId,row.clientName,row.market,row.accountCodeType]
    .some(value => value?.toLowerCase().includes(needle)));
 });
 const rows = bulkRequest ? (showFailed ? [] : filteredBatchRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)) : resultQuery.data?.data ?? [];
 const totalCount = bulkRequest ? filteredBatchRows.length : resultQuery.data?.totalCount ?? 0;
 const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
 const [coverageClient, setCoverageClient] = useState('');
 const [coverageMarket, setCoverageMarket] = useState('');
 const [coveragePage, setCoveragePage] = useState(1);
 const [coverageFilters, setCoverageFilters] = useState({clientSearch:'',marketId:undefined as number | undefined});
 useInstantFilters({searchKind,clientQuery,codes:parsedCodes,matchMode,status,market,accountCodeTypeId,resultSearch},()=>{
  if(isReadingFile||!(searchKind==='client'?clientQuery.trim():parsedCodes.length)){setSubmitted(null);return;}
  const next=buildRequest();if(!next||JSON.stringify(next)===JSON.stringify(submitted))return;
  setActionError(null);setPage(1);setSubmitted(next);submittedClientId.current=searchKind==='client'?clientQuery.trim():null;
  setParams(searchKind==='client'?{clientId:clientQuery.trim()}:{searchKind:'codes'},{replace:true});
 },500);
 useInstantFilters({clientSearch:coverageClient,marketId:Number(coverageMarket)||undefined},value=>{if(JSON.stringify(value)===JSON.stringify(coverageFilters))return;setCoveragePage(1);setCoverageFilters(value);});
 const coverageRequest = { ...coverageFilters, issue: 'duplicate' as const, page: coveragePage, pageSize: PAGE_SIZE };
 const coverageQuery = useQuery({ queryKey: queryKeys.accountCodeCoverage(coverageRequest), queryFn: ({signal}) => fetchAccountCodeCoverage(coverageRequest, signal), enabled: tab === 'coverage' });
 const clientLink = (id: string | null) => id ? <Link to={`/codes?clientId=${encodeURIComponent(id)}`} onClick={()=>{submittedClientId.current=id;setTab('reconcile');setSearchKind('client');setClientQuery(id);setMatchMode('exact');setStatus('all');setMarket('all');setAccountCodeTypeId('');setResultSearch('');setPage(1);setSubmitted({searchKind:'client',clientQuery:id,codes:[],matchMode:'exact',status:'all',market:'all',clientState:'all',resultSearch:'',page:1,pageSize:PAGE_SIZE});}}>Client {id}</Link> : '—';
 const columns: ColumnDef<AccountCodeResultRow>[] = [
  { key:'input', label:'Requested value', render: row => row.requestedValue },
  { key:'status', label:'Match', render: row => <Badge tone={row.matchStatus === 'Missing' ? 'bad' : row.matchStatus === 'Duplicate slot' ? 'warn' : 'good'}>{row.matchStatus}</Badge> },
  { key:'code', label:'Account code', render:row=>row.accountCodeValue??'—', sortAccessor:row=>row.accountCodeValue??'' },
  { key:'clientName', label:'End client',render:row=>row.clientName??'—'},
  { key:'client', label:'Client ID', render:row=>clientLink(row.clientId), sortAccessor:row=>row.clientId??'' },
  { key:'type', label:'Code type', render:row=>row.accountCodeType??'—' },
  { key:'market', label:'Market', render:row=>row.market },
 ];
 const coverageColumns: ColumnDef<AccountCodeCoverageIssueRow>[] = [
  { key:'client', label:'Client ID', render:row=>clientLink(row.clientId) },
  { key:'market', label:'Market', render:row=>row.market },
  { key:'type', label:'Code type', render:row=>row.accountCodeType },
  { key:'count', label:'Rows', render:row=>row.duplicateCount },
  { key:'values', label:'Different values', render:row=>row.distinctValueCount },
  { key:'example', label:'Example value', render:row=>row.sampleValue??'—' },
 ];
 function buildRequest(): AccountCodesSearchRequest | null {
  if (searchKind === 'codes' && !parsedCodes.length) { setActionError('Paste codes or upload a file.'); return null; }
  if (searchKind === 'client' && !clientQuery.trim()) { setActionError('Enter a Client ID.'); return null; }
  return { searchKind, codes:searchKind === 'codes' ? parsedCodes : [], clientQuery:clientQuery.trim(), matchMode, status, market, accountCodeTypeId:accountCodeTypeId||undefined, resultSearch, clientState:'all', page:1,pageSize:PAGE_SIZE };
 }
 function submitSearch(event: FormEvent) { event.preventDefault(); setActionError(null); const next=buildRequest(); if (!next) return; setPage(1); setSubmitted(next); submittedClientId.current=searchKind==='client'?clientQuery.trim():null; setParams(searchKind==='client'?{clientId:clientQuery.trim()}:{searchKind:'codes'}); }
 async function readUpload(event: ChangeEvent<HTMLInputElement>) {
  const file=event.target.files?.[0]; event.target.value=''; if (!file) return;
  setIsReadingFile(true);setActionError(null);
  try { const table=await loadAccountCodeFile(file);setUploaded(table);setUploadCodeColumn(table.defaultCodeColumnIndex);setSearchKind('codes');setSubmitted(null); }
  catch(error) { setActionError(error instanceof Error ? error.message : 'Could not read this file.'); }
  finally {setIsReadingFile(false);}
 }
  async function runExport(missingOnly = false) {
    const next = buildRequest(); if (!next) return;
    setIsExporting(true); setActionError(null);
    try {
      const response = await exportAccountCodes(missingOnly ? { ...next, status: "missing", accountCodeTypeId: undefined, market: "all", clientState: "all", resultSearch: "" } : next);
      downloadCsv(missingOnly ? "missing-account-codes.csv" : "account-codes-results.csv", response.csv); setExportWarnings(response.warnings);
    } catch (error) { setActionError(error instanceof Error ? error.message : "Export failed."); }
    finally { setIsExporting(false); }
  }

  async function runEnrichedExport() {
    if (!uploaded) return;
    const next = buildRequest(); if (!next) return;
    setIsEnriching(true); setActionError(null);
    try {
      const response = await exportAccountCodes({ ...next, status: "all", accountCodeTypeId: undefined, market: "all", clientState: "all", resultSearch: "" });
      await downloadEnrichedAccountCodeWorkbook(uploaded, uploadCodeColumn, response.rows, response.summary);
      setExportWarnings(response.warnings.length ? response.warnings : ["Enriched Excel file created with every uploaded column plus DMA match details."]);
    } catch (error) { setActionError(error instanceof Error ? error.message : "The enriched workbook could not be created."); }
    finally { setIsEnriching(false); }
  }

  async function copyMissing() {
    const next = buildRequest(); if (!next) return;
    try {
      const response = await exportAccountCodes({ ...next, status: "missing", accountCodeTypeId: undefined, market: "all", clientState: "all", resultSearch: "" });
      await navigator.clipboard.writeText(response.missingCodes.join("\r\n")); setExportWarnings([`${response.missingCodes.length} missing code${response.missingCodes.length === 1 ? "" : "s"} copied.`]);
    } catch (error) { setActionError(error instanceof Error ? error.message : "Could not copy missing codes."); }
  }


 return <div className="codes-page">
  <header className="codes-workspace-header"><h1>Clients &amp; Account Codes</h1><div>
    <DataFreshness updatedAtUtc={(tab==='coverage'?coverageQuery.data:resultQuery.data)?.lastUpdatedUtc} fetching={tab==='coverage'?coverageQuery.isFetching:bulkRequest?batch.busy:resultQuery.isFetching} error={tab==='coverage'?coverageQuery.isError:bulkRequest?batch.failed.length>0:resultQuery.isError}/>
    <button type="button" className="btn btn--secondary"
      disabled={tab==='coverage'?coverageQuery.isFetching:bulkRequest?batch.busy:!submitted||resultQuery.isFetching}
      onClick={()=>{if(tab==='coverage')void coverageQuery.refetch();else if(bulkRequest)batch.refresh();else void resultQuery.refetch();}}>
      {(tab==='coverage'?coverageQuery.isFetching:bulkRequest?batch.busy:resultQuery.isFetching)?'Refreshing…':'↻ Refresh'}
    </button>
  </div></header>
  <div className="codes-workspace-tabs" aria-label="Account workspace views"><button type="button" aria-pressed={tab==='reconcile'&&searchKind==='codes'} className={tab==='reconcile'&&searchKind==='codes'?'is-active':''} onClick={()=>{setTab('reconcile');setSearchKind('codes');}}>Code search<small>Codes → Client IDs</small></button><button type="button" aria-pressed={tab==='reconcile'&&searchKind==='client'} className={tab==='reconcile'&&searchKind==='client'?'is-active':''} onClick={()=>{setTab('reconcile');setSearchKind('client');}}>Client search<small>Client ID → All codes</small></button><button type="button" aria-pressed={tab==='coverage'} className={tab==='coverage'?'is-active':''} onClick={()=>setTab('coverage')}>Coverage<small>Review duplicate code slots</small></button></div>
  {actionError && <ErrorBanner message={actionError} />}
  {exportWarnings.map((warning,index)=><p key={index}>{warning}</p>)}
  {tab==='reconcile' && <>
   <form className="codes-search-panel" onSubmit={submitSearch}>
    <div className="codes-search-heading"><div><h2>{searchKind==='codes'?'Find clients by code':'Find codes by Client ID'}</h2><p>{searchKind==='codes'?'Paste a list or upload a spreadsheet. Use the filters to narrow your search.':'Enter a Client ID to see its DMA account codes across markets.'}</p></div><button type="button" className="btn btn--ghost" aria-expanded={filtersOpen} aria-controls="codes-search-filters" onClick={()=>setFiltersOpen(open=>!open)}>{filtersOpen ? 'Hide filters ▴' : 'Show filters ▾'}{(market!=='all'||accountCodeTypeId||status!=='all'||resultSearch||matchMode!=='exact') ? ' · Active' : ''}</button></div>
    <div className="codes-query-grid">
    <div className="codes-query-input">
     {searchKind==='codes' ? <label className="field"><span className="field__label">Account codes</span>{uploaded ? <div className="codes-file-mapping"><strong>{uploaded.fileName}</strong><span>Code column</span><PortalSelect aria-label="Uploaded account code column" value={uploadCodeColumn} onChange={e=>setUploadCodeColumn(Number(e.target.value))}>{uploaded.headers.map((value,index)=><option value={index} key={index}>{value}</option>)}</PortalSelect><button type="button" className="btn btn--ghost" onClick={()=>setUploaded(null)}>Remove file</button></div> : <textarea value={bulkText} onChange={e=>setBulkText(e.target.value)} placeholder="One code per line, or paste from Excel" />}<small>{parsedCodes.length} codes</small></label> : <label className="field"><span className="field__label">Client ID</span><input value={clientQuery} onChange={e=>setClientQuery(e.target.value)} placeholder="Enter Client ID" /><small>Returns all codes associated with this Client ID.</small></label>}
    </div>
    <div id="codes-search-filters" className="codes-search-filters" hidden={!filtersOpen}>
     <label className="field"><span className="field__label">Matching</span><PortalSelect value={matchMode} onChange={e=>setMatchMode(e.target.value as AccountCodeMatchMode)}><option value="exact">Exact</option><option value="contains">Contains</option><option value="starts-with">Starts with</option><option value="ends-with">Ends with</option></PortalSelect></label>
     <label className="field"><span className="field__label">Market</span><PortalSelect value={market} onChange={e=>setMarket(e.target.value)}><option value="all">All markets</option><option value="unscoped">Unscoped</option>{reference?.markets.map(item=><option key={item.id} value={item.id}>{item.code}</option>)}</PortalSelect></label>
     <label className="field"><span className="field__label">Code type</span><PortalSelect value={accountCodeTypeId} onChange={e=>setAccountCodeTypeId(e.target.value)}><option value="">All types</option>{reference?.accountCodeTypes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</PortalSelect></label>
     <label className="field"><span className="field__label">Match status</span><PortalSelect value={status} onChange={e=>setStatus(e.target.value as AccountCodeResultStatus)}><option value="all">All</option><option value="found">Found</option><option value="missing">Not Found</option><option value="multiple">Duplicate slot</option></PortalSelect></label>
     <label className="field"><span className="field__label">Result contains</span><input value={resultSearch} onChange={e=>setResultSearch(e.target.value)} /></label>
    </div>
    </div>
    <div className="portal-action-row"><span className="instant-search-hint">Updates as you type</span>{searchKind==='codes' && <><input type="file" hidden ref={fileInputRef} accept=".csv,.xlsx" onChange={e=>void readUpload(e)} /><button type="button" className="btn btn--secondary" disabled={isReadingFile} onClick={()=>fileInputRef.current?.click()}>Upload CSV / Excel</button></>}</div>
   </form>
   {submitted && <ActiveFilterSummary filters={describeActiveFilters({...submitted,matchMode:submitted.matchMode==='exact'?'':submitted.matchMode},{market:'Market',accountCodeTypeId:'Code type',status:'Match status',resultSearch:'Result search',matchMode:'Matching'})} onReset={()=>{setMarket('all');setAccountCodeTypeId('');setStatus('all');setResultSearch('');setMatchMode('exact');setPage(1);setSubmitted({...submitted,market:'all',accountCodeTypeId:undefined,status:'all',resultSearch:'',matchMode:'exact',page:1});}}/>}
   {bulkRequest && <section aria-label="Account code batch progress">
    <p role="status">{batch.checked} of {bulkRequest.codes.length} checked · {batch.found} found · {batch.missing} not found{batch.failed.length > 0 ? ` · ${batch.failed.length} failed` : ''}</p>
    <div className="portal-action-row">
     {([['all','All'],['found','Found'],['missing','Not Found'],['failed','Failed']] as const).map(([value,label])=>
      <button key={value} type="button" className="btn btn--ghost" aria-pressed={value==='failed'?showFailed:!showFailed&&status===value}
       onClick={()=>{setShowFailed(value==='failed');if(value!=='failed')setStatus(value);setPage(1);}}>{label}</button>)}
     {!!batch.failed.length&&<button type="button" className="btn btn--secondary" disabled={batch.busy} onClick={batch.retryFailed}>Retry failed batches</button>}
    </div>
    {showFailed&&<ul>{batch.failed.map((code,index)=><li key={`${index}:${code}`}>{code}</li>)}</ul>}
   </section>}
   {!bulkRequest && submitted && resultQuery.data && <section className="codes-reconciliation-summary" aria-label="Search summary" aria-busy={resultQuery.isFetching}>
    <article><strong>{resultQuery.data.summary.inputCount.toLocaleString()}</strong><span>{submitted.searchKind==='client'?'requested clients':'requested codes'}</span></article>
    <article className="is-good"><strong>{resultQuery.data.summary.foundInputCount.toLocaleString()}</strong><span>found</span></article>
    <article className="is-bad"><strong>{resultQuery.data.summary.missingInputCount.toLocaleString()}</strong><span>missing</span></article>
    <article className="is-warn"><strong>{resultQuery.data.summary.ambiguousInputCount.toLocaleString()}</strong><span>inputs with duplicate slots</span></article>
   </section>}
   {!submitted && <EmptyState message={searchKind==='codes'?'Enter account codes above, then select Search.':'Enter a Client ID above, then select Search.'} />}
   {resultQuery.isError && <ErrorBanner message={resultQuery.error.message} />}
   {resultQuery.isFetching && <LoadingSkeleton rows={4} />}
   {submitted && !showFailed && !batch.busy && !resultQuery.isFetching && !rows.length && <EmptyState message="No codes matched this search." />}
   {!!rows.length && <section className="codes-results-panel"><div className="portal-action-row codes-results-actions"><h2>Reconciliation results <small>{totalCount} result rows</small></h2><button type="button" className="btn btn--secondary" disabled={isExporting} onClick={()=>void runExport()}>Export results</button><button type="button" className="btn btn--ghost" onClick={()=>void runExport(true)}>Export missing</button><button type="button" className="btn btn--ghost" onClick={()=>void copyMissing()}>Copy missing</button>{uploaded && <button type="button" className="btn btn--secondary" disabled={isEnriching} onClick={()=>void runEnrichedExport()}>Enriched Excel</button>}</div><DataTable columns={columns} rows={rows} filterRows={bulkRequest?filteredBatchRows:undefined} remoteRows={request?{key:[request,resultQuery.dataUpdatedAt],load:signal=>fullResults(PAGE_SIZE,page=>searchAccountCodes({...request,page},signal))}:undefined} getRowId={row=>row.rowId} caption="Account codes" /><nav className="codes-pagination"><button type="button" disabled={page<=1||resultQuery.isFetching} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page>=totalPages||resultQuery.isFetching} onClick={()=>setPage(page+1)}>Next</button></nav></section>}
  </>}
  {tab==='reconcile' && <aside className="codes-coverage-rules"><strong>Coverage rules</strong><p>One MarketCode per client and market. Different CPA values are allowed; identical repeated CPA rows are flagged.</p></aside>}
  {tab==='coverage' && <>
   <section className="coverage-intro"><div><h2>Client code coverage</h2><p>One MarketCode per client and market. Multiple different CPA values are allowed; repeated identical CPA rows are flagged.</p></div></section>
   <form className="portal-action-row" onSubmit={e=>{e.preventDefault();setCoveragePage(1);setCoverageFilters({clientSearch:coverageClient,marketId:Number(coverageMarket)||undefined});}}><label className="field"><span className="field__label">Client ID contains</span><input value={coverageClient} onChange={e=>setCoverageClient(e.target.value)} /></label><label className="field"><span className="field__label">Market</span><PortalSelect value={coverageMarket} onChange={e=>setCoverageMarket(e.target.value)}><option value="">All</option>{reference?.markets.map(item=><option key={item.id} value={item.id}>{item.code}</option>)}</PortalSelect></label><span className="instant-search-hint">Updates as you type</span></form>
   {coverageQuery.isError && <ErrorBanner message={coverageQuery.error.message} />}{coverageQuery.isFetching && <LoadingSkeleton rows={4} />}
   {coverageQuery.data && <><p>{coverageQuery.data.summary.duplicateGroups} duplicate groups · {coverageQuery.data.summary.duplicateExtraRows} extra rows</p><DataTable columns={coverageColumns} rows={coverageQuery.data.data} remoteRows={{key:[coverageRequest,coverageQuery.dataUpdatedAt],load:signal=>fullResults(PAGE_SIZE,page=>fetchAccountCodeCoverage({...coverageRequest,page},signal))}} getRowId={row=>row.rowId} />{!coverageQuery.data.data.length && <EmptyState message="No duplicate MarketCode or identical CPA rows found." />}<nav className="codes-pagination"><button type="button" disabled={coveragePage<=1} onClick={()=>setCoveragePage(coveragePage-1)}>Previous</button><span>Page {coveragePage}</span><button type="button" disabled={coveragePage*PAGE_SIZE>=(coverageQuery.data.totalCount??0)} onClick={()=>setCoveragePage(coveragePage+1)}>Next</button></nav></>}
  </>}
 </div>;
}
