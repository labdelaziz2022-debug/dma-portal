import {escapeCsvCell as csvCell} from '../lib/csv';
import { Router } from 'express';
import {
  AccountCodeClientState,
  AccountCodeCoverageFilters,
  AccountCodeCoverageIssueFilter,
  AccountCodeMatchMode,
  AccountCodeResultStatus,
  AccountCodeSearchFilters,
  AccountCodeSearchKind,
  asAccountCodesDatabaseError,
  loadAccountCodeCoverage,
  loadAccountCodeDuplicateAlert,
  loadAccountCodeReference,
  searchAccountCodes
} from '../db/accountCodesRepository';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { badRequest } from '../lib/errors';
import { cache, REFERENCE_TTL_MS, REPORTING_TTL_MS } from '../lib/cache';

export const accountCodesRouter = Router();
const MAX_INPUT_CODES = 2_000;
const EXPORT_LIMIT = 5_000;

function cleanText(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseFilters(raw: unknown, exportMode = false): AccountCodeSearchFilters {
  const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const searchKind: AccountCodeSearchKind = body.searchKind === 'client' ? 'client' : 'codes';
  const matchModes = new Set(['exact', 'contains', 'starts-with', 'ends-with']);
  const matchMode = (matchModes.has(String(body.matchMode)) ? body.matchMode : 'exact') as AccountCodeMatchMode;
  const statuses = new Set(['all', 'found', 'missing', 'multiple']);
  const status = (statuses.has(String(body.status)) ? body.status : 'all') as AccountCodeResultStatus;
  const clientStates = new Set(['all', 'active', 'suspended']);
  const clientState = (clientStates.has(String(body.clientState)) ? body.clientState : 'all') as AccountCodeClientState;
  const codes = Array.isArray(body.codes)
    ? body.codes.slice(0, MAX_INPUT_CODES).map((value) => cleanText(value)).filter(Boolean)
    : [];
  const clientQuery = cleanText(body.clientQuery, 300);
  if (searchKind === 'codes' && codes.length === 0) throw badRequest('Enter at least one account code.');
  if (searchKind === 'client' && !clientQuery) throw badRequest('Enter a Client ID.');
  if (matchMode !== 'exact' && searchKind === 'codes' && codes.some((value) => value.length < 2)) {
    throw badRequest('Like searches require at least two characters per code.');
  }
  const rawType = Number(body.accountCodeTypeId);
  return {
    searchKind,
    codes,
    clientQuery,
    matchMode,
    status,
    accountCodeTypeId: Number.isInteger(rawType) && rawType > 0 ? rawType : undefined,
    market: cleanText(body.market, 30) || 'all',
    clientState,
    resultSearch: cleanText(body.resultSearch, 300),
    page: exportMode ? 1 : Math.max(1, Math.trunc(Number(body.page) || 1)),
    pageSize: exportMode ? EXPORT_LIMIT : resolvePageSize(body.pageSize ?? 100)
  };
}


function positiveInteger(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseCoverageFilters(raw: unknown): AccountCodeCoverageFilters {
  const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const issues = new Set(['all', 'missing-code', 'duplicate', 'broker-setup']);
  return {
    issue: (issues.has(String(body.issue)) ? body.issue : 'all') as AccountCodeCoverageIssueFilter,
    marketId: positiveInteger(body.marketId),
    clientSearch: cleanText(body.clientSearch, 300),
    page: Math.max(1, Math.trunc(Number(body.page) || 1)),
    pageSize: resolvePageSize(body.pageSize ?? 100)
  };
}

function scope(user:ReturnType<typeof requireAuthenticatedUser>){return user.access&&!user.access.allMarkets?user.access.markets:undefined}
accountCodesRouter.get('/account-codes/reference', requireScreen('codes'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const reference = await cache.getOrSet('account-codes:reference'+JSON.stringify(scope(user)), REFERENCE_TTL_MS, ()=>loadAccountCodeReference(scope(user)));
    res.json(buildEnvelope({ data: [reference], appliedScope: { ...describeScope(user), database: 'DMA', clientsSource: 'dma.AccountCodes.AccountID', access: 'read-only' } }));
  } catch (error) {
    next(asAccountCodesDatabaseError(error));
  }
});

accountCodesRouter.post('/account-codes/coverage', requireScreen('codes'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const filters = parseCoverageFilters(req.body);
    const result = await loadAccountCodeCoverage(filters,scope(user));
    res.json({
      ...buildEnvelope({
        data: result.rows.map(row=>({...row,clientName:user.entitlements.canRevealNin?row.clientName:null})),
        totalCount: result.totalCount,
        hasMore: filters.page * filters.pageSize < result.totalCount,
        nextCursor: filters.page * filters.pageSize < result.totalCount ? String(filters.page + 1) : null,
        appliedScope: { ...describeScope(user), database: 'DMA', markets: 'DMA enabled only', page: filters.page, pageSize: filters.pageSize }
      }),
      summary: result.summary,
      marketSummary: result.marketSummary
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asAccountCodesDatabaseError(error));
  }
});

accountCodesRouter.get('/account-codes/duplicate-alert', requireScreen('codes'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const alert = await cache.getOrSet('account-codes:duplicate-alert'+JSON.stringify(scope(user)), REPORTING_TTL_MS, ()=>loadAccountCodeDuplicateAlert(scope(user)));
    res.json(buildEnvelope({ data: [alert], appliedScope: { ...describeScope(user), database: 'DMA', markets: 'DMA enabled only' } }));
  } catch (error) {
    next(asAccountCodesDatabaseError(error));
  }
});

