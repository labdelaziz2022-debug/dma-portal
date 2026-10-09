import { useMemo, useState } from "react";
import { fetchAnalysis } from "../api/screens/analysis";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { ScreenHeader } from "../components/ScreenHeader";
import { ErrorBanner } from "../components/ErrorBanner";
import { EmptyState } from "../components/EmptyState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Tabs, TabPanel } from "../components/Tabs";
import { StackedBarChart } from "../components/charts/StackedBarChart";
import { formatCurrency, formatDecimal, formatUsdCompact } from "../lib/format";
import { ApiError } from "../api/client";
import type { AnalysisQueryParams, TurnoverMatrixRow } from "../api/types";

// Preferred display order only. The rendered market list is derived from the
// server-filtered result, so a disabled DMA market can never remain as an empty
// chart series or turnover-table column.
const TRADE_ANALYSIS_MARKET_ORDER = ["ADX", "DFM", "EGX", "NASDAQ", "KSA", "KWT", "QSE", "OMAN"];

interface Filters {
  source: "today" | "historical";
  fromDate: string;
  toDate: string;
}

function defaultFilters(): Filters {
  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { source: "today", fromDate: from, toDate: today };
}

function toParams(f: Filters): AnalysisQueryParams {
  return {
    source: f.source,
    // "today" ignores fromDate/toDate server-side regardless, but omitting them here too keeps
    // the query key (and "what's actually applied") honest.
    fromDate: f.source === "historical" ? f.fromDate || undefined : undefined,
    toDate: f.source === "historical" ? f.toDate || undefined : undefined,
  };
}

const TABS = [
  { key: "broker-flow", label: "Broker flow by market" },
  { key: "turnover", label: "Consolidated turnover" },
];

/** Pivots the tidy turnover-matrix rows (one row per broker+market) into a broker-rows /
 * market-columns table plus a per-market column total — the reference report's "Consolidated
 * Turnover" table shape. Deliberately no per-broker row total for the local-currency view: each
 * market column is its own currency, and summing across markets/currencies would be meaningless.
 * The USD view's caller may still sum across columns since every cell there is already USD. */
function pivotTurnover(rows: TurnoverMatrixRow[], markets: string[]) {
  const byBroker = new Map<string, Record<string, number>>();
  const totals: Record<string, number> = Object.fromEntries(markets.map((m) => [m, 0]));
  for (const r of rows) {
    if (!markets.includes(r.market)) continue;
    const values = byBroker.get(r.clientListGroup) ?? Object.fromEntries(markets.map((m) => [m, 0]));
    values[r.market] = (values[r.market] ?? 0) + r.totalTurnover;
    byBroker.set(r.clientListGroup, values);
    totals[r.market] = (totals[r.market] ?? 0) + r.totalTurnover;
  }
  const brokers = [...byBroker.entries()]
    .map(([broker, values]) => ({ broker, values }))
    .sort((a, b) => a.broker.localeCompare(b.broker));
  return { brokers, totals };
}

const MARKET_ACCENTS: Record<string, string> = {
  ADX: "#079669",
  DFM: "#07523d",
  EGX: "#d97706",
  KSA: "#7c3aed",
  KWT: "#0891b2",
  QSE: "#be123c",
};

