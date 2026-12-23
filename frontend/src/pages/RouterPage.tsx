import {fullResults} from '../lib/fullResults';
import {useInstantFilters} from '../lib/useInstantFilters';
import {PortalSelect} from '../components/PortalSelect';
import { InboundRouterNav } from '../components/InboundRouterNav';
import { SearchField } from "../components/SearchField";
import { describeActiveFilters } from "../lib/filterSummary";
import { Link } from "react-router-dom";
import { OperationsFilters, OperationsExport, OperationsRecord } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useState } from "react";
import {
  fetchRouterMappings,
  fetchRouterReference,
  type RouterMappingsParams,
} from "../api/screens/router";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { ErrorBanner } from "../components/ErrorBanner";
import { EmptyState } from "../components/EmptyState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { Badge, toneForStatus } from "../components/Badge";
import { formatNumber } from "../lib/format";
import { ApiError } from "../api/client";
import type { RouterMappingRow, RouterName } from "../api/types";

const EMPTY_MAPPINGS: RouterMappingsParams = { pageSize: 500 };

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}

export function RouterPage() {
  const [expandedRule, setExpandedRule] = useState<string | null>(null);
  const [mappingDraft, setMappingDraft] = useState<RouterMappingsParams>(EMPTY_MAPPINGS);
  const [mappingParams, setMappingParams] = useState<RouterMappingsParams>(EMPTY_MAPPINGS);

  useInstantFilters(mappingDraft,value=>setMappingParams(current=>JSON.stringify(current)===JSON.stringify(value)?current:value));
  const referenceQuery = useScreenQuery({
    queryKey: queryKeys.routerReference(),
    queryFn: fetchRouterReference,
    staleTime: STALE_TIME.reference,
  });

  const mappingsQuery = useScreenQuery({
    queryKey: queryKeys.routerMappings(mappingParams),
    queryFn: (signal) => fetchRouterMappings(mappingParams, signal),
    staleTime: STALE_TIME.reporting,
    enabled: referenceQuery.isSuccess,
    screenKey: "router",
  });

  const reference = referenceQuery.data?.data[0];
  const mappings = mappingsQuery.data?.data ?? [];
  const matchedMappings = mappings.filter((row) =>
    ["matched", "valid"].includes(row.marketCodeValidationWithB2BBroker.toLowerCase()),
  ).length;
  const mappingHealth = mappings.length ? Math.round((matchedMappings / mappings.length) * 100) : 0;
  const activeBrokers = new Set(mappings.map((row) => row.b2bBrokerCode).filter((value) => value !== "—")).size;
  const unmatchedMappings = Math.max(0, mappings.length - matchedMappings);

  const mappingColumns: ColumnDef<RouterMappingRow>[] = [
    { key: "router", label: "Router", render: (row) => <span className="router-pill">{row.router}</span> },
    { key: "b2bBrokerCode", label: "B2Broker", monospace: true, render: (row) => row.b2bBrokerCode },
    { key: "marketCode", label: "Market code", monospace: true, render: (row) => row.marketCode },
    { key: "marketCodeType", label: "Code type", render: (row) => row.marketCodeType },
    { key: "securityCode", label: "Security rule", monospace: true, render: (row) => row.securityCode },
    { key: "handleInstruction", label: "Instruction", render: (row) => row.handleInstruction },
    { key: "accountCode", label: "Account rule", monospace: true, render: (row) => row.accountCode },
    { key: "targetSystem", label: "Target", render: (row) => row.targetSystem },
    {
      key: "validation",
      label: "Validation",
      render: (row) => (
        <Badge tone={toneForStatus(row.marketCodeValidationWithB2BBroker)}>
          {row.marketCodeValidationWithB2BBroker}
        </Badge>
      ),
    },
  ];

  const refreshing = referenceQuery.isRefreshing || mappingsQuery.isRefreshing;

  return (
    <div className="ops-screen operations-workspace">
      <ScreenHeader
        title="Inbound Router"
        error={mappingsQuery.isError||referenceQuery.isError}
        lastUpdatedUtc={mappingsQuery.data?.lastUpdatedUtc}
        isRefreshing={refreshing}
        onRefresh={() => {
          referenceQuery.refresh();
          mappingsQuery.refresh();
        }}
      />

      <InboundRouterNav><OperationsExport rows={mappings} filename="dma-router.csv" /></InboundRouterNav>
      <section className="ops-kpi-grid" aria-label="Inbound routing summary">
        <article className="ops-kpi ops-kpi--accent">
          <span>Route mappings</span>
          <strong>{formatNumber(mappings.length)}</strong>
          <small>{mappingsQuery.data?.hasMore ? "first 500 rules" : "matching rules"}</small>
        </article>
        <article className="ops-kpi">
          <span>Configured brokers</span>
          <strong>{formatNumber(activeBrokers)}</strong>
          <small>in the current result</small>
        </article>
        <article className="ops-kpi">
          <span>Unmatched rules</span>
          <strong>{formatNumber(unmatchedMappings)}</strong>
          <small>need configuration review</small>
        </article>
        <article className="ops-kpi">
          <span>Mapping health</span>
          <strong>{mappingHealth}%</strong>
          <small>matched in current result</small>
        </article>
      </section>

      <section className="ops-panel">
        <div className="ops-panel__heading">
          <div>
            <span className="ops-panel__eyebrow">Configuration</span>
            <h2>Routing rule explorer</h2>
            <p>Inspect resolved broker, market, account, and destination rules without editing production.</p>
          </div>
          <span className="ops-readonly-chip">Read only</span>
        </div>

<OperationsFilters defaultOpen count={mappings.length} active={describeActiveFilters(mappingParams,{query:"Search",router:"Router",b2bBrokerCode:"Broker",marketCodeType:"Code type",marketCode:"Market",targetSystem:"Target"})} onReset={()=>{setMappingDraft(EMPTY_MAPPINGS);setMappingParams(EMPTY_MAPPINGS);}}>
        <form
          className="ops-filter-panel ops-filter-panel--mapping"
          onSubmit={(event) => {
            event.preventDefault();
            setMappingParams({ ...mappingDraft, pageSize: 500 });
          }}
        >
          <div className="ops-filter-panel__title">
            <span><FilterIcon /></span>
            <div>
              <strong>Mapping filters</strong>
              <small>Values come from current DMA configuration</small>
            </div>
          </div>
          <label className="field ops-filter--wide">
            <span className="field__label">Search rules</span>
            <SearchField label="Search rules" value={mappingDraft.query??''} onChange={value=>setMappingDraft(current=>({...current,query:value||undefined}))} placeholder="Broker, security, account, market, target…"/>
          </label>
          <label className="field">
            <span className="field__label">Router</span>
            <PortalSelect
              value={mappingDraft.router ?? ""}
              onChange={(event) => setMappingDraft((current) => ({ ...current, router: (event.target.value || undefined) as RouterName | undefined }))}
            >
              <option value="">All routers</option>
              {reference?.routers.map((router) => <option key={router} value={router}>{router}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">B2Broker</span>
            <PortalSelect
              value={mappingDraft.b2bBrokerCode ?? ""}
              onChange={(event) => setMappingDraft((current) => ({ ...current, b2bBrokerCode: event.target.value || undefined }))}
            >
              <option value="">All brokers</option>
              {reference?.brokers.map((broker) => <option key={broker.id} value={broker.code}>{broker.code}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Market code type</span>
            <PortalSelect
              value={mappingDraft.marketCodeType ?? ""}
              onChange={(event) => setMappingDraft((current) => ({ ...current, marketCodeType: event.target.value || undefined }))}
            >
              <option value="">All available types</option>
              {reference?.marketCodeTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Market code</span>
            <input
              value={mappingDraft.marketCode ?? ""}
              onChange={(event) => setMappingDraft((current) => ({ ...current, marketCode: event.target.value || undefined }))}
              placeholder="e.g. XDFM"
            />
          </label>
          <label className="field">
            <span className="field__label">Target system</span>
            <input
              value={mappingDraft.targetSystem ?? ""}
              onChange={(event) => setMappingDraft((current) => ({ ...current, targetSystem: event.target.value || undefined }))}
              placeholder="Target contains…"
            />
          </label>
          <div className="ops-filter-panel__actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setMappingDraft(EMPTY_MAPPINGS);
                setMappingParams(EMPTY_MAPPINGS);
              }}
            >
              Clear
            </button>
            <span className="instant-search-hint">Updates as you type</span>
          </div>
        </form>
</OperationsFilters>

        {mappingsQuery.isError && (
          <ErrorBanner
            message={mappingsQuery.error instanceof ApiError ? mappingsQuery.error.message : "Failed to load routing configuration."}
            onRetry={mappingsQuery.refresh}
          />
        )}
        {referenceQuery.isError && <ErrorBanner message="Routing reference data is unavailable. Retry to reload the available brokers and markets." onRetry={referenceQuery.refresh} />}
        {mappingsQuery.isPending && !referenceQuery.isError && <LoadingSkeleton rows={7} />}
        {mappingsQuery.data && mappings.length === 0 && <EmptyState message="No routing rules match these filters." />}
        {mappings.length > 0 && (
          <DataTable
            onRowClick={row=>setExpandedRule(current=>current===JSON.stringify(row)?null:JSON.stringify(row))}
            expandedRowId={expandedRule}
            renderExpandedRow={row=><><OperationsRecord row={row} title="Resolved routing rule"/>{row.b2bBrokerId && <Link className="btn btn--secondary" to={`/b2broker?b2bBrokerId=${encodeURIComponent(row.b2bBrokerId)}`}>View broker profile ↗</Link>}</>}
            columns={mappingColumns}
            rows={mappings} remoteRows={{key:[mappingParams,mappingsQuery.dataUpdatedAt],load:signal=>fullResults(500,page=>fetchRouterMappings({...mappingParams,page},signal))}}
            getRowId={row=>JSON.stringify(row)}
            caption="DMA routing configuration"
          />
        )}
      </section>
    </div>
  );
}