accountCodesRouter.post('/account-codes/search', requireScreen('codes'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const filters = parseFilters(req.body);
    const result = await searchAccountCodes(filters,scope(user));
    res.json({
      ...buildEnvelope({
        data: result.rows.map(row=>({...row,clientName:user.entitlements.canRevealNin?row.clientName:null})),
        totalCount: result.totalCount,
        hasMore: filters.page * filters.pageSize < result.totalCount,
        nextCursor: filters.page * filters.pageSize < result.totalCount ? String(filters.page + 1) : null,
        appliedScope: { ...describeScope(user), database: 'DMA', clientsSource: 'dma.AccountCodes.AccountID', access: 'read-only', page: filters.page, pageSize: filters.pageSize }
      }),
      summary: result.summary
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asAccountCodesDatabaseError(error));
  }
});

accountCodesRouter.post('/account-codes/export', requireScreen('codes'), async (req, res, next) => {
  try {
    const user=requireAuthenticatedUser(req);
    const filters = parseFilters(req.body, true);
    const result = await searchAccountCodes(filters,scope(user));
    const columns = ['Requested value', 'Match status', 'Account code', 'Code type', 'Client ID', 'End client', 'Market', 'All matches', 'Rows in same market/type slot', 'Clients in same market/type slot', 'Also used in other markets', 'Also used under other types', 'Duplicate input'];
    const lines = result.rows.map((row) => [
      row.requestedValue,
      row.matchStatus,
      row.accountCodeValue,
      row.accountCodeType,
      row.clientId,
      user.entitlements.canRevealNin?row.clientName:null,
      row.market,
      row.matchCount,
      row.slotMatchCount,
      row.slotClientCount,
      row.multipleMarkets ? 'Yes' : 'No',
      row.multipleTypes ? 'Yes' : 'No',
      row.inputDuplicateCount > 1 ? 'Yes' : 'No'
    ].map((value) => csvCell(value)).join(','));
    res.json({
      csv: `\uFEFF${columns.map((value) => csvCell(value)).join(',')}\r\n${lines.join('\r\n')}`,
      rows: result.rows.map(row=>({...row,clientName:user.entitlements.canRevealNin?row.clientName:null})),
      summary: result.summary,
      missingCodes: [...new Set(result.rows.filter((row) => row.matchStatus === 'Missing').map((row) => row.requestedValue))],
      warnings: result.totalCount > EXPORT_LIMIT ? [`Export contains the first ${EXPORT_LIMIT} filtered rows.`] : []
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asAccountCodesDatabaseError(error));
  }
});
