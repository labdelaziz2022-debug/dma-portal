import {fullResults} from '../lib/fullResults';
import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import { SearchField } from "../components/SearchField";
import { describeActiveFilters } from "../lib/filterSummary";
import { useWorkspace } from "../context/WorkspaceContext";
import { OperationsFilters, OperationsExport } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchSecuritiesReference, searchSecurities } from "../api/screens/securities";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { ErrorBanner } from "../components/ErrorBanner";
import { EmptyState } from "../components/EmptyState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Badge } from "../components/Badge";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { formatDecimal, formatNumber } from "../lib/format";
import { ApiError } from "../api/client";
import type { SecuritiesQueryParams, SecurityRow } from "../api/types";
import {usePersistentState} from '../lib/usePersistentState';

const PAGE_SIZE = 100;
const EMPTY_FILTERS: SecuritiesQueryParams = { page: 1, pageSize: PAGE_SIZE };

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

export function SecuritiesPage() {
  const {pinItem,investigationItems}=useWorkspace();
  const [searchParams] = useSearchParams();
  const querySeed=searchParams.get("query") || undefined;
  const initialFilters: SecuritiesQueryParams = { ...EMPTY_FILTERS, query: querySeed };
  const [draft, setDraft] = usePersistentState<SecuritiesQueryParams>('efg-et:securities:draft',initialFilters);
  const [filters, setFilters] = usePersistentState<SecuritiesQueryParams>('efg-et:securities:applied',initialFilters);
  useInstantFilters(draft,value=>{const next={...value,page:1,pageSize:PAGE_SIZE};setFilters(current=>JSON.stringify({...current,page:1})===JSON.stringify(next)?current:next);});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const referenceQuery = useScreenQuery({
    queryKey: queryKeys.securitiesReference(),
    queryFn: fetchSecuritiesReference,
    staleTime: STALE_TIME.reference,
  });

  const searchQuery = useScreenQuery({
    queryKey: queryKeys.securities(filters),
    queryFn: (signal) => searchSecurities(filters, signal),
    staleTime: STALE_TIME.reporting,
    enabled: referenceQuery.isSuccess,
    screenKey: "securities",
    retainPreviousData:true,
  });

  const reference = referenceQuery.data?.data[0];
  const rows = searchQuery.data?.data ?? [];
  const totalCount = searchQuery.data?.totalCount ?? 0;
  const page = filters.page ?? 1;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const bloombergCoverage = rows.length
    ? Math.round((rows.filter((row) => row.bloombergCode).length / rows.length) * 100)
    : 0;

  const marketFilter=<PortalSelect searchable aria-label="Table market filter" value={draft.marketId??''} onChange={e=>setDraft(current=>({...current,marketId:e.target.value||undefined}))}><option value="">All markets</option>{reference?.markets.map(m=><option key={m.id} value={m.id}>{m.code}</option>)}</PortalSelect>;
  const currencyFilter=<PortalSelect searchable aria-label="Table currency filter" value={draft.currency??''} onChange={e=>setDraft(current=>({...current,currency:e.target.value||undefined}))}><option value="">All currencies</option>{reference?.currencies.map(c=><option key={c}>{c}</option>)}</PortalSelect>;
  const stateFilter=<PortalSelect searchable aria-label="Table state filter" value={draft.status??''} onChange={e=>setDraft(current=>({...current,status:(e.target.value||undefined) as SecuritiesQueryParams['status']}))}><option value="">All states</option><option value="active">Active</option><option value="suspended">Suspended</option></PortalSelect>;
  const controlFilter=<PortalSelect searchable aria-label="Table trading control filter" value={draft.sellMode??''} onChange={e=>setDraft(current=>({...current,sellMode:(e.target.value||undefined) as SecuritiesQueryParams['sellMode']}))}><option value="">All controls</option><option value="standard">Standard</option><option value="sell-only">Sell only</option><option value="short-enabled">Short enabled</option></PortalSelect>;
  const columns: ColumnDef<SecurityRow>[] = [
    {
      key: "bloomberg",
      label: "Bloomberg security",
      monospace: true,
      render: (row) => (
        <div className="security-primary-code">
          <strong>{row.bloombergCode ?? "—"}</strong>
          <small>Security ID {row.securityId}</small>
        </div>
      ),
      sortAccessor: (row) => row.bloombergCode ?? "",
    },
    { key: "market", label: "Market", filter:marketFilter, monospace: true, render: (row) => row.market, sortAccessor: (row) => row.market },
    { key: "currency", label: "Currency", filter:currencyFilter, monospace: true, render: (row) => row.currency, sortAccessor: (row) => row.currency },
    {
      key: "status",
      label: "State",
      filter:stateFilter,
      render: (row) => <Badge tone={row.suspended ? "warn" : "good"}>{row.suspended ? "Suspended" : "Active"}</Badge>,
      sortAccessor: (row) => Number(row.suspended),
    },
    {
      key: "exchangeSymbol",
      label: "Exchange symbol",
      monospace: true,
      render: (row) => row.exchangeSymbol ?? "—",
    },
    {
      key: "price",
      label: "Reference price",
      align: "right",
      render: (row) => formatDecimal(row.price),
      sortAccessor: (row) => row.price,
    },
    {
      key: "band",
      label: "Price band",
      align: "right",
      render: (row) => (
        <span className="security-price-band mono">{formatDecimal(row.minPrice)} — {formatDecimal(row.maxPrice)}</span>
      ),
    },
    { key: "isin", label: "ISIN", monospace: true, render: (row) => row.isin ?? "—" },
    {
      key: "permissions",
      label: "Trading controls",
      filter:controlFilter,
      render: (row) => (
        <div className="security-flags">
          {row.allowSellOnly && <Badge tone="warn">Sell only</Badge>}
          {row.allowSellShort && <Badge tone="info">Short enabled</Badge>}
          {!row.allowSellOnly && !row.allowSellShort && <Badge>Standard</Badge>}
        </div>
      ),
    },
    { key: "expand", label: "", render: (row) => <span className="security-expand">{expandedId === row.securityId ? "−" : "+"}</span> },
  ];

  function changePage(nextPage: number) {
    const bounded = Math.min(Math.max(1, nextPage), totalPages);
    setExpandedId(null);
    setFilters((current) => ({ ...current, page: bounded, pageSize: PAGE_SIZE }));
  }

  const refreshing = referenceQuery.isRefreshing || searchQuery.isRefreshing;

  return (
    <div className="ops-screen operations-workspace">
      <ScreenHeader
        title="DMA Securities"
        error={searchQuery.isError}
        lastUpdatedUtc={searchQuery.data?.lastUpdatedUtc}
        isRefreshing={refreshing}
        onRefresh={() => {
          referenceQuery.refresh();
          searchQuery.refresh();
        }}
      />

      <div className="operations-result-actions"><OperationsExport rows={rows} filename="dma-securities.csv" /></div>
      <section className="ops-kpi-grid" aria-label="Securities summary">
        <article className="ops-kpi ops-kpi--accent">
          <span>Security master</span>
          <strong>{formatNumber(reference?.total)}</strong>
          <small>production DMA instruments</small>
        </article>
        <article className="ops-kpi">
          <span>Active</span>
          <strong>{formatNumber(reference?.active)}</strong>
          <small>tradable master records</small>
        </article>
        <article className="ops-kpi">
          <span>Suspended</span>
          <strong>{formatNumber(reference?.suspended)}</strong>
          <small>restricted records</small>
        </article>
        <article className="ops-kpi">
          <span>Bloomberg coverage</span>
          <strong>{bloombergCoverage}%</strong>
          <small>on this result page</small>
        </article>
      </section>

      <section className="ops-panel">
        <div className="ops-panel__heading">
          <div>
            <span className="ops-panel__eyebrow">Standalone master data</span>
            <h2>Security directory</h2>
            <p>Bloomberg is the primary identifier. Select a row to reveal every additional code.</p>
          </div>
          <div className="ops-panel__chips">
            <Badge tone="good">Production DMA</Badge>
            <span className="ops-readonly-chip">No broker or order links</span>
          </div>
        </div>

<OperationsFilters defaultOpen count={totalCount} active={describeActiveFilters(filters,{query:"Identifier",marketId:"Market",currency:"Currency",status:"State",sellMode:"Trading control"})} onReset={()=>{setDraft(EMPTY_FILTERS);setFilters(EMPTY_FILTERS);setExpandedId(null);}}>
        <form
          className="ops-filter-panel ops-filter-panel--securities"
          onSubmit={(event) => {
            event.preventDefault();
            setExpandedId(null);
            setFilters({ ...draft, page: 1, pageSize: PAGE_SIZE });
          }}
        >
          <div className="ops-filter-panel__title">
            <span><FilterIcon /></span>
            <div>
              <strong>Advanced security filters</strong>
              <small>100 records per page</small>
            </div>
          </div>
          <label className="field ops-filter--wide">
            <span className="field__label">Identifier search</span>
            <SearchField label="Identifier search" value={draft.query??''} onChange={value=>setDraft(current=>({...current,query:value||undefined}))} placeholder="Bloomberg, Security ID, ISIN, SEDOL, RIC, exchange symbol…" hint="Search runs across matching securities before pagination."/>
          </label>
          <label className="field">
            <span className="field__label">Market</span>
            <PortalSelect searchable
              value={draft.marketId ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, marketId: event.target.value || undefined }))}
            >
              <option value="">All available markets</option>
              {reference?.markets.map((market) => <option key={market.id} value={market.id}>{market.code}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Currency</span>
            <PortalSelect searchable
              value={draft.currency ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, currency: event.target.value || undefined }))}
            >
              <option value="">All available currencies</option>
              {reference?.currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Security state</span>
            <PortalSelect searchable
              value={draft.status ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, status: (event.target.value || undefined) as SecuritiesQueryParams["status"] }))}
            >
              <option value="">All states</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Trading control</span>
            <PortalSelect searchable
              value={draft.sellMode ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, sellMode: (event.target.value || undefined) as SecuritiesQueryParams["sellMode"] }))}
            >
              <option value="">All controls</option>
              <option value="standard">Standard</option>
              <option value="sell-only">Sell only</option>
              <option value="short-enabled">Short enabled</option>
            </PortalSelect>
          </label>
          <div className="ops-filter-panel__actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDraft(EMPTY_FILTERS);
                setFilters(EMPTY_FILTERS);
                setExpandedId(null);
              }}
            >
              Clear
            </button>
            <span className="instant-search-hint">Updates as you type</span>
          </div>
        </form>