export function AnalysisPage() {
  const [draft, setDraft] = useState<Filters>(defaultFilters());
  const [applied, setApplied] = useState<Filters>(draft);
  const [useUsd, setUseUsd] = useState(true);
  const [activeTab, setActiveTab] = useState("broker-flow");

  const params = useMemo(() => toParams(applied), [applied]);

  const query = useScreenQuery({
    queryKey: queryKeys.analysis(params),
    queryFn: (signal) => fetchAnalysis(params, signal),
    staleTime: STALE_TIME.reporting,
    screenKey: "analysis",
  });

  const bundle = query.data?.data[0];

  const analysisMarkets = useMemo(() => {
    if (!bundle) return [];
    const returnedMarkets = new Set([
      ...bundle.turnoverMatrixUsd.map((row) => row.market),
      ...bundle.turnoverMatrixLocal.map((row) => row.market),
      ...bundle.overview.brokerTurnoverByMarket.map((row) => row.market),
      ...bundle.overview.topBrokerPerMarket.map((row) => row.market),
    ]);
    return [...returnedMarkets].sort((a, b) => {
      const aIndex = TRADE_ANALYSIS_MARKET_ORDER.indexOf(a);
      const bIndex = TRADE_ANALYSIS_MARKET_ORDER.indexOf(b);
      if (aIndex === -1 && bIndex === -1) return a.localeCompare(b);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
  }, [bundle]);

  function applySource(source: Filters["source"]) {
    const next = { ...draft, source };
    setDraft(next);
    setApplied(next);
  }

  const turnoverPivot = useMemo(() => {
    if (!bundle) return null;
    return {
      usd: pivotTurnover(bundle.turnoverMatrixUsd, analysisMarkets),
      local: pivotTurnover(bundle.turnoverMatrixLocal, analysisMarkets),
    };
  }, [analysisMarkets, bundle]);

  const brokerTurnoverStack = useMemo(() => {
    if (!bundle) return null;
    const byBroker = new Map<string, Record<string, number>>();
    for (const r of bundle.overview.brokerTurnoverByMarket) {
      const values = byBroker.get(r.broker) ?? {};
      values[r.market] = (values[r.market] ?? 0) + r.turnoverUsd;
      byBroker.set(r.broker, values);
    }
    const data = [...byBroker.entries()]
      .map(([broker, values]) => ({
        label: broker,
        total: analysisMarkets.reduce((sum, m) => sum + (values[m] ?? 0), 0),
        segments: analysisMarkets.map((m) => ({ key: m, value: values[m] ?? 0, color: MARKET_ACCENTS[m] ?? "#94a3b8" })),
      }))
      .sort((a, b) => b.total - a.total);
    const legend = analysisMarkets.map((m) => ({ key: m, label: m, color: MARKET_ACCENTS[m] ?? "#94a3b8" }));
    return { data, legend };
  }, [analysisMarkets, bundle]);

  const marketCards = useMemo(() => {
    if (!bundle) return [];
    const byMarket = new Map(bundle.overview.topBrokerPerMarket.map((t) => [t.market, t]));
    return analysisMarkets.map((m) => ({ market: m, top: byMarket.get(m) })).filter((c) => c.top);
  }, [analysisMarkets, bundle]);

  return (
    <div className="trade-analysis">
      <ScreenHeader
        title="DMA Trade Analysis"
        lastUpdatedUtc={query.data?.lastUpdatedUtc}
        isRefreshing={query.isRefreshing}
        onRefresh={query.refresh}
      >
        <div className="segmented-row">
          <div className="segmented" role="tablist" aria-label="Data source">
            <button
              type="button"
              role="tab"
              aria-selected={draft.source === "today"}
              className={`segmented__option ${draft.source === "today" ? "segmented__option--active" : ""}`}
              onClick={() => applySource("today")}
            >
              Today <span className="segmented__hint">live · dma</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={draft.source === "historical"}
              className={`segmented__option ${draft.source === "historical" ? "segmented__option--active" : ""}`}
              onClick={() => applySource("historical")}
            >
              Historical <span className="segmented__hint">archive · arch_dma</span>
            </button>
          </div>
          {draft.source === "historical" && (
            <form
              className="segmented-row__dates"
              onSubmit={(e) => {
                e.preventDefault();
                setApplied(draft);
              }}
            >
              <input
                type="date"
                aria-label="From date"
                value={draft.fromDate}
                onChange={(e) => setDraft({ ...draft, fromDate: e.target.value })}
              />
              <span className="segmented-row__dates-sep">→</span>
              <input
                type="date"
                aria-label="To date"
                value={draft.toDate}
                onChange={(e) => setDraft({ ...draft, toDate: e.target.value })}
              />
              <button type="submit" className="btn btn--primary btn--sm">Apply</button>
            </form>
          )}
        </div>
      </ScreenHeader>

      {query.isError && (
        <ErrorBanner
          message={query.error instanceof ApiError ? query.error.message : "Failed to load analysis."}
          onRetry={query.refresh}
        />
      )}

      <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />

      {query.isPending && <LoadingSkeleton variant="block" />}

      {bundle && (
        <>
          <TabPanel tabKey="broker-flow" active={activeTab}>
            <div className="ta-hero">
              <div className="ta-hero__total">
                <p className="ta-hero__total-label">Grand total · USD equity</p>
                <p className="ta-hero__total-value">{formatUsdCompact(bundle.overview.grandTotalUsd)}</p>
                <p className="ta-hero__total-sub mono">{formatCurrency(bundle.overview.grandTotalUsd)}</p>
              </div>
              <div className="ta-hero__stats">
                <div className="ta-hero__stat">
                  <p className="ta-hero__stat-label">Largest broker</p>
                  <p className="ta-hero__stat-value">{bundle.overview.largestBroker || "—"}</p>
                </div>
                <div className="ta-hero__stat">
                  <p className="ta-hero__stat-label">Total brokers</p>
                  <p className="ta-hero__stat-value">{bundle.overview.activeBrokers}</p>
                </div>
                <div className="ta-hero__stat">
                  <p className="ta-hero__stat-label">Source</p>
                  <p className="ta-hero__stat-value">{bundle.source === "today" ? "Today" : "Historical"}</p>
                </div>
              </div>
            </div>

            <h2 className="section-title">Top broker per market</h2>
            {marketCards.length === 0 ? (
              <EmptyState message="No broker turnover recorded for this range." />
            ) : (
              <div className="market-card-grid">
                {marketCards.map(({ market, top }) => (
                  <div className="market-card" key={market} style={{ ["--market-accent" as string]: MARKET_ACCENTS[market] ?? "#94a3b8" }}>
                    <p className="market-card__code">{market}</p>
                    <p className="market-card__broker">{top!.broker}</p>
                    <p className="market-card__amount">{formatUsdCompact(top!.turnoverUsd)}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="ta-panel-head">
              <h2 className="section-title" style={{ margin: 0 }}>Broker turnover by market</h2>
              <span className="ta-panel-head__note">USD equivalent</span>
            </div>
            {!brokerTurnoverStack || brokerTurnoverStack.data.length === 0 ? (
              <EmptyState message="No broker turnover recorded for this range." />
            ) : (
              <div className="card ta-chart-card">
                <StackedBarChart data={brokerTurnoverStack.data} legend={brokerTurnoverStack.legend} formatValue={(v) => formatUsdCompact(v)} />
              </div>
            )}
          </TabPanel>

          <TabPanel tabKey="turnover" active={activeTab}>
            <div className="ta-panel-head">
              <h2 className="section-title" style={{ margin: 0 }}>Consolidated turnover</h2>
              <div className="segmented segmented--sm" role="tablist" aria-label="Currency view">
                <button
                  type="button"
                  role="tab"
                  aria-selected={useUsd}
                  className={`segmented__option ${useUsd ? "segmented__option--active" : ""}`}
                  onClick={() => setUseUsd(true)}
                >
                  USD equivalent
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!useUsd}
                  className={`segmented__option ${!useUsd ? "segmented__option--active" : ""}`}
                  onClick={() => setUseUsd(false)}
                >
                  Local currency
                </button>
              </div>
            </div>
            <p className="notice-box">
              {useUsd
                ? "Every cell is already USD, so column and row totals are both safe to sum."
                : "Each market column keeps its own currency — the Total row sums safely within a column, but never sum across columns."}
            </p>
            {turnoverPivot && (
              (useUsd ? turnoverPivot.usd : turnoverPivot.local).brokers.length === 0 ? (
                <EmptyState message="No turnover recorded for this range." />
              ) : (
                <div className="data-table-scroll ta-pivot-card">
                  <table className="pivot-table">
                    <thead>
                      <tr>
                        <th>Broker</th>
                        {analysisMarkets.map((m) => <th key={m} style={{ textAlign: "right" }}>{m}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {(useUsd ? turnoverPivot.usd : turnoverPivot.local).brokers.map((row) => (
                        <tr key={row.broker}>
                          <td>{row.broker}</td>
                          {analysisMarkets.map((m) => (
                            <td key={m} style={{ textAlign: "right" }} className="mono">
                              {row.values[m] ? (useUsd ? formatCurrency(row.values[m]) : formatDecimal(row.values[m])) : "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr className="pivot-table__total-row">
                        <td>Total</td>
                        {analysisMarkets.map((m) => (
                          <td key={m} style={{ textAlign: "right" }} className="mono">
                            {useUsd ? formatCurrency(turnoverPivot.usd.totals[m]) : formatDecimal(turnoverPivot.local.totals[m])}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )
            )}

            <div className="ta-panel-head" style={{ marginTop: 24 }}>
              <h2 className="section-title" style={{ margin: 0 }}>Broker grouping applied</h2>
              <span className="ta-panel-head__note">Standing reference · independent of the range above</span>
            </div>
            {bundle.brokerGrouping.length === 0 ? (
              <EmptyState message="No broker grouping configured." />
            ) : (
              <div className="grouping-chip-grid">
                {bundle.brokerGrouping.map((g) => (
                  <div className="grouping-chip" key={g.groupLabel}>
                    <span className="grouping-chip__label">{g.groupLabel}</span>
                    <span className="grouping-chip__codes mono">{g.rawCodes.join(" + ")}</span>
                  </div>
                ))}
              </div>
            )}
          </TabPanel>
        </>
      )}

      {!query.isPending && !query.isError && !bundle && (
        <EmptyState message="No analysis data available for the selected filters." />
      )}
    </div>
  );
}
