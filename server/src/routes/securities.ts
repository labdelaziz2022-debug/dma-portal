import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { badRequest } from '../lib/errors';
import {
  asDmaReferenceDatabaseError,
  findSecurities,
  loadSecuritiesReference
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
    const page = Math.max(1, Number(stringQuery(req.query.page) ?? 1) || 1);
    const result = await findSecurities({
      query: stringQuery(req.query.query),
      marketId: marketId !== undefined && Number.isFinite(marketId) ? marketId : undefined,
      currency: stringQuery(req.query.currency),
      status: status as 'active' | 'suspended' | undefined,
      sellMode: sellMode as 'standard' | 'sell-only' | 'short-enabled' | undefined,
      page,
      pageSize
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
