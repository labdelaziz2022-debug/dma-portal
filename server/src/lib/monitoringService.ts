import { MonitoringNotificationGate, nativeIssueKey } from './monitoringNotificationGate';
import { logOperationalError } from './logging';
import { createRowEvaluator } from './monitoringRules';
import { TaskLimiter } from './taskLimiter';
import { acknowledgedFor, recordAcknowledgement, type Acknowledgement } from './monitoringAcknowledgement';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { LatestJsonWriter, readJsonFile } from './jsonFile';
import path from 'path';
import {
  DynamicQueryResult,
  MONITORING_ROW_CEILING,
  MonitoringCardDefinition,
  executeMonitoringQuery,
  findMonitoringCardDefinitions,
  listMonitoringCardDefinitions
} from '../db/monitoringRepository';
import {
  filterRowsToEnabledDmaMarkets,
  getEnabledDmaMarkets
} from '../db/enabledMarketsRepository';
import { AppError, badRequest, notFound } from './errors';

export type MonitoringSeverity = 'info' | 'warning' | 'critical';
export type MonitoringAlertMode = 'bell' | 'screen' | 'sound';
export type MonitoringMuteScope = 'once' | 'today' | 'unmute';
export type MonitoringNotificationMatch = 'equals' | 'contains';

export interface MonitoringWhitelistRule {
  match?: 'equals' | 'contains';
  column: string;
  value: string;
  groupId?: string;
}

export interface MonitoringNotificationRule {
  groupId?: string;
  priority?: 'standard' | 'star';
  column: string;
  value: string;
  match: MonitoringNotificationMatch;
}

export interface ImportedMonitoringCard {
  displayMode?: 'auto' | 'rejection' | 'table';
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  sourceFrequencySeconds: number | null;
  sourceFrequentlyScheduled: boolean;
  sourceScheduleDateTimeUtc: string | null;
  scheduleQuery: string;
  detailedQuery: string;
  importedAtUtc: string;
  visible: boolean;
  monitoringEnabled: boolean;
  refreshSeconds: number;
  /** Max rows this card's query may return. Previously every card was silently capped at 200 no
   * matter what was configured; now it's per-card and defaults generously (see
   * DEFAULT_CARD_MAX_ROWS) — set it to MONITORING_ROW_CEILING for "effectively unlimited". */
  maxRows: number;
  activeFromUtc: string;
  activeToUtc: string;
  severity: MonitoringSeverity;
  alertMode: MonitoringAlertMode;
  backgroundSound: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  whitelist: MonitoringWhitelistRule[];
  notificationRules?: MonitoringNotificationRule[];
}

interface PersistedCardRuntime {
  firstSeen?: Record<string, string>;
  initialized: boolean;
  fingerprints: string[];
  lastRunAtUtc: string | null;
  lastSuccessfulAtUtc?: string | null;
  mutedUntilUtc: string | null;
  muteNext: boolean;
}

export interface MonitoringAlertEvent {
  thresholdSuppressed?: boolean;
  priority?: 'standard' | 'star';
  id: string;
  cardId: string;
  cardTitle: string;
  severity: MonitoringSeverity;
  alertMode: MonitoringAlertMode;
  backgroundSound: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  newRowCount: number;
  createdAtUtc: string;
  acknowledgedAtUtc: string | null;
  muted: boolean;
  b2bBroker?: string | null;
  rejectionReason?: string | null;
  rowPreview?: Record<string, unknown> | null;
  newRows?: Record<string, unknown>[];
  acknowledgements?: Acknowledgement[];
}

interface PersistedMonitoringState {
  version: 1;
  cards: ImportedMonitoringCard[];
  runtime: Record<string, PersistedCardRuntime>;
  events: MonitoringAlertEvent[];
}

interface CachedCardResult extends DynamicQueryResult {
  rowFirstSeenAtUtc: string[];
  updatedAtUtc: string;
  error: string | null;
  effectiveRowCount: number;
  whitelistedRowCount: number;
  newRowCount: number;
}

export interface MonitoringCardSnapshot {
  lastSuccessfulAtUtc: string | null;
  lastAttemptAtUtc: string | null;
  displayMode?: 'auto' | 'rejection' | 'table';
  rowFirstSeenAtUtc?: string[];
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  visible: boolean;
  monitoringEnabled: boolean;
  refreshSeconds: number;
  maxRows: number;
  activeFromUtc: string;
  activeToUtc: string;
  severity: MonitoringSeverity;
  alertMode: MonitoringAlertMode;
  backgroundSound: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  whitelist: MonitoringWhitelistRule[];
  notificationRules: MonitoringNotificationRule[];
  importedAtUtc: string;
  sourceFrequencySeconds: number | null;
  scheduleQuery: string;
  detailedQuery: string;
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  effectiveRowCount: number;
  whitelistedRowCount: number;
  newRowCount: number;
  truncated: boolean;
  updatedAtUtc: string | null;
  error: string | null;
  initialized: boolean;
  muteNext: boolean;
  mutedUntilUtc: string | null;
  pendingAlertCount: number;
}

