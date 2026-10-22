import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { badRequest } from '../lib/errors';
import {
  asDmaReferenceDatabaseError,
  findSecurities,
  loadSecuritiesReference,
  securitySortSql
} from '../db/dmaReferenceRepository';

export const securitiesRouter = Router();

function stringQuery(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

securitiesRouter.get('/securities/reference', requireScreen('securities'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const reference = await cache.getOrSet('securities:reference', REFERENCE_TTL_MS, loadSecuritiesReference);
    res.json(buildEnvelope({
      data: [reference],
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    next(asDmaReferenceDatabaseError(error));
  }
});

securitiesRouter.get('/securities', requireScreen('securities'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if(Object.values(req.query).some(value=>typeof value!=='string'))throw badRequest('Filters must contain single text values.');
    const marketIdRaw = stringQuery(req.query.marketId);
    const marketId = marketIdRaw === undefined ? undefined : Number(marketIdRaw);
    const status = stringQuery(req.query.status);
    const sellMode = stringQuery(req.query.sellMode);
    if (status && status !== 'active' && status !== 'suspended') {
      throw badRequest('status must be active or suspended.');
    }
    if (sellMode && !['standard', 'sell-only', 'short-enabled'].includes(sellMode)) {
      throw badRequest('sellMode must be standard, sell-only, or short-enabled.');
    }

    const pageSize = resolvePageSize(req.query.pageSize ?? 100);
    const page = Number(req.query.page ?? 1);
    if(!Number.isSafeInteger(page)||page<1||page>1000000)throw badRequest('page must be an integer between 1 and 1000000.');
    if (marketId !== undefined && (!Number.isSafeInteger(marketId) || marketId < 1 || marketId > 2147483647)) {
      throw badRequest('Choose a valid market ID.');
    }
    const sortKey=stringQuery(req.query.sortKey)??'securityId',sortDirection=stringQuery(req.query.sortDirection)??'asc';
    securitySortSql(sortKey,sortDirection);
    const result = await findSecurities({
      query: stringQuery(req.query.query),
      marketId: marketId !== undefined && Number.isFinite(marketId) ? marketId : undefined,
      currency: stringQuery(req.query.currency),
      status: status as 'active' | 'suspended' | undefined,
      sellMode: sellMode as 'standard' | 'sell-only' | 'short-enabled' | undefined,
      page,
      pageSize,
      sortKey,
      sortDirection:sortDirection as 'asc'|'desc'
    });

    res.json(buildEnvelope({
      data: result.rows,
      totalCount: result.totalCount,
      hasMore: page * pageSize < result.totalCount,
      nextCursor: page * pageSize < result.totalCount ? String(page + 1) : null,
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only', page, pageSize }
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asDmaReferenceDatabaseError(error));
  }
});
