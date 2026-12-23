import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { routingLookups, routingBrokerSource, routingRecords, editRoutingRecord, deleteRoutingRules, createRoutingRules, routingWritesEnabled } from '../db/routingRulesRepository';
import { badRequest, forbidden, AppError } from '../lib/errors';
import {
  asDmaReferenceDatabaseError,
  findInboundActivity,
  findRouterMappings,
  loadRouterReference
} from '../db/dmaReferenceRepository';

export const routerRouter = Router();

routerRouter.get('/router/configuration/reference', requireScreen('router'), async (_req, res, next) => {
  try { res.json({ data: [await routingLookups()] }); } catch (error) { next(asDmaReferenceDatabaseError(error)); }
});
routerRouter.get('/router/configuration/broker/:id', requireScreen('router'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw badRequest('Choose a valid broker ID.');
    res.json({ data: [await routingBrokerSource(id)] });
  } catch (error) { next(error instanceof AppError ? error : asDmaReferenceDatabaseError(error)); }
});
routerRouter.get('/router/configuration/:kind', requireScreen('router'), async (req, res, next) => {
  try {
    if (req.params.kind !== 'rules' && req.params.kind !== 'brokers') throw badRequest('Unknown routing record type.');
    const result = await routingRecords(req.query.router, req.params.kind, stringQuery(req.query.code));
    res.json({ data: result.rows, hasMore: result.truncated });
  } catch (error) { next(error instanceof AppError ? error : asDmaReferenceDatabaseError(error)); }
});
routerRouter.put('/router/configuration/:kind', requireScreen('router'), requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if (user.role !== 'admin' && !user.isSuperAdmin) throw forbidden('Administrator access is required.');
    if (!routingWritesEnabled()) throw forbidden('Database writes are disabled. Set ROUTING_WRITES_ENABLED=true on the compatibility service to re-enable them.');
    if (req.params.kind !== 'rules' && req.params.kind !== 'brokers') throw badRequest('Unknown routing record type.');
    await editRoutingRecord(req.body?.router, req.params.kind, req.body?.before, req.body?.after);
    console.info(JSON.stringify({ event: 'routing_record_edited', actor: user.userId, router: req.body.router, kind: req.params.kind, atUtc: new Date().toISOString() }));
    res.status(204).end();
  } catch (error) { next(error instanceof AppError ? error : asDmaReferenceDatabaseError(error)); }
});
routerRouter.delete('/router/configuration/rules', requireScreen('router'), requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if (user.role !== 'admin' && !user.isSuperAdmin) throw forbidden('Administrator access is required.');
    if (!routingWritesEnabled()) throw forbidden('Database writes are disabled on the compatibility service.');
    const result = await deleteRoutingRules(req.body?.router, req.body?.rules);
    console.info(JSON.stringify({ event:'routing_rules_deleted', actor:user.userId, router:req.body.router, ...result, atUtc:new Date().toISOString() }));
    res.json(result);
  } catch (error) { next(error instanceof AppError ? error : asDmaReferenceDatabaseError(error)); }
});
routerRouter.post('/router/configuration/create', requireScreen('router'), requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if (user.role !== 'admin' && !user.isSuperAdmin) throw forbidden('Administrator access is required.');
    if (!routingWritesEnabled()) throw forbidden('Database writes are disabled on the compatibility service.');
    const result = await createRoutingRules(req.body);
    console.info(JSON.stringify({ event: 'routing_rules_created', actor: user.userId, ...result, atUtc: new Date().toISOString() }));
    res.json(result);
  } catch (error) { next(error instanceof AppError ? error : asDmaReferenceDatabaseError(error)); }
});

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
    const page=Number(stringQuery(req.query.page)??1);
    if(!Number.isSafeInteger(page)||page<1||page>2147483||!Number.isInteger(pageSize)||pageSize<1){
      res.status(400).json({error:'Invalid mapping page.'});return;
    }
    const rows = await findRouterMappings({
      page,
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