export interface MonitoringCatalogCard {
  id: string;
  title: string;
  threshold: number;
  statusId: number;
  isFrequentlyScheduled: boolean;
  scheduleFrequencySeconds: number | null;
  frequentFromUtc: string | null;
  frequentToUtc: string | null;
  scheduleDateTimeUtc: string | null;
  imported: boolean;
}

export interface MonitoringWhitelistCandidates {
  columns: { name: string; values: string[] }[];
  truncated: boolean;
}

const stateFile = process.env.MONITORING_STATE_FILE?.trim()
  || path.join(process.cwd(), 'data', 'monitoring-state.json');

const emptyState = (): PersistedMonitoringState => ({ version: 1, cards: [], runtime: {}, events: [] });

function loadState(): PersistedMonitoringState {
  return readJsonFile(stateFile, emptyState, raw => {
    const parsed = raw as Partial<PersistedMonitoringState>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cards) || !parsed.runtime || !Array.isArray(parsed.events)) throw new Error('Invalid monitoring state.');
    return { version: 1, cards: parsed.cards, runtime: parsed.runtime, events: parsed.events.slice(-100) };
  });
}

const state = loadState();
const resultCache = new Map<string, CachedCardResult>();
const queryLimiter = new TaskLimiter(2);
const cardRevisions = new Map<string, number>();
const inFlight = new Map<string, Promise<MonitoringCardSnapshot>>();
const stateWriter = new LatestJsonWriter(stateFile);
export const flushMonitoringState = () => stateWriter.flush();
let schedulerStarted = false;
let schedulerTimer: NodeJS.Timeout | undefined;
let schedulerStartup: Promise<void> | undefined;
let lastBackgroundRingAt = 0;

function queueStateSave(): void {
  void stateWriter.save(state).catch(() => console.warn('Unable to persist monitoring state. Check file access and disk space.'));
}

function runtimeFor(cardId: string): PersistedCardRuntime {
  const existing = state.runtime[cardId];
  if (existing) return existing;
  const runtime: PersistedCardRuntime = {
    initialized: false,
    fingerprints: [],
    lastRunAtUtc: null,
    mutedUntilUtc: null,
    muteNext: false
  };
  state.runtime[cardId] = runtime;
  return runtime;
}

function clockFromIso(value: string | null, fallback: string): string {
  return value?.slice(11, 16) || fallback;
}

function normalizeClock(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : fallback;
}

function clampRefreshSeconds(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(Math.max(Math.trunc(parsed), 5), 3600) : fallback;
}

/** No card was ever meant to be stuck at the old hardcoded 200 — this default is high enough
 * that most "rejections"-style cards effectively never truncate. Admins can still raise it up to
 * MONITORING_ROW_CEILING per card from Access Control. */
const DEFAULT_CARD_MAX_ROWS = 5_000;

function clampMaxRows(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(Math.max(Math.trunc(parsed), 50), MONITORING_ROW_CEILING) : fallback;
}

function sourceToImported(
  definition: MonitoringCardDefinition,
  existing?: ImportedMonitoringCard
): ImportedMonitoringCard {
  const now = new Date().toISOString();
  const sourceFrequency = definition.scheduleFrequencySeconds;
  const defaultFrequency = clampRefreshSeconds(sourceFrequency, 30);
  return {
    id: definition.id,
    title: definition.title,
    threshold: existing?.threshold ?? Math.max(0, definition.threshold),
    statusId: definition.statusId,
    sourceFrequencySeconds: sourceFrequency,
    sourceFrequentlyScheduled: definition.isFrequentlyScheduled,
    sourceScheduleDateTimeUtc: definition.scheduleDateTimeUtc,
    scheduleQuery: definition.scheduleQuery,
    detailedQuery: definition.detailedQuery,
    importedAtUtc: now,
    visible: existing?.visible ?? true,
    monitoringEnabled: existing?.monitoringEnabled ?? definition.statusId === 1,
    refreshSeconds: existing?.refreshSeconds ?? defaultFrequency,
    maxRows: existing?.maxRows ?? DEFAULT_CARD_MAX_ROWS,
    activeFromUtc: existing?.activeFromUtc ?? clockFromIso(definition.frequentFromUtc, '06:00'),
    activeToUtc: existing?.activeToUtc ?? clockFromIso(definition.frequentToUtc, '20:00'),
    displayMode: existing?.displayMode ?? 'auto',
    severity: existing?.severity ?? 'warning',
    alertMode: existing?.alertMode ?? 'bell',
    backgroundSound: existing?.backgroundSound ?? false,
    acknowledgementMode: existing?.acknowledgementMode ?? 'shared',
    whitelist: existing?.whitelist ?? [],
    notificationRules: existing?.notificationRules ?? []
  };
}

