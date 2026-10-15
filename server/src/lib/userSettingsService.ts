import { JsonFileStore } from './jsonFile';
import path from 'path';

export interface UserResultFilter {
  column: string;
  value: string;
}

export interface MonitoringViewSettings {
  search: string;
  severity: 'all' | 'info' | 'warning' | 'critical';
  state: 'all' | 'alerting' | 'healthy' | 'muted' | 'error';
  resultFilters: UserResultFilter[];
}

export interface StoredAutoRefreshConfig {
  marketLatencyMinutes?: number;
  marketOrdersMinutes?: number;
  marketAmountMinutes?: number;
  enabled: boolean;
  fromTime: string;
  toTime: string;
  intervalMinutes: number;
  oneTimeTimes: string[];
}

export interface StoredSavedView {
  id: string;
  name: string;
  path: string;
  screen: string;
  createdAtUtc: string;
}

export interface StoredInvestigationItem {
  id: string;
  kind: 'order' | 'monitor' | 'broker' | 'security' | 'local-broker';
  title: string;
  subtitle: string;
  path: string;
  createdAtUtc: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface UserSettings {
  autoRefresh: Record<string, StoredAutoRefreshConfig>;
  monitoringView: MonitoringViewSettings;
  savedViews: StoredSavedView[];
  investigationItems: StoredInvestigationItem[];
  updatedAtUtc: string | null;
}

interface PersistedUserSettingsState {
  version: 1;
  users: Record<string, UserSettings>;
}

const SETTINGS_FILE = process.env.USER_SETTINGS_FILE?.trim()
  || path.join(process.cwd(), 'data', 'user-settings.json');
const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ALLOWED_SEVERITIES = new Set(['all', 'info', 'warning', 'critical']);
const ALLOWED_STATES = new Set(['all', 'alerting', 'healthy', 'muted', 'error']);

function defaults(): UserSettings {
  return {
    autoRefresh: {},
    monitoringView: { search: '', severity: 'all', state: 'all', resultFilters: [] },
    savedViews: [],
    investigationItems: [],
    updatedAtUtc: null
  };
}

const store = new JsonFileStore<PersistedUserSettingsState>(SETTINGS_FILE,
  () => ({ version: 1, users: {} }),
  raw => {
    const parsed = raw as Partial<PersistedUserSettingsState>;
    if (!parsed || parsed.version !== 1 || !parsed.users || typeof parsed.users !== 'object' || Array.isArray(parsed.users)) throw new Error('Invalid user settings.');
    return { version: 1, users: parsed.users };
  });
export const flushUserSettings = () => store.flush();

function cloneSettings(settings: UserSettings): UserSettings {
  return JSON.parse(JSON.stringify(settings)) as UserSettings;
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function cleanMonitoringView(raw: unknown, current: MonitoringViewSettings): MonitoringViewSettings {
  if (!raw || typeof raw !== 'object') return current;
  const input = raw as Record<string, unknown>;
  const severity = typeof input.severity === 'string' && ALLOWED_SEVERITIES.has(input.severity)
    ? input.severity as MonitoringViewSettings['severity']
    : current.severity;
  const viewState = typeof input.state === 'string' && ALLOWED_STATES.has(input.state)
    ? input.state as MonitoringViewSettings['state']
    : current.state;
  const resultFilters = Array.isArray(input.resultFilters)
    ? input.resultFilters
      .slice(0, 12)
      .map((item) => item && typeof item === 'object' ? item as Record<string, unknown> : {})
      .map((item) => ({ column: cleanText(item.column, 128), value: cleanText(item.value, 500) }))
      .filter((item) => item.column.length > 0 && item.value.length > 0)
    : current.resultFilters;
  return {
    search: typeof input.search === 'string' ? input.search.slice(0, 200) : current.search,
    severity,
    state: viewState,
    resultFilters
  };
}

function cleanAutoRefresh(raw: unknown, current: Record<string, StoredAutoRefreshConfig>): Record<string, StoredAutoRefreshConfig> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return current;
  const next: Record<string, StoredAutoRefreshConfig> = {};
  for (const [screen, candidate] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z-]{1,40}$/.test(screen) || !candidate || typeof candidate !== 'object') continue;
    const config = candidate as Record<string, unknown>;
    const fromTime = typeof config.fromTime === 'string' && CLOCK_RE.test(config.fromTime) ? config.fromTime : '06:00';
    const toTime = typeof config.toTime === 'string' && CLOCK_RE.test(config.toTime) ? config.toTime : '18:00';
    const interval = typeof config.intervalMinutes === 'number' && Number.isFinite(config.intervalMinutes)
      ? Math.min(1440, Math.max(1, Math.round(config.intervalMinutes)))
      : 15;
    const oneTimeTimes = Array.isArray(config.oneTimeTimes)
      ? [...new Set(config.oneTimeTimes.filter((time): time is string => typeof time === 'string' && CLOCK_RE.test(time)))].sort().slice(0, 24)
      : [];
    next[screen] = {
      enabled: config.enabled !== false,
      fromTime,
      toTime,
      intervalMinutes: interval,
      oneTimeTimes,
      ...Object.fromEntries(['marketLatencyMinutes','marketOrdersMinutes','marketAmountMinutes'].filter(key=>typeof config[key]==='number' && [1,5,15,30,60].includes(config[key] as number)).map(key=>[key,config[key]]))
    };
  }
  return next;
}

