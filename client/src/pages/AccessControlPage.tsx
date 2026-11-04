import {PortalSelect} from '../components/PortalSelect';
import "../components/OperationsWorkspace.css";
import {PortalApiManagement} from "../components/PortalApiManagement";
import { DatabaseConnectionPanel } from "../components/DatabaseConnectionPanel";
import { UserAdministration } from "../components/UserAdministration";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createClientListGroup,
  deleteClientListGroup,
  fetchClientListGroups,
  fetchRoleMatrix,
  updateRoleMatrix,
} from "../api/screens/accessControl";
import { queryKeys } from "../api/queryKeys";
import { STALE_TIME } from "../lib/useScreenQuery";
import { OperationsHeader as ScreenHeader } from "../components/OperationsWorkspace";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { EmptyState } from "../components/EmptyState";
import { AutoRefreshSettings } from "../components/AutoRefreshSettings";
import { MonitoringAdminPanel } from "../components/MonitoringAdminPanel";
import { ApiError } from "../api/client";
import type { ClientListGroup, Role, RoleMatrix, ScreenKey } from "../api/types";
import { fetchUserSettings, updateUserSettings } from "../api/screens/userSettings";
import { useSearchParams } from "react-router-dom";
import "./AccessControlPage.css";
import { useAuth } from "../context/AuthContext";
import { ROUTE_DEFS } from "../routeConfig";
import {
  AUTO_REFRESH_SCREENS,
  getScreenAutoRefreshConfig,
  setScreenAutoRefreshConfig,
  type AutoRefreshConfig,
} from "../lib/autoRefresh";

const ROLES: Role[] = ["admin", "et_member", "brokerage_support"];

function emptyGroupDraft(): Omit<ClientListGroup, "id"> {
  return { name: "", side: "sell", groupingKey: "IB", rawCodes: [] };
}