</OperationsFilters>

        <div className="ops-results-heading">
          <div>
            <span>Security master results</span>
            <strong>{formatNumber(totalCount)}</strong>
          </div>
          <small>Page {formatNumber(page)} of {formatNumber(totalPages)} · showing up to {PAGE_SIZE}</small>
        </div>

        {searchQuery.isError && (
          <ErrorBanner
            message={searchQuery.error instanceof ApiError ? searchQuery.error.message : "Failed to load securities."}
            onRetry={searchQuery.refresh}
          />
        )}
        {referenceQuery.isError && <ErrorBanner message="Security reference data is unavailable. Retry to reload the available markets and currencies." onRetry={referenceQuery.refresh} />}
        {searchQuery.isPending && !referenceQuery.isError && <LoadingSkeleton rows={8} />}
        {searchQuery.data && rows.length === 0 && <EmptyState title="No matching securities" message="Try another identifier or clear the filters. Your search is still available above." actionLabel="Clear filters" onAction={()=>{setDraft(EMPTY_FILTERS);setFilters(EMPTY_FILTERS);setExpandedId(null);}} />}
        {rows.length > 0 && (
          <>
            <DataTable defaultFiltersVisible
              columns={columns}
              rows={rows} remoteRows={{key:[filters,searchQuery.dataUpdatedAt],load:signal=>fullResults(PAGE_SIZE,page=>searchSecurities({...filters,page},signal))}}
              getRowId={(row) => row.securityId}
              sorting={{key:filters.sortKey??'securityId',direction:filters.sortDirection??'asc'}}
              onSortChange={(sortKey,sortDirection)=>{setExpandedId(null);setFilters(current=>({...current,sortKey,sortDirection,page:1}));setDraft(current=>({...current,sortKey,sortDirection}));}}
              onRowClick={(row) => setExpandedId((current) => current === row.securityId ? null : row.securityId)}
              expandedRowId={expandedId}
              renderExpandedRow={(row) => (
                <div className="security-detail">
                  <div className="security-detail__heading">
                    <div>
                      <span>All security identifiers</span>
                      <strong className="mono">{row.bloombergCode ?? `Security ${row.securityId}`}</strong>
                    </div>
                    <div className="operations-result-actions"><small>Standalone DMA master record</small><button type="button" className="btn btn--secondary" disabled={investigationItems.some(item=>item.kind==='security'&&item.metadata.securityId===row.securityId)} onClick={()=>void pinItem({kind:'security',title:row.bloombergCode??`Security ${row.securityId}`,subtitle:`${row.market} · ${row.currency}`,path:`/securities?query=${encodeURIComponent(row.bloombergCode??row.securityId)}`,metadata:{securityId:row.securityId,market:row.market}})}>Pin evidence</button></div>
                  </div>
                  <dl>
                    <div><dt>Security ID</dt><dd className="mono">{row.securityId}</dd></div>
                    <div><dt>Bloomberg</dt><dd className="mono">{row.bloombergCode ?? "—"}</dd></div>
                    <div><dt>Exchange symbol</dt><dd className="mono">{row.exchangeSymbol ?? "—"}</dd></div>
                    <div><dt>ISIN</dt><dd className="mono">{row.isin ?? "—"}</dd></div>
                    <div><dt>SEDOL</dt><dd className="mono">{row.sedol ?? "—"}</dd></div>
                    <div><dt>RIC</dt><dd className="mono">{row.ric ?? "—"}</dd></div>
                    <div><dt>Bourse market code</dt><dd className="mono">{row.bourseMarketCode ?? "—"}</dd></div>
                    <div><dt>Orders identifier</dt><dd className="mono">{row.ordersIdentifier ?? "—"}</dd></div>
                    <div><dt>Other</dt><dd className="mono">{row.other ?? "—"}</dd></div>
                    <div><dt>Market / currency</dt><dd className="mono">{row.market} / {row.currency}</dd></div>
                  </dl>
                </div>
              )}
              caption="DMA securities"
            />

            <nav className="ops-pagination" aria-label="Securities pagination">
              <div>
                <strong>{formatNumber((page - 1) * PAGE_SIZE + 1)}–{formatNumber(Math.min(page * PAGE_SIZE, totalCount))}</strong>
                <span> of {formatNumber(totalCount)} securities</span>
              </div>
              <div>
                <button type="button" className="btn" disabled={page <= 1 || searchQuery.isRefreshing} onClick={() => changePage(page - 1)}>
                  ← Previous
                </button>
                <span className="ops-pagination__page mono">{page} / {totalPages}</span>
                <button type="button" className="btn" disabled={page >= totalPages || searchQuery.isRefreshing} onClick={() => changePage(page + 1)}>
                  Next →
                </button>
              </div>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}
