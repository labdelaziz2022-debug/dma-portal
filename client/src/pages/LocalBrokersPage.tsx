import { describeActiveFilters } from "../lib/filterSummary";
import { OperationsFilters, OperationsExport, OperationsRecord } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchLocalBrokerMarkets } from "../api/screens/localBrokers";
import { queryKeys } from "../api/queryKeys";
import type { LocalBrokerMarketRow } from "../api/types";
import { Badge } from "../components/Badge";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { formatNumber } from "../lib/format";

type DefaultFilter = "all" | "default" | "non-default";

export function LocalBrokersPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [expandedMapping, setExpandedMapping] = useState<string | null>(null);
  const [marketId, setMarketId] = useState("");
  const [localBrokerId, setLocalBrokerId] = useState("");
  const [b2bBrokerId, setB2bBrokerId] = useState("");
  const [defaultFilter, setDefaultFilter] = useState<DefaultFilter>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const lookupQuery = useQuery({
    queryKey: queryKeys.localBrokers(),
    queryFn: ({ signal }) => fetchLocalBrokerMarkets(undefined, signal),
    staleTime: 5 * 60_000,
  });
  const rows = useMemo(() => lookupQuery.data?.data ?? [], [lookupQuery.data?.data]);

  const markets = useMemo(() => [...new Map(rows.map((row) => [row.marketId, { id: row.marketId, code: row.market, name: row.marketName }])).values()]
    .sort((left, right) => left.code.localeCompare(right.code)), [rows]);
  const localBrokers = useMemo(() => [...new Map(rows.map((row) => [row.localBrokerId, { id: row.localBrokerId, code: row.localBrokerCode }])).values()]
    .sort((left, right) => left.code.localeCompare(right.code)), [rows]);
  const b2bBrokers = useMemo(() => [...new Map(rows.filter((row) => row.b2bBrokerId).map((row) => [row.b2bBrokerId as string, { id: row.b2bBrokerId as string, code: row.b2bBroker ?? `Broker ${row.b2bBrokerId}` }])).values()]
    .sort((left, right) => left.code.localeCompare(right.code)), [rows]);

  useEffect(() => {
    const requestedCode = searchParams.get("localBroker");
    if (!requestedCode || localBrokerId) return;
    const match = localBrokers.find((broker) => broker.code.toLowerCase() === requestedCode.toLowerCase());
    if (match) setLocalBrokerId(match.id);
  }, [localBrokerId, localBrokers, searchParams]);

  const filteredRows = useMemo(() => rows.filter((row) =>
    (!marketId || String(row.marketId) === marketId)
    && (!localBrokerId || row.localBrokerId === localBrokerId)
    && (!b2bBrokerId || (b2bBrokerId === "unassigned" ? !row.b2bBrokerId : row.b2bBrokerId === b2bBrokerId))
    && (defaultFilter === "all" || row.isDefault === (defaultFilter === "default"))
  ), [b2bBrokerId, defaultFilter, localBrokerId, marketId, rows]);

  const marketSummary = useMemo(() => markets.map((market) => {
    const assignments = rows.filter((row) => row.marketId === market.id);
    return {
      ...market,
      assignments: assignments.length,
      defaults: assignments.filter((row) => row.isDefault).length,
    };
  }), [markets, rows]);

  const columns = useMemo<ColumnDef<LocalBrokerMarketRow>[]>(() => [
    {
      key: "market",
      label: "Market",
      render: (row) => <div className="local-broker-cell"><strong>{row.market}</strong><span>{row.marketName}</span></div>,
      sortAccessor: (row) => row.market,
    },
    {
      key: "localBroker",
      label: "Local broker",
      render: (row) => <div className="local-broker-cell"><strong className="mono">{row.localBrokerCode}</strong><span>ID {row.localBrokerId}</span></div>,
      sortAccessor: (row) => row.localBrokerCode,
    },
    {
      key: "b2bBroker",
      label: "B2B broker",
      render: (row) => row.b2bBroker
        ? <div className="local-broker-cell"><strong className="mono">{row.b2bBroker}</strong><span>ID {row.b2bBrokerId}</span></div>
        : <span className="local-broker-unassigned">All / not assigned</span>,
      sortAccessor: (row) => row.b2bBroker ?? "",
    },
    {
      key: "default",
      label: "DMA default",
      render: (row) => <Badge tone={row.isDefault ? "good" : "neutral"}>{row.isDefault ? "Default" : "Alternate"}</Badge>,
      sortAccessor: (row) => Number(row.isDefault),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <Badge tone={row.localBrokerSuspended ? "bad" : "good"}>{row.localBrokerSuspended ? "Suspended" : "Active"}</Badge>,
      sortAccessor: (row) => Number(row.localBrokerSuspended),
    },
    {
      key: "routing",
      label: "Routing lookup",
      render: (row) => (
        <div className="local-broker-routing">
          <span>Destination hub <b>{row.destinationHubId ?? "—"}</b></span>
          <span>FIX version <b>{row.fixProtocolVersionId ?? "—"}</b></span>
        </div>
      ),
      sortAccessor: (row) => row.destinationHubId ?? "",
    },
    {
      key: "codeTypes",
      label: "Code type IDs",
      render: (row) => (
        <div className="local-broker-code-types">
          <span>Security <b>{row.securityCodeTypeId ?? "—"}</b></span>
          <span>Symbol <b>{row.symbolCodeTypeId ?? "—"}</b></span>
          <span>Market <b>{row.marketCodeTypeId ?? "—"}</b></span>
          <span>Account <b>{row.accountCodeTypeId ?? "—"}</b></span>
        </div>
      ),
    },
  ], []);

  async function refreshFromDatabase() {
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetchLocalBrokerMarkets(Date.now());
      queryClient.setQueryData(queryKeys.localBrokers(), response);
    } catch {
      setRefreshError("The latest Local Brokers lookup could not be read from DMA.");
    } finally {
      setIsRefreshing(false);
    }
  }

  function resetFilters() {
    setMarketId("");
    setLocalBrokerId("");
    setB2bBrokerId("");
    setDefaultFilter("all");
  }

  return (
    <div className="local-brokers-page operations-workspace">
      <ScreenHeader
        title="Local Brokers"
        error={lookupQuery.isError||!!refreshError}
        lastUpdatedUtc={lookupQuery.data?.lastUpdatedUtc}
        isRefreshing={lookupQuery.isFetching || isRefreshing}
        onRefresh={() => void refreshFromDatabase()}
      />

      <div className="operations-result-actions"><OperationsExport rows={filteredRows} filename="dma-localbrokers.csv" /></div>
      <section className="local-brokers-summary" aria-label="Local broker summary">
        <article><span>Market mappings</span><strong>{formatNumber(rows.length)}</strong><small>DMA.LocalBrokerMarkets</small></article>
        <article><span>Markets</span><strong>{formatNumber(markets.length)}</strong><small>with local routing</small></article>
        <article><span>Default routes</span><strong>{formatNumber(rows.filter((row) => row.isDefault).length)}</strong><small>DefaultForDMA</small></article>
        <article><span>Local brokers</span><strong>{formatNumber(localBrokers.length)}</strong><small>{rows.filter((row) => row.localBrokerSuspended).length} suspended</small></article>
      </section>

<OperationsFilters count={filteredRows.length} active={describeActiveFilters({market:markets.find(item=>String(item.id)===marketId)?.code,local:localBrokers.find(item=>String(item.id)===localBrokerId)?.code,broker:b2bBrokerId==="unassigned"?"Not assigned":b2bBrokers.find(item=>String(item.id)===b2bBrokerId)?.code,default:defaultFilter},{market:"Market",local:"Local broker",broker:"B2B broker",default:"DMA default"})} onReset={resetFilters}>
      <form className="local-brokers-filters" onSubmit={(event) => event.preventDefault()}>
        <div className="local-brokers-filters__heading"><span>Lookup filters</span><strong>{filteredRows.length} mappings shown</strong></div>
        <label><span>Market</span><select value={marketId} onChange={(event) => setMarketId(event.target.value)}><option value="">All markets</option>{markets.map((market) => <option key={market.id} value={market.id}>{market.code} · {market.name}</option>)}</select></label>
        <label><span>Local broker</span><select value={localBrokerId} onChange={(event) => setLocalBrokerId(event.target.value)}><option value="">All local brokers</option>{localBrokers.map((broker) => <option key={broker.id} value={broker.id}>{broker.code}</option>)}</select></label>
        <label><span>B2B broker</span><select value={b2bBrokerId} onChange={(event) => setB2bBrokerId(event.target.value)}><option value="">All B2B brokers</option><option value="unassigned">All / not assigned</option>{b2bBrokers.map((broker) => <option key={broker.id} value={broker.id}>{broker.code}</option>)}</select></label>
        <label><span>DMA default</span><select value={defaultFilter} onChange={(event) => setDefaultFilter(event.target.value as DefaultFilter)}><option value="all">Default & alternate</option><option value="default">Default only</option><option value="non-default">Alternate only</option></select></label>
        <button type="button" className="btn btn--ghost" onClick={resetFilters}>Reset</button>
      </form>
</OperationsFilters>

      {lookupQuery.data?.warnings.map((warning) => <p className="warnings-note" key={warning}>{warning}</p>)}
      {(lookupQuery.isError || refreshError) && <ErrorBanner message={refreshError ?? "Local broker assignments could not be loaded."} onRetry={() => void refreshFromDatabase()} />}
      {lookupQuery.isPending && <LoadingSkeleton rows={8} />}

      {!lookupQuery.isPending && rows.length > 0 && (
        <section className="local-brokers-market-strip" aria-label="Mappings per market">
          {marketSummary.map((market) => <button type="button" key={market.id} className={String(market.id) === marketId ? "is-active" : ""} onClick={() => setMarketId(String(market.id) === marketId ? "" : String(market.id))}><strong>{market.code}</strong><span>{market.assignments} mappings · {market.defaults} default</span></button>)}
        </section>
      )}

      {!lookupQuery.isPending && rows.length === 0 && <EmptyState message="No local broker mappings were returned from DMA." />}
      {!lookupQuery.isPending && rows.length > 0 && filteredRows.length === 0 && <EmptyState message="No local broker mappings match these filters." />}
      {filteredRows.length > 0 && <DataTable onRowClick={row=>setExpandedMapping(current=>current===String(row.localBrokerMarketId)?null:String(row.localBrokerMarketId))} expandedRowId={expandedMapping} renderExpandedRow={row=><><OperationsRecord row={row} title="Local broker mapping and code IDs"/>{row.b2bBrokerId && <Link className="btn btn--secondary" to={`/b2broker?b2bBrokerId=${encodeURIComponent(row.b2bBrokerId)}`}>View broker profile ↗</Link>}</>} columns={columns} rows={filteredRows} getRowId={(row) => String(row.localBrokerMarketId)} caption="DMA local broker mappings by market" />}
    </div>
  );
}