function isInternalPath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !/[\u0000-\u001f]/.test(value);
}

function cleanSavedViews(raw: unknown, current: StoredSavedView[]): StoredSavedView[] {
  if (!Array.isArray(raw)) return current;
  return raw.slice(0, 30)
    .map((value) => value && typeof value === 'object' ? value as Record<string, unknown> : {})
    .map((value) => ({
      id: cleanText(value.id, 100),
      name: cleanText(value.name, 100),
      path: cleanText(value.path, 1500),
      screen: cleanText(value.screen, 50),
      createdAtUtc: cleanText(value.createdAtUtc, 40)
    }))
    .filter((value) => value.id && value.name && isInternalPath(value.path) && value.screen);
}

function cleanInvestigationItems(raw: unknown, current: StoredInvestigationItem[]): StoredInvestigationItem[] {
  if (!Array.isArray(raw)) return current;
  const allowedKinds = new Set(['order', 'monitor', 'broker', 'security', 'local-broker']);
  return raw.slice(0, 100)
    .map((value) => value && typeof value === 'object' ? value as Record<string, unknown> : {})
    .map((value) => {
      const rawMetadata = value.metadata && typeof value.metadata === 'object' && !Array.isArray(value.metadata)
        ? value.metadata as Record<string, unknown>
        : {};
      const metadata = Object.fromEntries(Object.entries(rawMetadata).slice(0, 20).flatMap(([key, item]) => {
        if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean' && item !== null) return [];
        return [[cleanText(key, 80), typeof item === 'string' ? item.slice(0, 500) : item]];
      }));
      return {
        id: cleanText(value.id, 100),
        kind: cleanText(value.kind, 30) as StoredInvestigationItem['kind'],
        title: cleanText(value.title, 180),
        subtitle: cleanText(value.subtitle, 500),
        path: cleanText(value.path, 1500),
        createdAtUtc: cleanText(value.createdAtUtc, 40),
        metadata
      };
    })
    .filter((value) => value.id && allowedKinds.has(value.kind) && value.title && isInternalPath(value.path));
}

export function getUserSettings(userId: string): UserSettings {
  return store.read(state => {
  const stored = state.users[userId];
  if (!stored) return cloneSettings(defaults());
  return cloneSettings({
    autoRefresh: stored.autoRefresh ?? {},
    monitoringView: stored.monitoringView ?? defaults().monitoringView,
    savedViews: stored.savedViews ?? [],
    investigationItems: stored.investigationItems ?? [],
    updatedAtUtc: stored.updatedAtUtc ?? null
  });
  });
}

export async function updateUserSettings(userId: string, raw: unknown): Promise<UserSettings> {
  return store.update(state => {
  const current = state.users[userId] ?? defaults();
  const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const next: UserSettings = {
    autoRefresh: Object.prototype.hasOwnProperty.call(input, 'autoRefresh')
      ? cleanAutoRefresh(input.autoRefresh, current.autoRefresh)
      : current.autoRefresh,
    monitoringView: Object.prototype.hasOwnProperty.call(input, 'monitoringView')
      ? cleanMonitoringView(input.monitoringView, current.monitoringView)
      : current.monitoringView,
    savedViews: Object.prototype.hasOwnProperty.call(input, 'savedViews')
      ? cleanSavedViews(input.savedViews, current.savedViews ?? [])
      : current.savedViews ?? [],
    investigationItems: Object.prototype.hasOwnProperty.call(input, 'investigationItems')
      ? cleanInvestigationItems(input.investigationItems, current.investigationItems ?? [])
      : current.investigationItems ?? [],
    updatedAtUtc: new Date().toISOString()
  };
  state.users[userId] = next;
  return next;
  });
}
