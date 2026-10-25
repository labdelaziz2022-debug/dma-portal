import { DataFreshness } from "./DataFreshness";
import type { ReactNode } from "react";

const SCREEN_DESCRIPTIONS: Record<string, string> = {
  Overview: "Live routing health, execution flow, and the metrics that need your attention.",
  "Team Tasks": "Assign operational work, manage deadlines, and keep team ownership visible.",
  Investigation: "Collect linked evidence and prepare a clear operational handoff.",
  "Account Codes": "Reconcile uploaded lists, find market-aware setup gaps, and monitor duplicate client code slots.",
  "DMA Orders": "Search, filter, and inspect every order across your authorized DMA scope.",
  "Broker & Client Analysis": "Explore client execution by broker, security and market.",
  "ATDL Trade Analysis": "Analyze PostTrade executions, ISIN coverage and latest-rate USD turnover.",
  "DMA Trade Analysis": "Understand broker flow, market concentration, and turnover at a glance.",
  "DMA Performance": "Monitor throughput and round-trip latency across every connected service.",
  "Service Monitoring": "Watch connectivity, respond to outages and investigate service history.",
  "Manage Services": "Maintain endpoints, service categories and monitoring policies.",
  "Card Monitor": "Watch imported DMA checks, investigate new rows, and acknowledge operational alerts.",
  "Monitoring cards": "Track active checks, investigate changing values, and act on new alerts.",
  "Inbound Router": "Track incoming messages, routing decisions, and mapping health in real time.",
  "B2Broker Workspace": "Explore broker profiles, routing rules, limits, and market configuration.",
  "DMA Securities": "Search the standalone production security master with Bloomberg-first identifiers.",
  "Business Logic": "The operating rules that govern identity, entitlement, and routing behavior.",
  "Access Control": "Manage workspace visibility, monitoring-card policies, client groups, and refresh schedules.",
};

interface ScreenHeaderProps {
  title: string;
  lastUpdatedUtc: string | null | undefined;
  isRefreshing: boolean;
  onRefresh: () => void;
  children?: ReactNode;
  error?:boolean;
}

/** "Last updated · this page" + refresh button, per-screen. Always render
 * this from the screen's OWN query result so refreshing one screen never
 * touches another's timestamp. */
export function ScreenHeader({
  title,
  lastUpdatedUtc,
  isRefreshing,
  onRefresh,
  children,
  error,
}: ScreenHeaderProps) {
  return (
    <div className="screen-header">
      <div className="screen-header__title-row">
        <div className="screen-header__heading">
          <div className="screen-header__eyebrow">
            <span aria-hidden="true" />
            Operations control center
          </div>
          <h1 className="screen-title">{title}</h1>
          <p className="screen-header__description">{SCREEN_DESCRIPTIONS[title] ?? "DMA operations workspace"}</p>
        </div>
        <div className="screen-header__actions">
          <div className="screen-header__updated">
            <DataFreshness screenTitle={title} updatedAtUtc={lastUpdatedUtc} fetching={isRefreshing} error={error}/>
          </div>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-busy={isRefreshing}
          >
            {isRefreshing ? (
              <>
                <span className="spinner" aria-hidden="true" /> Refreshing…
              </>
            ) : (
              <>
                <svg className="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M20 11a8 8 0 1 0-2.3 5.7" />
                  <path d="M20 5v6h-6" />
                </svg>
                Refresh data
              </>
            )}
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
