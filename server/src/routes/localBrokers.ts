import { Router } from 'express';
import {
  asLocalBrokersDatabaseError,
  findLocalBrokerMarkets, localBrokerReferences, changeLocalBrokerAssignment, type LocalBrokerOperation
} from '../db/localBrokersRepository';
import { ordersUseSqlServer } from '../db/sqlServer';
import { requireScreen } from '../middleware/requireScreen';
import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { buildEnvelope } from '../lib/envelope';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { AppError, forbidden, badRequest } from '../lib/errors';
import { routingWritesEnabled } from '../db/routingRulesRepository';

export const localBrokersRouter = Router();

localBrokersRouter.get('/local-brokers/reference', requireScreen('local-brokers'), async (_req, res, next) => {
  try { res.json({data:[await localBrokerReferences()]}); } catch (error) { next(asLocalBrokersDatabaseError(error)); }
});
localBrokersRouter.post('/local-brokers/manage/:operation', requireScreen('local-brokers'), requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if (user.role !== 'admin' && !user.isSuperAdmin) throw forbidden('Administrator access is required.');
    if (!routingWritesEnabled()) throw forbidden('Database writes are disabled on the compatibility service.');
    if (!ordersUseSqlServer()) throw badRequest('Local broker changes require a live DMA SQL connection.');
    const operation = String(req.params.operation);
    if (!['create','update','default','delete'].includes(operation)) throw badRequest('Unknown local broker operation.');
    const result = await changeLocalBrokerAssignment(operation as LocalBrokerOperation, req.body);
    cache.delete('local-brokers:lookup');
    console.info(JSON.stringify({event:'local_broker_changed',actor:user.userId,...result,atUtc:new Date().toISOString()}));
    res.status(204).end();
  } catch (error) { next(error instanceof AppError ? error : asLocalBrokersDatabaseError(error)); }
});

localBrokersRouter.get('/local-brokers', requireScreen('local-brokers'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const forceRefresh = req.query.refresh !== undefined;
    const loadRows = () => findLocalBrokerMarkets();
    const rows = ordersUseSqlServer()
      ? forceRefresh
        ? await loadRows()
        : await cache.getOrSet('local-brokers:lookup', REFERENCE_TTL_MS, loadRows)
      : [];
    if (forceRefresh && ordersUseSqlServer()) cache.set('local-brokers:lookup', rows, REFERENCE_TTL_MS);

    res.json(buildEnvelope({
      data: rows,
      totalCount: rows.length,
      appliedScope: {
        ...describeScope(user),
        dataSource: ordersUseSqlServer() ? 'DMA' : 'mock'
      },
      warnings: ordersUseSqlServer() ? [] : ['Local broker assignments require the DMA SQL Server connection.']
    }));
  } catch (error) {
    next(ordersUseSqlServer() ? asLocalBrokersDatabaseError(error) : error);
  }
});
