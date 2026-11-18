import {useInstantFilters} from '../lib/useInstantFilters';
import {brokerConnectionGroups} from '../lib/brokerConnectionGroups';
import {PortalSelect} from '../components/PortalSelect';
import {useBrokerIdentities} from '../lib/useBrokerIdentities';
import { SearchField } from "../components/SearchField";
import { BrokerConfigurationManager } from '../components/BrokerConfigurationManager';
import { describeActiveFilters } from "../lib/filterSummary";
import { OperationsFilters, OperationsExport } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  fetchB2BrokerDetail,
  fetchB2BrokerReference,
  searchB2Brokers,
  type B2BrokerSearchParams,
} from "../api/screens/b2broker";
import { queryKeys } from "../api/queryKeys";
import { useScreenQuery, STALE_TIME } from "../lib/useScreenQuery";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { ErrorBanner } from "../components/ErrorBanner";
import { EmptyState } from "../components/EmptyState";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { Badge, toneForStatus } from "../components/Badge";
import { Tabs, TabPanel } from "../components/Tabs";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { formatBoolean, formatDecimal, formatNumber } from "../lib/format";
import { ApiError } from "../api/client";
import type {
  B2BrokerFixTemplateRow,
  B2BrokerMarketConfigRow,
  ConfigKeyRow,
  MarketBehaviorRow,
  MarketLimitRow,
  MatchingCriteriaRow,
  RoutingMappingRow,
} from "../api/types";

const EMPTY_FILTERS: B2BrokerSearchParams = {};

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "fix-templates", label: "FIX templates" },
  { key: "configuration", label: "Configuration" },
  { key: "behavior", label: "Behavior & matching" },
  { key: "routing", label: "Routing" },
  { key: "limits", label: "Market limits" },
];

interface FixTemplateGroup {
  key: string;
  category: string;
  template: B2BrokerFixTemplateRow;
  logicalValues: B2BrokerFixTemplateRow[];
}

function groupFixTemplates(rows: readonly B2BrokerFixTemplateRow[]): FixTemplateGroup[] {
  const groups = new Map<string, FixTemplateGroup>();
  rows.forEach((row) => {
    const key = `${row.b2bBrokerFixTemplateId}-${row.fixMessageTemplateId}`;
    const existing = groups.get(key);
    if (existing) {
      existing.logicalValues.push(row);
      return;
    }
    groups.set(key, {
      key,
      category: row.templateTypeName || `Template type ${row.fixMessageTemplateTypeId}`,
      template: row,
      logicalValues: [row],
    });
  });
  return [...groups.values()].sort((left, right) =>
    left.category.localeCompare(right.category)
      || (left.template.templateName ?? "").localeCompare(right.template.templateName ?? "")
      || Number(left.template.fixMessageTemplateId) - Number(right.template.fixMessageTemplateId),
  );
}