export function AccessControlPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const section = params.has('monitorCardId') ? 'monitoring' : params.get('section') ?? 'permissions';
  const sections = [...(user?.isSuperAdmin ? [{id:'users',label:'Users & sign-in',hint:'Manage AD access'},{id:'database',label:'Database',hint:'Test Windows connection'}] : []),{id:'apis',label:'APIs & integrations',hint:'Endpoints & credentials'},{id:'permissions',label:'Screen permissions',hint:'Control role access'},{id:'monitoring',label:'Cards & alerts',hint:'Schedules, sounds & rules'},{id:'groups',label:'Broker groups',hint:'Manage client lists'},{id:'refresh',label:'Refresh schedules',hint:'Your screen refresh settings'}];
  const [screenSearch, setScreenSearch] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const roleLabel = (role: Role) => ({admin:'Administrator',et_member:'ET team',brokerage_support:'Brokerage support'})[role];

  const matrixQuery = useQuery({
    queryKey: queryKeys.roleMatrix(),
    queryFn: ({ signal }) => fetchRoleMatrix(signal),
    staleTime: STALE_TIME.reference,
  });
  const groupsQuery = useQuery({
    queryKey: queryKeys.clientListGroups(),
    queryFn: ({ signal }) => fetchClientListGroups(signal),
    staleTime: STALE_TIME.reference,
  });
  const settingsQuery = useQuery({
    queryKey: queryKeys.userSettings(user?.id),
    queryFn: ({ signal }) => fetchUserSettings(signal),
    staleTime: STALE_TIME.reference,
  });

  const [matrixDraft, setMatrixDraft] = useState<RoleMatrix | null>(null);
  useEffect(() => {
    const remote = matrixQuery.data?.data[0];
    if (remote) setMatrixDraft(remote);
  }, [matrixQuery.data]);

  const matrixMutation = useMutation({
    mutationFn: (matrix: RoleMatrix) => updateRoleMatrix(matrix),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.roleMatrix() }),
  });

  const createGroupMutation = useMutation({
    mutationFn: (group: Omit<ClientListGroup, "id">) => createClientListGroup(group),
    onSuccess: () => { setNewGroup(emptyGroupDraft());setNewRawCode('');return queryClient.invalidateQueries({ queryKey: queryKeys.clientListGroups() }); },
  });
  const deleteGroupMutation = useMutation({
    mutationFn: (id: string) => deleteClientListGroup(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.clientListGroups() }),
  });

  const [newGroup, setNewGroup] = useState(emptyGroupDraft());
  const [newRawCode, setNewRawCode] = useState("");

  const [refreshConfigs, setRefreshConfigs] = useState<Record<ScreenKey, AutoRefreshConfig>>(
    () => Object.fromEntries(AUTO_REFRESH_SCREENS.map((s) => [s, getScreenAutoRefreshConfig(s)])) as Record<ScreenKey, AutoRefreshConfig>,
  );
  useEffect(() => {
    const remote = settingsQuery.data?.data[0]?.autoRefresh;
    if (!remote) return;
    setRefreshConfigs(Object.fromEntries(
      AUTO_REFRESH_SCREENS.map((screen) => [screen, { ...getScreenAutoRefreshConfig(screen), ...remote[screen] }]),
    ) as Record<ScreenKey, AutoRefreshConfig>);
  }, [settingsQuery.data]);

  const settingsMutation = useMutation({
    mutationFn: (autoRefresh: Partial<Record<ScreenKey, AutoRefreshConfig>>) => updateUserSettings({ autoRefresh }),
    onSuccess: (response) => queryClient.setQueryData(queryKeys.userSettings(user?.id), response),
  });

  function updateScreenRefreshConfig(screen: ScreenKey, config: AutoRefreshConfig) {
    setRefreshConfigs((prev) => ({ ...prev, [screen]: config }));
    const next = setScreenAutoRefreshConfig(screen, config);
    settingsMutation.mutate(next);
  }
  function screenLabel(screen: ScreenKey): string {
    return ROUTE_DEFS.find((r) => r.screen === screen)?.label ?? screen;
  }

  function toggleCell(role: Role, screen: ScreenKey) {
    if (!matrixDraft) return;
    setMatrixDraft({
      ...matrixDraft,
      [role]: { ...matrixDraft[role], [screen]: !matrixDraft[role][screen] },
    });
  }

  const isDirty =
    matrixDraft && matrixQuery.data?.data[0] &&
    JSON.stringify(matrixDraft) !== JSON.stringify(matrixQuery.data.data[0]);

  return (
    <div className="access-page operations-workspace">
      <ScreenHeader
        title="Access Control"
        error={matrixQuery.isError||groupsQuery.isError}
        lastUpdatedUtc={matrixQuery.data?.lastUpdatedUtc}
        isRefreshing={matrixQuery.isFetching}
        onRefresh={() => {
          void matrixQuery.refetch();
          void groupsQuery.refetch();
        }}
      />
      {(section==='permissions'||section==='groups')&&<p className="et-storage-note" role="note">Screen-permission edits and manual broker groups currently use process memory and reset when this service restarts. Automatic broker groups are read from BS. Other portal settings have separate storage; this notice does not change access permissions.</p>}

      <p className="access-intro">Manage who can open each screen, configure monitoring alerts and organize broker groups.</p>
      <nav className="access-sections" aria-label="Access Control sections">
        {sections.map(item=><button type="button" key={item.id} aria-pressed={section===item.id} className={section===item.id?'is-active':''} onClick={()=>setParams({section:item.id})}><strong>{item.label}</strong><span>{item.hint}</span></button>)}
      </nav>
      {section==='database' && user?.isSuperAdmin && <DatabaseConnectionPanel />}
      {section==='users' && user?.isSuperAdmin && <UserAdministration />}
      {section==='apis' && <PortalApiManagement/>}
      {section==='permissions' && <section className="access-panel">
      <div className="access-panel-heading"><div><h2>Screen permissions</h2><p>Choose which screens each role can open. Save to apply your changes.</p></div><label className="field"><span className="field__label">Find a screen</span><input value={screenSearch} onChange={e=>setScreenSearch(e.target.value)} placeholder="Orders, accounts, tasks…" /></label></div>

      {matrixQuery.isError && (
        <ErrorBanner
          message={matrixQuery.error instanceof ApiError ? matrixQuery.error.message : "Failed to load the role matrix."}
          onRetry={() => void matrixQuery.refetch()}
        />
      )}
      {matrixQuery.isPending && <LoadingSkeleton variant="block" />}

      {matrixDraft && (
        <div className="data-table-scroll" style={{ marginBottom: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Screen</th>
                {ROLES.map((role) => (
                  <th scope="col" key={role} className="data-table__th--right">
                    {roleLabel(role)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROUTE_DEFS.filter(r=>r.label.toLowerCase().includes(screenSearch.trim().toLowerCase())).map((r) => (
                <tr key={r.screen}>
                  <td>{r.label}</td>
                  {ROLES.map((role) => (
                    <td className="access-permission-cell" data-role-label={roleLabel(role)} key={role}>
                      <input
                        type="checkbox"
                        aria-label={`${roleLabel(role)} can access ${r.label}`}
                        checked={!!matrixDraft[role][r.screen]}
                        onChange={() => toggleCell(role, r.screen)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="access-save-row">
        <button
          type="button"
          className="btn btn--primary"
          disabled={!isDirty || matrixMutation.isPending}
          onClick={() => matrixDraft && matrixMutation.mutate(matrixDraft)}
        >
          {matrixMutation.isPending ? "Saving…" : "Save permissions"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!isDirty}
          onClick={() => setMatrixDraft(matrixQuery.data?.data[0] ?? null)}
        >
          Discard changes
        </button>
        {matrixMutation.isError && (
          <ErrorBanner
            message={matrixMutation.error instanceof ApiError ? matrixMutation.error.message : "Failed to save the matrix."}
          />
        )}
      </div>

      {matrixMutation.isSuccess && !isDirty && <p className="access-success" role="status">Permissions saved.</p>}
      <p className="access-help">Screen permissions control navigation. Database data entitlements are enforced separately on the server.</p>
      </section>}
      {section==='groups' && <section className="access-panel">
      <div className="access-panel-heading"><div><h2>Broker groups & client lists</h2><p>Automatic groups follow international broker/adviser mappings in BS. Manual groups remain available.</p></div><label className="field"><span className="field__label">Find a group</span><input value={groupSearch} onChange={e=>setGroupSearch(e.target.value)} placeholder="Name or broker code" /></label></div>
      <p style={{ maxWidth: "70ch", color: "var(--text-secondary)" }}>
        Multiple raw B2Broker codes can belong to one group. Sell-side groups key on
        International Broker alone; buy-side groups key on International Broker + Fund Manager.
      </p>

      {groupsQuery.isError && (
        <ErrorBanner
          message={groupsQuery.error instanceof ApiError ? groupsQuery.error.message : "Failed to load client-list groups."}
          onRetry={() => void groupsQuery.refetch()}
        />
      )}
      {groupsQuery.isPending && <LoadingSkeleton rows={4} />}
      {groupsQuery.data && groupsQuery.data.data.length === 0 && (
        <EmptyState message="No client-list groups configured yet." />
      )}

      {groupsQuery.data && groupsQuery.data.data.length > 0 && (
        <div className="data-table-scroll" style={{ marginBottom: 16 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Side</th>
                <th scope="col">Grouping key</th>
                <th scope="col">Raw codes</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {groupsQuery.data.data.filter(g=>[g.name,...g.rawCodes].join(' ').toLowerCase().includes(groupSearch.toLowerCase())).map((g) => (
                <tr key={g.id}>
                  <td>{g.name}{g.automatic&&<small> · Automatic · BS reference tables</small>}</td>
                  <td>{g.side}</td>
                  <td className="mono">{g.groupingKey}</td>
                  <td className="mono">{g.rawCodes.join(", ") || "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      disabled={deleteGroupMutation.isPending||g.automatic}
                      onClick={() => { deleteGroupMutation.mutate(g.id); }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card" style={{ maxWidth: 560 }}>
        <p className="field__label" style={{ marginBottom: 10 }}>Add client-list group</p>
        <div className="stack">
          <div className="field">
            <label className="field__label" htmlFor="grp-name">Name</label>
            <input id="grp-name" value={newGroup.name} onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="grp-side">Side</label>
            <PortalSelect
              id="grp-side"
              value={newGroup.side}
              onChange={(e) =>
                setNewGroup({
                  ...newGroup,
                  side: e.target.value as ClientListGroup["side"],
                  groupingKey: e.target.value === "buy" ? "IB+FM" : "IB",
                })
              }
            >
              <option value="sell">Sell-side (grouped by IB)</option>
              <option value="buy">Buy-side (grouped by IB + FM)</option>
            </PortalSelect>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="grp-codes">Raw codes (comma-separated)</label>
            <input
              id="grp-codes"
              value={newRawCode}
              onChange={(e) => setNewRawCode(e.target.value)}
              placeholder="e.g. B2B-001, B2B-002"
            />
          </div>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!newGroup.name.trim() || !newRawCode.trim() || createGroupMutation.isPending}
            onClick={() => {
              const rawCodes = newRawCode.split(",").map((c) => c.trim()).filter(Boolean);
              createGroupMutation.mutate({ ...newGroup, rawCodes });

            }}
          >
            {createGroupMutation.isPending ? "Adding…" : "Add group"}
          </button>
        </div>
      </div>

      {createGroupMutation.isError && <ErrorBanner message={createGroupMutation.error.message} />}
      {deleteGroupMutation.isError && <ErrorBanner message={deleteGroupMutation.error.message} />}
      {createGroupMutation.isSuccess && <p role="status" className="access-success">Group added.</p>}
      </section>}
      {section==='refresh' && <section className="access-panel">
      <h2>Refresh schedules</h2>
      <p className="access-help">Set an active GMT (UTC) window and refresh interval for each screen. Changes save automatically for your user. Turn auto-refresh off to refresh manually; Access Control always refreshes manually.</p>
      <div className="refresh-schedules-grid">
        {AUTO_REFRESH_SCREENS.map((screen) => (
          <div key={screen} className="refresh-schedules-grid__item">
            <p className="refresh-schedules-grid__label">{screenLabel(screen)}</p>
            <AutoRefreshSettings config={refreshConfigs[screen]} onChange={(next) => updateScreenRefreshConfig(screen, next)} />
          </div>
        ))}
      </div>
      {settingsMutation.isError && (
        <ErrorBanner message={settingsMutation.error instanceof ApiError ? settingsMutation.error.message : "The user refresh configuration could not be saved."} />
      )}

      {settingsMutation.isSuccess && <p role="status" className="access-success">Refresh settings saved.</p>}
      </section>}
      {section==='monitoring' && <section className="access-panel access-panel--monitoring"><MonitoringAdminPanel /></section>}
    </div>
  );
}
