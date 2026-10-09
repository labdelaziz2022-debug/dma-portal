import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import {
  asDmaReferenceDatabaseError,
  findInboundActivity,
  findRouterMappings,
  loadRouterReference
} from '../db/dmaReferenceRepository';

export const routerRouter = Router();

function stringQuery(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

routerRouter.get('/router/reference', requireScreen('router'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const reference = await cache.getOrSet('router:reference', REFERENCE_TTL_MS, loadRouterReference);
    res.json(buildEnvelope({
      data: [reference],
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    next(asDmaReferenceDatabaseError(error));
  }
});

routerRouter.get('/router/messages', requireScreen('router'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const rows = await findInboundActivity({
      pageSize: resolvePageSize(req.query.pageSize),
      query: stringQuery(req.query.query),
      source: stringQuery(req.query.source),
      b2bBroker: stringQuery(req.query.b2bBroker),
      routeStatus: stringQuery(req.query.routeStatus)
    });
    res.json(buildEnvelope({
      data: rows,
      hasMore: rows.length === resolvePageSize(req.query.pageSize),
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    next(asDmaReferenceDatabaseError(error));
  }
});

routerRouter.get('/router/mappings', requireScreen('router'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const b2bBrokerIdRaw = stringQuery(req.query.b2bBrokerId);
    const b2bBrokerId = b2bBrokerIdRaw === undefined ? undefined : Number(b2bBrokerIdRaw);
    const pageSize = Math.min(Number(stringQuery(req.query.pageSize) ?? 500) || 500, 1000);
    const rows = await findRouterMappings({
      pageSize,
      router: stringQuery(req.query.router),
      b2bBrokerId: b2bBrokerId !== undefined && Number.isFinite(b2bBrokerId) ? b2bBrokerId : undefined,
      b2bBrokerCode: stringQuery(req.query.b2bBrokerCode),
      marketCode: stringQuery(req.query.marketCode),
      marketCodeType: stringQuery(req.query.marketCodeType),
      targetSystem: stringQuery(req.query.targetSystem),
      routeStatus: stringQuery(req.query.routeStatus),
      query: stringQuery(req.query.query)
    });
    res.json(buildEnvelope({
      data: rows,
      hasMore: rows.length === pageSize,
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    next(asDmaReferenceDatabaseError(error));
  }
});