export function B2BrokerPage() {
  const brokerDirectory=useBrokerIdentities();
  const [searchParams] = useSearchParams();
  const [draft, setDraft] = useState<B2BrokerSearchParams>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<B2BrokerSearchParams>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("b2bBrokerId"));
  const [pane,setPane]=useState<'connections'|'details'>(()=>selectedId?'details':'connections');
  useInstantFilters(draft,value=>{if(JSON.stringify(filters)===JSON.stringify(value))return;setFilters(value);setPane('connections');});
  const [activeTab, setActiveTab] = useState("overview");
  const [configSearch, setConfigSearch] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateCategory, setTemplateCategory] = useState("all");
  const [templateView, setTemplateView] = useState<"grouped" | "raw">("grouped");

  const referenceQuery = useScreenQuery({
    queryKey: queryKeys.b2brokerReference(),
    queryFn: fetchB2BrokerReference,
    staleTime: STALE_TIME.reference,
  });

  const searchQuery = useScreenQuery({
    queryKey: queryKeys.b2brokerSearch(filters),
    queryFn: (signal) => searchB2Brokers(filters, signal),
    staleTime: STALE_TIME.reporting,
    enabled: referenceQuery.isSuccess,
    screenKey: "b2broker",
    retainPreviousData:true,
  });

  const detailQuery = useScreenQuery({
    queryKey: queryKeys.b2brokerDetail(selectedId ?? ""),
    queryFn: (signal) => fetchB2BrokerDetail(selectedId ?? "", signal),
    staleTime: STALE_TIME.reporting,
    enabled: !!selectedId,
  });

  const reference = referenceQuery.data?.data[0];
  const results = searchQuery.data?.data ?? [];
  const detail = detailQuery.data?.data[0];
  const connectionGroups=brokerConnectionGroups(results,brokerDirectory.rows);


  const filteredConfig = useMemo(() => {
    if (!detail) return [];
    const needle = configSearch.trim().toLowerCase();
    if (!needle) return detail.configKeys;
    return detail.configKeys.filter((row) =>
      [row.key, row.value, row.description].some((value) => value.toLowerCase().includes(needle)),
    );
  }, [configSearch, detail]);

  const filteredMarketConfig = useMemo(() => {
    if (!detail) return [];
    const needle = configSearch.trim().toLowerCase();
    if (!needle) return detail.marketConfig;
    return detail.marketConfig.filter((row) =>
      [row.market, row.setting, row.value].some((value) => value.toLowerCase().includes(needle)),
    );
  }, [configSearch, detail]);

  const fixTemplateGroups = useMemo(() => groupFixTemplates(detail?.fixTemplates ?? []), [detail]);

  const templateCategories = useMemo(
    () => [...new Set(fixTemplateGroups.map((group) => group.category))].sort((left, right) => left.localeCompare(right)),
    [fixTemplateGroups],
  );

  const filteredFixTemplateGroups = useMemo(() => {
    const needle = templateSearch.trim().toLowerCase();
    return fixTemplateGroups.filter((group) =>
      (templateCategory === "all" || group.category === templateCategory)
      && (!needle || group.logicalValues.some((row) =>
        Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(needle)),
      )),
    );
  }, [fixTemplateGroups, templateCategory, templateSearch]);

  const filteredFixTemplates = useMemo(
    () => filteredFixTemplateGroups.flatMap((group) => group.logicalValues),
    [filteredFixTemplateGroups],
  );

  const categorizedFixTemplateGroups = useMemo(() => {
    const categories = new Map<string, FixTemplateGroup[]>();
    filteredFixTemplateGroups.forEach((group) => {
      const existing = categories.get(group.category) ?? [];
      existing.push(group);
      categories.set(group.category, existing);
    });
    return [...categories.entries()];
  }, [filteredFixTemplateGroups]);

  const configColumns: ColumnDef<ConfigKeyRow>[] = [
    { key: "key", label: "Configuration key", monospace: true, render: (row) => row.key, sortAccessor: (row) => row.key },
    { key: "value", label: "Effective value", monospace: true, render: (row) => <strong>{row.value}</strong> },
    {
      key: "source",
      label: "Source",
      render: (row) => (
        <Badge tone={row.description.startsWith("Broker override") ? "info" : "neutral"}>{row.description}</Badge>
      ),
    },
  ];

  const marketConfigColumns: ColumnDef<B2BrokerMarketConfigRow>[] = [
    { key: "market", label: "Market", monospace: true, render: (row) => row.market, sortAccessor: (row) => row.market },
    { key: "setting", label: "Setting", monospace: true, render: (row) => row.setting },
    { key: "value", label: "State", render: (row) => <Badge tone="good">{row.value}</Badge> },
  ];

  const behaviorColumns: ColumnDef<MarketBehaviorRow>[] = [
    { key: "market", label: "Market", monospace: true, render: (row) => row.market, sortAccessor: (row) => row.market },
    { key: "behavior", label: "Custom behavior", render: (row) => row.behavior },
    { key: "value", label: "State", render: (row) => <Badge tone="good">{row.value}</Badge> },
  ];

  const matchingColumns: ColumnDef<MatchingCriteriaRow>[] = [
    { key: "field", label: "Matching field", render: (row) => row.field },
    { key: "criteria", label: "Resolved criteria", monospace: true, render: (row) => row.criteria },
  ];

  const routingColumns: ColumnDef<RoutingMappingRow>[] = [
    { key: "router", label: "Router", render: (row) => <span className="router-pill">{row.router}</span> },
    { key: "marketCode", label: "Market code", monospace: true, render: (row) => row.marketCode },
    { key: "targetSystem", label: "Target system", render: (row) => row.targetSystem },
    {
      key: "status",
      label: "Validation",
      render: (row) => <Badge tone={toneForStatus(row.status)}>{row.status}</Badge>,
    },
  ];

  const limitColumns: ColumnDef<MarketLimitRow>[] = [
    { key: "market", label: "Market", monospace: true, render: (row) => row.market, sortAccessor: (row) => row.market },
    {
      key: "maxQuantity",
      label: "Max quantity / trade",
      align: "right",
      render: (row) => formatNumber(row.maxQuantityPerTrade),
      sortAccessor: (row) => row.maxQuantityPerTrade,
    },
    {
      key: "maxAmount",
      label: "Max amount / trade",
      align: "right",
      render: (row) => formatDecimal(row.maxAmountPerTrade),
      sortAccessor: (row) => row.maxAmountPerTrade,
    },
    {
      key: "minorCurrency",
      label: "Minor currency",
      render: (row) => <Badge tone={row.useMinorCurrency ? "info" : "neutral"}>{formatBoolean(row.useMinorCurrency)}</Badge>,
    },
  ];

  const fixTemplateColumns: ColumnDef<B2BrokerFixTemplateRow>[] = [
    { key: "assignmentId", label: "Assignment ID", monospace: true, render: (row) => row.b2bBrokerFixTemplateId, sortAccessor: (row) => Number(row.b2bBrokerFixTemplateId) },
    { key: "brokerId", label: "B2Broker ID", monospace: true, render: (row) => row.b2bBrokerId, sortAccessor: (row) => Number(row.b2bBrokerId) },
    { key: "templateTypeId", label: "Template type ID", monospace: true, render: (row) => row.fixMessageTemplateTypeId, sortAccessor: (row) => Number(row.fixMessageTemplateTypeId) },
    { key: "templateId", label: "Template ID", monospace: true, render: (row) => row.fixMessageTemplateId, sortAccessor: (row) => Number(row.fixMessageTemplateId) },
    { key: "templateType", label: "Template type", render: (row) => row.templateTypeName ?? "—", sortAccessor: (row) => row.templateTypeName ?? "" },
    { key: "fixMessageType", label: "FIX message type", monospace: true, render: (row) => <Badge tone="info">{row.fixMessageType ?? "—"}</Badge>, sortAccessor: (row) => row.fixMessageType ?? "" },
    { key: "resolvedTemplateId", label: "Resolved template ID", monospace: true, render: (row) => row.resolvedTemplateId ?? "—" },
    { key: "templateName", label: "Template name", render: (row) => row.templateName ?? "—", sortAccessor: (row) => row.templateName ?? "" },
    { key: "templateDescription", label: "Template description", render: (row) => row.templateDescription ?? "—" },
    { key: "logicalValueId", label: "Logical value ID", monospace: true, render: (row) => row.logicalValueId ?? "—" },
    { key: "logicalTemplateId", label: "Logical template ID", monospace: true, render: (row) => row.logicalTemplateId ?? "—" },
    { key: "tag", label: "FIX tag", monospace: true, render: (row) => row.tag ? <strong>{row.tag}</strong> : "—", sortAccessor: (row) => Number(row.tag ?? -1) },
    { key: "logicalMeaningId", label: "Meaning link ID", monospace: true, render: (row) => row.logicalMeaningId ?? "—" },
    { key: "resolvedMeaningId", label: "Resolved meaning ID", monospace: true, render: (row) => row.resolvedMeaningId ?? "—" },
    { key: "meaning", label: "Logical meaning", render: (row) => row.meaning ?? "—", sortAccessor: (row) => row.meaning ?? "" },
    { key: "format", label: "Format", monospace: true, render: (row) => row.format ?? "—" },
  ];

  const refreshing = referenceQuery.isRefreshing || searchQuery.isRefreshing || detailQuery.isRefreshing;

  return (
    <div className="ops-screen operations-workspace b2broker-workspace">
      <ScreenHeader
        title="B2Broker Workspace"
        error={searchQuery.isError||detailQuery.isError}
        lastUpdatedUtc={detailQuery.data?.lastUpdatedUtc ?? searchQuery.data?.lastUpdatedUtc}
        isRefreshing={refreshing}
        onRefresh={() => {
          referenceQuery.refresh();
          searchQuery.refresh();
          if (selectedId) detailQuery.refresh();
        }}
      />

      <section className="broker-summary" aria-label="B2Broker connection summary"><span>Total connections <strong>{formatNumber(reference?.total)}</strong></span><span>Active <strong>{formatNumber(reference?.active)}</strong></span><span>Suspended <strong>{formatNumber(reference?.suspended)}</strong></span><span>Matching <strong>{searchQuery.isError?'Unavailable':formatNumber(results.length)}</strong></span></section>
      <section className="ops-panel broker-search-panel">
<OperationsFilters defaultOpen count={searchQuery.isError?undefined:results.length} active={describeActiveFilters(filters,{query:"Search",hubId:"Hub",status:"State",marketCodeType:"Code type",brokerId:"Broker ID",brokerCode:"Code",internationalBrokerName:"IB name",internationalBrokerId:"IB number",fundManager:"Fund manager"})} onReset={()=>{setDraft(EMPTY_FILTERS);setFilters(EMPTY_FILTERS);setPane('connections');}}>
        <form
          className="ops-filter-panel ops-filter-panel--broker"
          onSubmit={(event) => {
            event.preventDefault();
            setFilters(draft);setPane('connections');
          }}
        >
          <label className="field ops-filter--wide">
            <span className="field__label">Connection search</span>
            <SearchField label="Connection search" value={draft.query??''} onChange={value=>setDraft(current=>({...current,query:value||undefined}))} placeholder="Search across connection and parent identities"/>
          </label>
          {([{key:'brokerId',label:'B2Broker ID',placeholder:'1092, 1093'},{key:'brokerCode',label:'Connection code',placeholder:'CAPINV, UBS'},{key:'internationalBrokerName',label:'IB name',placeholder:'International broker name'},{key:'internationalBrokerId',label:'IB number',placeholder:'40, 41'},{key:'fundManager',label:'Fund manager',placeholder:'Fund manager name'}] as const).map(field=><label className="field" key={field.key}><span className="field__label">{field.label}</span><SearchField label={field.label} value={draft[field.key]??''} onChange={value=>setDraft(current=>({...current,[field.key]:value||undefined}))} placeholder={field.placeholder}/></label>)}
          <label className="field">
            <span className="field__label">Hub</span>
            <PortalSelect
              value={draft.hubId ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, hubId: event.target.value || undefined }))}
            >
              <option value="">All available hubs</option>
              {reference?.hubs.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Connection state</span>
            <PortalSelect
              value={draft.status ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, status: (event.target.value || undefined) as B2BrokerSearchParams["status"] }))}
            >
              <option value="">All states</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </PortalSelect>
          </label>
          <label className="field">
            <span className="field__label">Market code type</span>
            <PortalSelect
              value={draft.marketCodeType ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, marketCodeType: event.target.value || undefined }))}
            >
              <option value="">All available types</option>
              {reference?.marketCodeTypes.map((type) => <option key={type.id} value={type.name}>{type.name}</option>)}
            </PortalSelect>
          </label>
          <div className="ops-filter-panel__actions">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setDraft(EMPTY_FILTERS);
                setFilters(EMPTY_FILTERS);setPane('connections');
              }}
            >
              Clear
            </button>
            <span className="instant-search-hint">Updates as you type</span>
          </div>
        </form>
