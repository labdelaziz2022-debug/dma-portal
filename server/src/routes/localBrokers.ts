import { Router } from 'express';
import {
  asLocalBrokersDatabaseError,
  findLocalBrokerMarkets
} from '../db/localBrokersRepository';
import { ordersUseSqlServer } from '../db/sqlServer';
import { requireScreen } from '../middleware/requireScreen';
import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { buildEnvelope } from '../lib/envelope';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';

export const localBrokersRouter = Router();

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