function stableFingerprint(row: Record<string, unknown>): string {
  const entries = Object.entries(row)
    .filter(([key]) => !/^(rownum|rownumber|interval|intervalminutes|elapsed|elapsedminutes|age|ageminutes|timesince)$/i.test(key.replace(/[^a-z0-9]/gi, '')))
    .sort(([left], [right]) => left.localeCompare(right));
  return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return '∅';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function valueForColumnRole(row: Record<string, unknown> | undefined, matcher: RegExp): string | null {
  if (!row) return null;
  const entry = Object.entries(row).find(([column, value]) =>
    matcher.test(column.toLowerCase().replace(/[^a-z0-9]+/g, ''))
    && value !== null
    && value !== undefined
    && String(value).trim() !== ''
  );
  return entry ? displayValue(entry[1]) : null;
}

function isWithinWindow(card: ImportedMonitoringCard, now = new Date()): boolean {
  const clock = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
  return card.activeFromUtc <= card.activeToUtc
    ? clock >= card.activeFromUtc && clock <= card.activeToUtc
    : clock >= card.activeFromUtc || clock <= card.activeToUtc;
}

function isMuted(runtime: PersistedCardRuntime, now = new Date()): boolean {
  if (!runtime.mutedUntilUtc) return false;
  if (Date.parse(runtime.mutedUntilUtc) > now.getTime()) return true;
  runtime.mutedUntilUtc = null;
  return false;
}

function thresholdMet(cardId: string): boolean {
  const card = state.cards.find(candidate => candidate.id === cardId);
  const count = resultCache.get(cardId)?.effectiveRowCount ?? 0;
  return Boolean(card && state.runtime[cardId]?.initialized && count > 0 && count >= card.threshold);
}

function pendingEvents(cardId?: string): MonitoringAlertEvent[] {
  return state.events.filter((event) => !event.acknowledgedAtUtc && thresholdMet(event.cardId) && (!cardId || event.cardId === cardId));
}

function snapshotFor(card: ImportedMonitoringCard): MonitoringCardSnapshot {
  const runtime = runtimeFor(card.id);
  const cached = resultCache.get(card.id);
  return {
    id: card.id,
    displayMode: card.displayMode ?? 'auto',
    rowFirstSeenAtUtc: cached?.rowFirstSeenAtUtc ?? [],
    title: card.title,
    threshold: card.threshold,
    statusId: card.statusId,
    visible: card.visible,
    monitoringEnabled: card.monitoringEnabled,
    refreshSeconds: card.refreshSeconds,
    maxRows: card.maxRows,
    activeFromUtc: card.activeFromUtc,
    activeToUtc: card.activeToUtc,
    severity: card.severity,
    alertMode: card.alertMode,
    backgroundSound: card.backgroundSound,
    acknowledgementMode: card.acknowledgementMode ?? 'shared',
    whitelist: card.whitelist,
    notificationRules: card.notificationRules ?? [],
    importedAtUtc: card.importedAtUtc,
    sourceFrequencySeconds: card.sourceFrequencySeconds,
    scheduleQuery: card.scheduleQuery,
    detailedQuery: card.detailedQuery,
    columns: cached?.columns ?? [],
    rows: cached?.rows ?? [],
    rowCount: cached?.rows.length ?? 0,
    effectiveRowCount: cached?.effectiveRowCount ?? 0,
    whitelistedRowCount: cached?.whitelistedRowCount ?? 0,
    newRowCount: cached?.newRowCount ?? 0,
    truncated: cached?.truncated ?? false,
    updatedAtUtc: cached?.updatedAtUtc ?? runtime.lastRunAtUtc,
    lastSuccessfulAtUtc: runtime.lastSuccessfulAtUtc ?? null,
    lastAttemptAtUtc:runtime.lastRunAtUtc,
    error: cached?.error ?? null,
    initialized: runtime.initialized,
    muteNext: runtime.muteNext,
    mutedUntilUtc: runtime.mutedUntilUtc,
    pendingAlertCount: pendingEvents(card.id).length
  };
}

function addEvent(card: ImportedMonitoringCard, newRows: Record<string, unknown>[], muted: boolean, priority: 'standard' | 'star' = 'standard'): void {
  const now = new Date().toISOString();
  const firstRow = newRows[0];
  state.events.push({
    id: `monitor-${card.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    cardId: card.id,
    cardTitle: card.title,
    priority,
    severity: priority === 'star' ? 'critical' : card.severity,
    alertMode: priority === 'star' ? 'sound' : card.alertMode,
    backgroundSound: card.backgroundSound,
    acknowledgementMode: card.acknowledgementMode ?? 'shared',
    newRowCount: newRows.length,
    createdAtUtc: now,
    acknowledgedAtUtc: null,
    muted,
    b2bBroker: valueForColumnRole(firstRow, /(clientcode|b2bbroker|brokercode|clientbroker|broker)/),
    rejectionReason: valueForColumnRole(firstRow, /(rejectreason|rejectionreason|rejecttext|reason|tag58|text)/),
    newRows,
    rowPreview: firstRow ?? null
  });
  if (!muted) showBackgroundNotification(state.events[state.events.length - 1]);
  state.events = state.events.slice(-100);
}

async function runCard(card: ImportedMonitoringCard): Promise<MonitoringCardSnapshot> {
  const runtime = runtimeFor(card.id);
  const revision = cardRevisions.get(card.id) ?? 0;
  try {
    const queryResult = await executeMonitoringQuery(card.scheduleQuery, card.maxRows);
    if (!state.cards.includes(card)) return getMonitoringCard(card.id);
    if ((cardRevisions.get(card.id) ?? 0) !== revision) return snapshotFor(card);
    const evaluate = createRowEvaluator(card.notificationRules ?? [], card.whitelist);
    const entries = queryResult.rows.map(row => ({ row, fingerprint: stableFingerprint(row), ...evaluate(row) }));
    const activeRows = entries.filter(entry => entry.priority === 'star' || !entry.muted);
    const notificationRows = activeRows.filter(entry => entry.priority !== 'none');
    const fingerprints = entries.map(entry => entry.fingerprint);
    const known = new Set(runtime.fingerprints);
    const newEntries = runtime.initialized ? entries.filter(entry => !known.has(entry.fingerprint)) : [];
    const firstSeen = runtime.firstSeen ?? {};
    const detectedAt = new Date().toISOString();
    runtime.firstSeen = Object.fromEntries(entries.map(entry => [entry.fingerprint, firstSeen[entry.fingerprint] ?? detectedAt]));
    const newRowCount = newEntries.length;
    const mutedOnce = runtime.muteNext;
    const cardMuted = isMuted(runtime) || mutedOnce;
    const buckets = new Map<string, { priority: 'standard' | 'star'; muted: boolean; rows: Record<string, unknown>[] }>();
    const reachesThreshold = notificationRows.length > 0 && notificationRows.length >= card.threshold;
    for (const entry of reachesThreshold ? newEntries : []) {
      const priority = entry.priority;
      const starred = priority === 'star';
      const muted = !starred && (cardMuted || entry.muted || priority === 'none');
      const key = `${starred ? 'star' : 'standard'}-${muted}`;
      const bucket = buckets.get(key) ?? { priority: starred ? 'star' : 'standard', muted, rows: [] };
      bucket.rows.push(entry.row); buckets.set(key, bucket);
    }
    for (const bucket of buckets.values()) addEvent(card, bucket.rows, bucket.muted, bucket.priority);
    if (mutedOnce && newEntries.length) runtime.muteNext = false;

    const updatedAtUtc = new Date().toISOString();
    runtime.lastSuccessfulAtUtc = updatedAtUtc;
    runtime.initialized = true;
    runtime.fingerprints = fingerprints;
    runtime.lastRunAtUtc = updatedAtUtc;
    resultCache.set(card.id, {
      ...queryResult,
      rowFirstSeenAtUtc: entries.map(entry => runtime.firstSeen![entry.fingerprint]),
      updatedAtUtc,
      error: null,
      effectiveRowCount: notificationRows.length,
      whitelistedRowCount: queryResult.rows.length - activeRows.length,
      newRowCount
    });
    queueStateSave();
    return snapshotFor(card);
  } catch (error) {
    if (!state.cards.includes(card)) throw error;
    if ((cardRevisions.get(card.id) ?? 0) !== revision) return snapshotFor(card);
    const updatedAtUtc = new Date().toISOString();
    runtime.lastRunAtUtc = updatedAtUtc;
    const previous = resultCache.get(card.id);
    resultCache.set(card.id, {
      rowFirstSeenAtUtc: previous?.rowFirstSeenAtUtc ?? [],
      columns: previous?.columns ?? [],
      rows: previous?.rows ?? [],
      truncated: previous?.truncated ?? false,
      effectiveRowCount: previous?.effectiveRowCount ?? 0,
      whitelistedRowCount: previous?.whitelistedRowCount ?? 0,
      newRowCount: 0,
      updatedAtUtc,
      error: error instanceof AppError ? error.message : 'The monitoring query failed. Check SQL availability and card configuration.'
    });
    queueStateSave();
    return snapshotFor(card);
  }
}

export function refreshMonitoringCard(cardId: string, force = true): Promise<MonitoringCardSnapshot> {
  const card = state.cards.find((candidate) => candidate.id === cardId);
  if (!card) return Promise.reject(notFound(`Monitoring card ${cardId} is not imported.`));
  const existing = inFlight.get(cardId);
  if (existing) return existing;
  if (!force && (!card.monitoringEnabled || !isWithinWindow(card))) return Promise.resolve(snapshotFor(card));

  const task = queryLimiter.run(() => runCard(card)).finally(() => inFlight.delete(cardId));
  inFlight.set(cardId, task);
  return task;
}

export async function refreshAllMonitoringCards(force = true): Promise<MonitoringCardSnapshot[]> {
  const cards = state.cards.filter((card) => force || card.monitoringEnabled);
  return Promise.all(cards.map(card => refreshMonitoringCard(card.id, force)));
}

export function getMonitoringDashboard(): MonitoringCardSnapshot[] {
  return state.cards.filter((card) => card.visible).map(snapshotFor);
}

export function getMonitoringCard(cardId: string): MonitoringCardSnapshot {
  const card = state.cards.find((candidate) => candidate.id === cardId);
  if (!card) throw notFound(`Monitoring card ${cardId} is not imported.`);
  return snapshotFor(card);
}

export function getImportedMonitoringCards(): MonitoringCardSnapshot[] {
  return state.cards.map(snapshotFor);
}

export function getMonitoringEvents(): MonitoringAlertEvent[] {
  return state.events.map(event => {
    const thresholdSuppressed = !thresholdMet(event.cardId);
    return { ...event, thresholdSuppressed, muted: event.muted || thresholdSuppressed };
  }).sort((left, right) => right.createdAtUtc.localeCompare(left.createdAtUtc));
}

export async function getEnabledMonitoringEvents(userId?: string): Promise<MonitoringAlertEvent[]> {
  const enabledMarkets = await getEnabledDmaMarkets();
  return getMonitoringEvents().map((event) => userId ? { ...event, acknowledgedAtUtc: acknowledgedFor(event, userId) } : event).filter(
    (event) =>
      !event.rowPreview ||
      filterRowsToEnabledDmaMarkets([event.rowPreview], enabledMarkets).length > 0
  );
}

export async function getMonitoringCatalog(): Promise<MonitoringCatalogCard[]> {
  const importedIds = new Set(state.cards.map((card) => card.id));
  const definitions = await listMonitoringCardDefinitions();
  return definitions.map((definition) => ({
    id: definition.id,
    title: definition.title,
    threshold: definition.threshold,
    statusId: definition.statusId,
    isFrequentlyScheduled: definition.isFrequentlyScheduled,
    scheduleFrequencySeconds: definition.scheduleFrequencySeconds,
    frequentFromUtc: definition.frequentFromUtc,
    frequentToUtc: definition.frequentToUtc,
    scheduleDateTimeUtc: definition.scheduleDateTimeUtc,
    imported: importedIds.has(definition.id)
  }));
}

export async function importMonitoringCards(ids: readonly string[]): Promise<MonitoringCardSnapshot[]> {
  const uniqueIds = [...new Set(ids.filter((id) => /^\d+$/.test(id)))];
  if (uniqueIds.length === 0) throw badRequest('Select at least one Monitoring.Cards record to import.');
  const definitions = await findMonitoringCardDefinitions(uniqueIds);
  if (definitions.length !== uniqueIds.length) throw notFound('One or more selected Monitoring.Cards records no longer exist.');

  await Promise.all(uniqueIds.map(id => inFlight.get(id)?.catch(() => undefined)));
  for (const definition of definitions) {
    const index = state.cards.findIndex((card) => card.id === definition.id);
    const existing = index >= 0 ? state.cards[index] : undefined;
    const imported = sourceToImported(definition, existing);
    if (index >= 0) state.cards[index] = imported;
    else state.cards.push(imported);
    runtimeFor(definition.id).initialized = false;
    runtimeFor(definition.id).fingerprints = [];
    resultCache.delete(definition.id);
  }
  state.cards.sort((left, right) => left.title.localeCompare(right.title));
  queueStateSave();

  const importedSnapshots: MonitoringCardSnapshot[] = [];
  for (const id of uniqueIds) importedSnapshots.push(await refreshMonitoringCard(id, true));
  return importedSnapshots;
}

export interface MonitoringCardUpdate {
  displayMode?: 'auto' | 'rejection' | 'table';
  visible?: boolean;
  monitoringEnabled?: boolean;
  threshold?: number;
  refreshSeconds?: number;
  maxRows?: number;
  activeFromUtc?: string;
  activeToUtc?: string;
  severity?: MonitoringSeverity;
  alertMode?: MonitoringAlertMode;
  backgroundSound?: boolean;
  acknowledgementMode?: 'shared' | 'individual';
  whitelist?: MonitoringWhitelistRule[];
  notificationRules?: MonitoringNotificationRule[];
}

export function updateImportedMonitoringCard(cardId: string, input: MonitoringCardUpdate): MonitoringCardSnapshot {
  const existing = state.cards.find((candidate) => candidate.id === cardId);
  const card = existing ? { ...existing } : undefined;
  let resetBaseline = false;
  if (!card) throw notFound(`Monitoring card ${cardId} is not imported.`);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Monitoring card update body is required.');
  const severities: MonitoringSeverity[] = ['info', 'warning', 'critical'];
  const modes: MonitoringAlertMode[] = ['bell', 'screen', 'sound'];

  if (typeof input.visible === 'boolean') card.visible = input.visible;
  if (typeof input.monitoringEnabled === 'boolean') card.monitoringEnabled = input.monitoringEnabled;
  if (input.threshold !== undefined) {
    const threshold = Number(input.threshold);
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 1_000_000) {
      throw badRequest('Alert threshold must be a whole number between 0 and 1,000,000 rows.');
    }
    card.threshold = Math.trunc(threshold);
  }
  if (input.refreshSeconds !== undefined) card.refreshSeconds = clampRefreshSeconds(input.refreshSeconds, card.refreshSeconds);
  if (input.maxRows !== undefined) card.maxRows = clampMaxRows(input.maxRows, card.maxRows);
  if (input.activeFromUtc !== undefined) card.activeFromUtc = normalizeClock(input.activeFromUtc, card.activeFromUtc);
  if (input.activeToUtc !== undefined) card.activeToUtc = normalizeClock(input.activeToUtc, card.activeToUtc);
  if (input.severity !== undefined) {
    if (!severities.includes(input.severity)) throw badRequest('Unknown alert severity.');
    card.severity = input.severity;
  }
  if (input.alertMode !== undefined) {
    if (!modes.includes(input.alertMode)) throw badRequest('Unknown alert notification mode.');
    card.alertMode = input.alertMode;
  }
  if (input.acknowledgementMode !== undefined) {
    if (!['shared', 'individual'].includes(input.acknowledgementMode)) throw badRequest('Unknown acknowledgement mode.');
    card.acknowledgementMode = input.acknowledgementMode;
  }
  if (typeof input.backgroundSound === 'boolean') card.backgroundSound = input.backgroundSound;
  if (input.displayMode !== undefined) {
    if (!['auto', 'rejection', 'table'].includes(input.displayMode)) throw badRequest('Invalid card display mode.');
    card.displayMode = input.displayMode;
  }
  if (input.whitelist !== undefined) {
    if (!Array.isArray(input.whitelist) || !input.whitelist.every((rule) =>
      rule && typeof rule === 'object' && typeof rule.column === 'string'
      && rule.column.length > 0
      && typeof rule.value === 'string'
      && (rule.match === undefined || ['equals', 'contains'].includes(rule.match))
      && (rule.groupId === undefined || (typeof rule.groupId === 'string' && rule.groupId.length <= 80))
    )) {
      throw badRequest('Whitelist entries require a column and value.');
    }
    if (input.whitelist.length > 100) throw badRequest('A card supports at most 100 mute conditions.');
    resetBaseline ||= JSON.stringify(card.whitelist) !== JSON.stringify(input.whitelist);
    card.whitelist = input.whitelist.map(rule => ({ ...rule }));
  }
  if (input.notificationRules !== undefined) {
    const matches: MonitoringNotificationMatch[] = ['equals', 'contains'];
    if (!Array.isArray(input.notificationRules) || !input.notificationRules.every((rule) =>
      rule && typeof rule === 'object' && typeof rule.column === 'string'
      && rule.column.length > 0
      && typeof rule.value === 'string'
      && rule.value.trim().length > 0
      && matches.includes(rule.match)
      && (rule.priority === undefined || ['standard', 'star'].includes(rule.priority))
      && (rule.groupId === undefined || (typeof rule.groupId === 'string' && rule.groupId.length <= 80))
    )) {
      throw badRequest('Notification rules require a column, value, and match type.');
    }
    if (input.notificationRules.length > 100) throw badRequest('A card supports at most 100 notification conditions.');
    resetBaseline ||= JSON.stringify(card.notificationRules) !== JSON.stringify(input.notificationRules);
    card.notificationRules = input.notificationRules.map(rule => ({ ...rule }));
  }
  Object.assign(existing!, card);
  cardRevisions.set(cardId, (cardRevisions.get(cardId) ?? 0) + 1);
  if (resetBaseline) { runtimeFor(cardId).initialized = false; runtimeFor(cardId).fingerprints = []; }
  queueStateSave();
  return snapshotFor(card);
}

export function removeImportedMonitoringCard(cardId: string): MonitoringCardSnapshot {
  const index = state.cards.findIndex((card) => card.id === cardId);
  if (index < 0) throw notFound(`Monitoring card ${cardId} is not imported.`);
  const [removed] = state.cards.splice(index, 1);
  const snapshot = snapshotFor(removed);
  delete state.runtime[cardId];
  state.events = state.events.filter((event) => event.cardId !== cardId);
  resultCache.delete(cardId);
  cardRevisions.delete(cardId);
  queueStateSave();
  return snapshot;
}

export async function getMonitoringWhitelistCandidates(cardId: string): Promise<MonitoringWhitelistCandidates> {
  const card = state.cards.find((candidate) => candidate.id === cardId);
  if (!card) throw notFound(`Monitoring card ${cardId} is not imported.`);
  const result = await executeMonitoringQuery(card.scheduleQuery, card.maxRows);
  return {
    columns: result.columns.map((column) => ({
      name: column,
      values: [...new Set(result.rows.map((row) => displayValue(row[column])))].slice(0, 50)
    })),
    truncated: result.truncated
  };
}

export async function getMonitoringCardDetails(cardId: string): Promise<DynamicQueryResult> {
  const card = state.cards.find((candidate) => candidate.id === cardId);
  if (!card) throw notFound(`Monitoring card ${cardId} is not imported.`);
  return executeMonitoringQuery(card.detailedQuery, card.maxRows);
}

export function acknowledgeMonitoringCard(cardId: string, user?: { userId: string; displayName: string }, eventId?: string): MonitoringAlertEvent[] {
  if (!state.cards.some((card) => card.id === cardId)) throw notFound(`Monitoring card ${cardId} is not imported.`);
  if (eventId && !state.events.some((event) => event.id === eventId && event.cardId === cardId)) throw notFound('Alert event not found for this card.');
  const now = new Date().toISOString();
  state.events.forEach((event) => {
    if (event.cardId !== cardId || (eventId && event.id !== eventId)) return;
    if (user) recordAcknowledgement(event, user, now);
    else if (!event.acknowledgedAtUtc) event.acknowledgedAtUtc = now;
  });
  const cached = resultCache.get(cardId);
  if (cached) cached.newRowCount = 0;
  queueStateSave();
  return getMonitoringEvents();
}

function nextLocalMidnightUtc(): string {
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  return tomorrow.toISOString();
}

export function muteMonitoringCard(cardId: string, scope: MonitoringMuteScope): MonitoringCardSnapshot {
  const card = state.cards.find((candidate) => candidate.id === cardId);
  if (!card) throw notFound(`Monitoring card ${cardId} is not imported.`);
  const runtime = runtimeFor(cardId);
  if (!['once', 'today', 'unmute'].includes(scope)) throw badRequest('Mute scope must be once, today, or unmute.');

  if (scope === 'unmute') {
    runtime.mutedUntilUtc = null;
    runtime.muteNext = false;
  } else {
    state.events.filter(event => event.cardId === cardId && !event.acknowledgedAtUtc).forEach(event => { event.muted = true; });
    if (scope === 'today') runtime.mutedUntilUtc = nextLocalMidnightUtc();
    if (scope === 'once') runtime.muteNext = true;
  }
  queueStateSave();
  return snapshotFor(card);
}

const nativeNotifications = new MonitoringNotificationGate();
let lastBackgroundCritical = false;

/** Notifications on the Windows API host work with the browser closed. */
function showBackgroundNotification(event: MonitoringAlertEvent): void {
  if(!nativeNotifications.allow(event))return;
  if (process.platform !== 'win32') return;
  let url: URL;
  try {
    url = new URL(`/monitoring/${encodeURIComponent(event.cardId)}?event=${encodeURIComponent(event.id)}`, process.env.CLIENT_ORIGIN ?? 'http://localhost:5173');
    if (!['http:', 'https:'].includes(url.protocol)) return;
  } catch { return; }
  const payload = Buffer.from(JSON.stringify({ title: `DMA rejection · ${event.cardTitle}`, body: `${event.rejectionReason ?? 'New rejection'} · ${event.newRowCount} new rows`, url: url.href }), 'utf8').toString('base64');
  const script = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$data = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')) | ConvertFrom-Json
$icon = New-Object System.Windows.Forms.NotifyIcon
$icon.Icon = [Drawing.SystemIcons]::Warning
$icon.Visible = $true
$icon.BalloonTipTitle = $data.title
$icon.BalloonTipText = $data.body
$icon.Add_BalloonTipClicked({ Start-Process -FilePath $data.url })
$icon.ShowBalloonTip(15000)
$end = [DateTime]::UtcNow.AddSeconds(20)
try { while ([DateTime]::UtcNow -lt $end) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 } }
finally { $icon.Dispose() }
`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' });
  child.on('error', (error) => logOperationalError('windows_notification_failed', error));
  child.unref();
}

function ringBackgroundAlert(): void {
  if (process.platform !== 'win32') return;
  const pending = pendingEvents().sort((a,b)=>Number(b.priority==='star')-Number(a.priority==='star')).find((event) => !event.muted && event.alertMode === 'sound' && event.backgroundSound && event.acknowledgementMode !== 'individual');
  if (!pending) return;
  const frequency = pending.priority === 'star' ? 330 : pending.severity === 'critical' ? 1100 : pending.severity === 'warning' ? 880 : 660;
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `[Console]::Beep(${frequency},500)`],
    { windowsHide: true, stdio: 'ignore' }
  );
  child.on('error', (error) => logOperationalError('background_sound_failed', error));
  child.unref();
}

function schedulerTick(): void {
  const now = Date.now();
  for (const card of state.cards) {
    if (!card.monitoringEnabled || !isWithinWindow(card)) continue;
    const runtime = runtimeFor(card.id);
    const lastRun = runtime.lastRunAtUtc ? Date.parse(runtime.lastRunAtUtc) : 0;
    // Results are memory-only; a persisted timestamp cannot make an empty
    // post-restart cache fresh. Also recover if the host clock moved backwards.
    if (!inFlight.has(card.id) && (!resultCache.has(card.id) || !Number.isFinite(lastRun) || lastRun > now || now - lastRun >= card.refreshSeconds * 1000)) {
      void refreshMonitoringCard(card.id, false).catch(() => undefined);
    }
  }
  nativeNotifications.retain(new Set(pendingEvents().map(nativeIssueKey)));
  const critical=pendingEvents().some(event=>!event.muted&&(event.priority==='star'||event.severity==='critical'));
  const soundInterval=critical?15000:60000;
  if(!critical)lastBackgroundCritical=false;
  if (((critical&&!lastBackgroundCritical)||now - lastBackgroundRingAt >= soundInterval) && pendingEvents().some((event) => !event.muted && event.alertMode === 'sound' && event.backgroundSound && event.acknowledgementMode !== 'individual')) {
    lastBackgroundRingAt = now;
    lastBackgroundCritical=critical;
    ringBackgroundAlert();
  }
}

export function startMonitoringScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  // Market-event cleanup must never block rejection detection.
  schedulerTick();
  schedulerTimer = setInterval(schedulerTick, 1000);
  schedulerTimer.unref();
  schedulerStartup = getEnabledDmaMarkets()
    .then((enabledMarkets) => {
      state.events = state.events.filter(
        (event) =>
          !event.rowPreview ||
          filterRowsToEnabledDmaMarkets([event.rowPreview], enabledMarkets).length > 0
      );
      queueStateSave();
    })
    .catch((error: unknown) => {
      logOperationalError('monitoring_event_prune_failed', error);
    });
}

export async function stopMonitoringScheduler(): Promise<void> {
  schedulerStarted = false;
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = undefined;
  await schedulerStartup;
  await Promise.allSettled([...inFlight.values()]);
  await stateWriter.flush();
}