</OperationsFilters>
      </section>

      {searchQuery.isError && (
        <ErrorBanner
          message={searchQuery.error instanceof ApiError ? searchQuery.error.message : "Failed to load B2Broker connections."}
          onRetry={searchQuery.refresh}
        />
      )}
      {referenceQuery.isError && <ErrorBanner message="Broker reference data is unavailable. Retry to reload the available hubs and brokers." onRetry={referenceQuery.refresh} />}
      {searchQuery.data?.warnings?.map(warning=><p className="warnings-note" role="status" key={warning}>{warning}</p>)}
      {searchQuery.isPending && !referenceQuery.isError && <LoadingSkeleton rows={6} />}

      {!searchQuery.isPending && (
        <div className={`broker-workspace broker-workspace--${pane}`}>
          <div className="broker-pane-switch" role="group" aria-label="Broker workspace view"><button type="button" className="btn btn--secondary" aria-pressed={pane==='connections'} onClick={()=>setPane('connections')}>Connections · {results.length}</button><button type="button" className="btn btn--secondary" aria-pressed={pane==='details'} disabled={!selectedId} onClick={()=>setPane('details')}>Selected connection</button>{pane==='details'&&<button type="button" className="btn btn--ghost" onClick={()=>setPane('connections')}>← Back to connections</button>}</div>
          <aside className="broker-directory" aria-label="B2Broker results" hidden={pane!=='connections'}>
            <div className="broker-directory__heading">
              <div>
                <span>Connections</span>
                <strong>{formatNumber(results.length)}</strong>
              </div>
              <small>Select one to inspect</small>
            </div>
            {searchQuery.isError||referenceQuery.isError ? <p className="broker-directory__error" role="status">Connections could not be loaded. Your search fields remain available above; retry the failed request.</p> : results.length === 0 ? (
              <EmptyState message={searchQuery.data?.warnings?.length?"No connection ID/code matches in the available data. Review the source warning above or change the filters.":"No B2Broker connections match these filters."} />
            ) : (
              <div className="broker-directory__list">
                {connectionGroups.map(group=><details className="broker-connection-group" key={group.key} name="broker-connections"><summary><span className="broker-connection-group__names"><strong>{group.broker}</strong><span>{group.manager}</span></span><small>{group.connections.length} connection{group.connections.length===1?'':'s'}</small></summary>{group.connections.map((broker) => (
                  <button
                    key={broker.b2bBrokerId}
                    type="button"
                    className={`broker-directory__item${selectedId === broker.b2bBrokerId ? " broker-directory__item--active" : ""}`}
                    onClick={() => {
                      setSelectedId(broker.b2bBrokerId);setPane('details');
                      setActiveTab("overview");
                      setTemplateSearch("");
                      setTemplateCategory("all");
                    }}
                  >
                    <span className="broker-directory__avatar">{broker.code.slice(0, 2).toUpperCase()}</span>
                    <span className="broker-directory__identity">
                      <strong className="mono">{broker.code}</strong>
                      <small>{broker.hub} · ID {broker.b2bBrokerId}</small>
                    </span>
                    <Badge tone={broker.suspended ? "warn" : "good"}>{broker.suspended ? "Suspended" : "Active"}</Badge>
                  </button>
                ))}</details>)}
              </div>
            )}
          </aside>

          <section className="broker-detail" hidden={pane!=='details'}>
            {!selectedId && <EmptyState message="Select a connection to inspect its production configuration." />}
            {detailQuery.isError && (
              <ErrorBanner
                message={detailQuery.error instanceof ApiError ? detailQuery.error.message : "Failed to load B2Broker detail."}
                onRetry={detailQuery.refresh}
              />
            )}
            {selectedId && detailQuery.isPending && <LoadingSkeleton variant="block" />}

            {detail && (
              <>
                <div className="broker-hero">
                  <div className="broker-hero__identity">
                    <span>{detail.profile.code.slice(0, 2).toUpperCase()}</span>
                    <div>
                      <small>Connection / Tag 115</small>
                      <h2 className="mono">{detail.profile.code}</h2>{brokerDirectory.label(detail.profile.code)!==detail.profile.code&&<p>{brokerDirectory.label(detail.profile.code).slice(detail.profile.code.length+3)}</p>}
                      <p>B2Broker ID {detail.profile.b2bBrokerId}</p>
                    </div>
                  </div>
                  <Badge tone={detail.profile.suspended ? "warn" : "good"}>
                    {detail.profile.suspended ? "Suspended" : "Active"}
                  </Badge>
                </div>

                <div className="operations-result-actions"><OperationsExport rows={activeTab==='fix-templates'?filteredFixTemplates:activeTab==='configuration'?[...filteredConfig,...filteredMarketConfig]:activeTab==='behavior'?[...detail.marketBehaviors,...detail.matchingCriteria]:activeTab==='routing'?detail.routingMappings:activeTab==='limits'?detail.marketLimits:[detail.profile]} filename={`dma-broker-${activeTab}.csv`} label="Export loaded tab" /></div>
                <div className="broker-profile-grid">
                  <div><span>Hub</span><strong>{detail.profile.hub}</strong><small className="mono">{detail.profile.hubCode}</small></div>
                  <div><span>Market code</span><strong>{detail.profile.marketCodeType}</strong><small>matching convention</small></div>
                  <div><span>FIX version</span><strong className="mono">{detail.profile.fixProtocolVersion}</strong><small>connection protocol</small></div>
                  <div><span>Currency reply</span><strong>{formatBoolean(detail.profile.replyWithCurrencyIsoCode)}</strong><small>ISO currency code</small></div>
                </div>

                <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />

                <div className="broker-tab-panel">
                  <TabPanel tabKey="overview" active={activeTab}>
                    <div className="broker-overview-grid">
                      <article><span>Configuration keys</span><strong>{formatNumber(detail.configKeys.length)}</strong><small>effective values</small></article>
                      <article><span>FIX template values</span><strong>{formatNumber(detail.fixTemplates.length)}</strong><small>joined template rows</small></article>
                      <article><span>Market settings</span><strong>{formatNumber(detail.marketConfig.length)}</strong><small>enabled entries</small></article>
                      <article><span>Routing rules</span><strong>{formatNumber(detail.routingMappings.length)}</strong><small>resolved mappings</small></article>
                      <article><span>Market limits</span><strong>{formatNumber(detail.marketLimits.length)}</strong><small>configured markets</small></article>
                    </div>
                    <div className="ops-callout">
                      <strong>Live DMA configuration</strong>
                      <p>This profile is read directly from DMA. Connection details are intentionally independent from the Securities directory.</p>
                      <BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="market-code-type" label="Edit market identifier code type"/>
                    </div>
                  </TabPanel>

                  <TabPanel tabKey="fix-templates" active={activeTab}>
                    <BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="fix-templates" label="Manage FIX assignments"/>
                    <div className="broker-fix-template-intro">
                      <div>
                        <span>Message construction</span>
                        <strong>Broker FIX templates</strong>
                        <small>Read each template by message category, then review its tag rules and meanings.</small>
                      </div>
                      <div className="broker-fix-template-intro__stats">
                        <strong>{filteredFixTemplateGroups.length}</strong>
                        <small>templates · {filteredFixTemplates.length} tag rows</small>
                      </div>
                    </div>
                    <div className="broker-template-toolbar">
                      <label className="field">
                        <span className="field__label">Search templates</span>
                        <input
                          value={templateSearch}
                          onChange={(event) => setTemplateSearch(event.target.value)}
                          placeholder="Name, message type, FIX tag, meaning, format, or ID…"
                        />
                      </label>
                      <label className="field">
                        <span className="field__label">Message category</span>
                        <PortalSelect value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)}>
                          <option value="all">All categories</option>
                          {templateCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                        </PortalSelect>
                      </label>
                      <div className="broker-template-view" aria-label="FIX template view">
                        <button type="button" className={templateView === "grouped" ? "broker-template-view__button broker-template-view__button--active" : "broker-template-view__button"} aria-pressed={templateView === "grouped"} onClick={() => setTemplateView("grouped")}>Readable view</button>
                        <button type="button" className={templateView === "raw" ? "broker-template-view__button broker-template-view__button--active" : "broker-template-view__button"} aria-pressed={templateView === "raw"} onClick={() => setTemplateView("raw")}>Raw fields</button>
                      </div>
                    </div>

                    {filteredFixTemplateGroups.length === 0 && (
                      <EmptyState message={detail.fixTemplates.length ? "No FIX templates match these filters." : "No FIX templates are assigned to this connection."} />
                    )}

                    {templateView === "grouped" && categorizedFixTemplateGroups.length > 0 && (
                      <div className="broker-template-categories">
                        {categorizedFixTemplateGroups.map(([category, groups]) => (
                          <section key={category} className="broker-template-category">
                            <header className="broker-template-category__header">
                              <span className="broker-template-category__mark">{category.slice(0, 1).toUpperCase()}</span>
                              <div>
                                <h3>{category}</h3>
                                <p>{groups.length} template{groups.length === 1 ? "" : "s"} · {groups.reduce((total, group) => total + group.logicalValues.length, 0)} tag rows</p>
                              </div>
                            </header>
                            <div className="broker-template-category__grid">
                              {groups.map((group) => {
                                const template = group.template;
                                const logicalValues = group.logicalValues.filter((row) => row.logicalValueId !== null);
                                return (
                                  <article key={group.key} className="broker-template-card">
                                    <header className="broker-template-card__header">
                                      <div>
                                        <div className="broker-template-card__badges">
                                          <Badge tone="info">MsgType {template.fixMessageType ?? "—"}</Badge>
                                          <span>Type {template.fixMessageTemplateTypeId}</span>
                                        </div>
                                        <h4>{template.templateName ?? `Template ${template.fixMessageTemplateId}`}</h4>
                                        {template.templateDescription && <p>{template.templateDescription}</p>}
                                      </div>
                                      <span className="broker-template-card__count"><strong>{logicalValues.length}</strong><small>tag rules</small></span>
                                    </header>
                                    <dl className="broker-template-card__identity">
                                      <div><dt>Assignment</dt><dd>#{template.b2bBrokerFixTemplateId}</dd></div>
                                      <div><dt>Template</dt><dd>#{template.fixMessageTemplateId}</dd></div>
                                      <div><dt>Resolved template</dt><dd>{template.resolvedTemplateId ? `#${template.resolvedTemplateId}` : "—"}</dd></div>
                                    </dl>
                                    {logicalValues.length > 0 ? (
                                      <div className="broker-template-rules">
                                        {logicalValues.map((row) => (
                                          <div key={row.logicalValueId ?? `${group.key}-${row.tag}`} className="broker-template-rule">
                                            <span className="broker-template-rule__tag">Tag {row.tag ?? "—"}</span>
                                            <div>
                                              <strong>{row.meaning ?? "No logical meaning"}</strong>
                                              <span>{row.format || "No format override"}</span>
                                              <small>Logical value #{row.logicalValueId ?? "—"} · meaning #{row.resolvedMeaningId ?? row.logicalMeaningId ?? "—"} · template #{row.logicalTemplateId ?? "—"}</small>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <p className="broker-template-card__empty">No logical tag rules are configured for this template.</p>
                                    )}
                                  </article>
                                );
                              })}
                            </div>
                          </section>
                        ))}
                      </div>
                    )}

                    {templateView === "raw" && filteredFixTemplates.length > 0 && (
                      <div className="broker-fix-template-table">
                        <DataTable columns={fixTemplateColumns} rows={filteredFixTemplates} getRowId={(row) => `${row.b2bBrokerFixTemplateId}-${row.logicalValueId ?? "template"}`} caption="B2Broker FIX templates and logical values" />
                      </div>
                    )}
                  </TabPanel>

                  <TabPanel tabKey="configuration" active={activeTab}>
                    <div className="broker-maintenance-actions"><BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="configuration" label="Manage connection overrides"/><BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="market-configuration" label="Manage market settings"/></div>
                    <label className="field broker-config-search">
                      <span className="field__label">Filter configuration</span>
                      <SearchField label="Filter configuration" value={configSearch} onChange={setConfigSearch} placeholder="Search key, effective value, market, or setting…"/>
                    </label>
                    <div className="broker-section-heading">
                      <div><span>Connection configuration</span><strong>{filteredConfig.length}</strong></div>
                    </div>
                    {filteredConfig.length ? (
                      <DataTable columns={configColumns} rows={filteredConfig} getRowId={(row) => row.key} caption="Connection configuration" />
                    ) : (
                      <EmptyState message="No connection configuration matches this filter." />
                    )}
                    <div className="broker-section-heading broker-section-heading--spaced">
                      <div><span>Market configuration</span><strong>{filteredMarketConfig.length}</strong></div>
                    </div>
                    {filteredMarketConfig.length ? (
                      <DataTable
                        columns={marketConfigColumns}
                        rows={filteredMarketConfig}
                        getRowId={(row) => `${row.market}-${row.setting}`}
                        caption="Market configuration"
                      />
                    ) : (
                      <EmptyState message="No market configuration matches this filter." />
                    )}
                  </TabPanel>

                  <TabPanel tabKey="behavior" active={activeTab}>
                    <BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="behavior" label="Manage market behaviours"/>
                    <div className="broker-section-heading"><div><span>Custom market behavior</span><strong>{detail.marketBehaviors.length}</strong></div></div>
                    {detail.marketBehaviors.length ? (
                      <DataTable
                        columns={behaviorColumns}
                        rows={detail.marketBehaviors}
                        getRowId={(row) => `${row.market}-${row.behavior}`}
                        caption="Market behavior"
                      />
                    ) : (
                      <EmptyState message="No custom market behavior is configured." />
                    )}
                    <div className="broker-section-heading broker-section-heading--spaced"><div><span>Matching criteria</span><strong>{detail.matchingCriteria.length}</strong></div></div>
                    {detail.matchingCriteria.length ? (
                      <DataTable
                        columns={matchingColumns}
                        rows={detail.matchingCriteria}
                        getRowId={(row) => row.field}
                        caption="Matching criteria"
                      />
                    ) : (
                      <EmptyState message="No matching criteria are configured." />
                    )}
                  </TabPanel>

                  <TabPanel tabKey="routing" active={activeTab}>
                    {detail.routingMappings.length ? (
                      <DataTable
                        columns={routingColumns}
                        rows={detail.routingMappings}
                        getRowId={(row) => `${row.router}-${row.marketCode}-${row.targetSystem}`}
                        caption="Routing mappings"
                      />
                    ) : (
                      <EmptyState message="No routing mappings are configured for this connection." />
                    )}
                  </TabPanel>

                  <TabPanel tabKey="limits" active={activeTab}>
                    <BrokerConfigurationManager brokerId={detail.profile.b2bBrokerId} brokerCode={detail.profile.code} section="limits" label="Manage market limits"/>
                    {detail.marketLimits.length ? (
                      <DataTable
                        columns={limitColumns}
                        rows={detail.marketLimits}
                        getRowId={(row) => row.market}
                        caption="Market limits"
                      />
                    ) : (
                      <EmptyState message="No market limits are configured for this connection." />
                    )}
                  </TabPanel>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
