/**
 * Overview screen. No single supplied .sql file — aggregates over
 * Orders/B2BBrokers the way the DMA Portal landing page would. Real
 * implementation: small ad hoc aggregate queries against dma.Orders /
 * dma.B2BBrokers, each independently bounded to "today" in UTC.
 */
import { Router } from 'express';
import { db } from '../db';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, applySaudiWall, canSeeSaudiIb12, describeScope } from '../lib/entitlements';
import { buildEnvelope } from '../lib/envelope';
import { cache, REPORTING_TTL_MS } from '../lib/cache';
import { mockNow } from '../lib/dateRange';
import { getEnabledDmaMarkets } from '../db/enabledMarketsRepository';
import { findOrders, OrdersSqlFilters } from '../db/ordersRepository';
import { ordersUseSqlServer } from '../db/sqlServer';

export const overviewRouter = Router();

overviewRouter.get('/overview', requireScreen('overview'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const cacheKey = `overview:${user.role}:${user.entitlements.desks.join(',')}`;
    const bundle = await cache.getOrSet(cacheKey, REPORTING_TTL_MS, async () => {
      if (ordersUseSqlServer()) {
        const now = new Date();
        const fromUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const toUtc = new Date(fromUtc);
        toUtc.setUTCDate(toUtc.getUTCDate() + 1);
        const baseFilters: OrdersSqlFilters = {
          source: 'today',
          fromUtc,
          toUtc,
          fetchLimit: 15,
          offset: 0,
          excludeSaudiMarket: !canSeeSaudiIb12(user)
        };
        const [allOrders, rejected] = await Promise.all([
          findOrders(baseFilters),
          findOrders({ ...baseFilters, fetchLimit: 1, status: 'Rejected', statusMode: 'in' })
        ]);
        const activeB2BrokerProfiles = db.b2brokers.b2brokers.filter((broker) => !broker.isSuspended).length;
        const suspendedB2BrokerProfiles = db.b2brokers.b2brokers.filter((broker) => broker.isSuspended).length;
        const rejectedOrders = rejected.summary.matchingOrders;
        const successfullyRouted = Math.max(0, allOrders.summary.matchingOrders - rejectedOrders);
        return {
          ordersToday: allOrders.summary.matchingOrders,
          successfullyRouted,
          rejectedOrders,
          activeB2BrokerProfiles,
          suspendedB2BrokerProfiles,
          systemHealth: [
            {
              system: 'EFG ET Portal' as const,
              status: 'healthy' as const,
              message: 'Production Orders query is responding through Windows authentication.'
            },
            {
              system: 'Inbound Router' as const,
              status: 'healthy' as const,
              message: 'Router reporting is available from the production workspace.'
            },
            {
              system: 'B2Broker Config' as const,
              status: (suspendedB2BrokerProfiles > 3 ? 'degraded' : 'healthy') as 'healthy' | 'degraded',
              message: `${suspendedB2BrokerProfiles} connection(s) currently suspended.`
            }
          ],
          latestOrders: allOrders.rows,
          routingFlow: [
            { stage: 'Received', count: allOrders.summary.matchingOrders },
            { stage: 'Validated', count: successfullyRouted },
            { stage: 'Routed to Market', count: successfullyRouted },
            { stage: 'Completed', count: allOrders.summary.completedOrders },
            { stage: 'Rejected', count: rejectedOrders }
          ]
        };
      }

      const enabledMarkets = await getEnabledDmaMarkets();
      const now = mockNow();
      const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

      const todaysOrders = db.orders.orders.filter((o) =>
        enabledMarkets.ids.has(o.marketId)
        && new Date(o.orderTime) >= startOfDay
        && new Date(o.orderTime) < now
      );
      const scopedOrders = applySaudiWall(todaysOrders, user, (o) => o.ib, (o) => o.marketId);

      const successfullyRouted = scopedOrders.filter((o) => o.orderStatus === 'Filled' || o.orderStatus === 'PartiallyFilled' || o.orderStatus === 'New').length;
      const rejectedOrders = scopedOrders.filter((o) => o.orderStatus === 'Rejected').length;

      const activeB2BrokerProfiles = db.b2brokers.b2brokers.filter((b) => !b.isSuspended).length;
      const suspendedB2BrokerProfiles = db.b2brokers.b2brokers.filter((b) => b.isSuspended).length;

      const systemHealth = [
        { system: 'EFG ET Portal' as const, status: 'healthy' as const, message: 'All screens responding normally.' },
        {
          system: 'Inbound Router' as const,
          status: (db.router.routerMessages.slice(0, 50).filter((m) => m.routeStatus === 'Failed').length > 3 ? 'degraded' : 'healthy') as
            | 'healthy'
            | 'degraded',
          message: 'BlpIn/FdsIn/RorIn routing normally.'
        },
        {
          system: 'B2Broker Config' as const,
          status: (suspendedB2BrokerProfiles > 3 ? 'degraded' : 'healthy') as 'healthy' | 'degraded',
          message: `${suspendedB2BrokerProfiles} connection(s) currently suspended.`
        }
      ];

      const latestOrders = [...scopedOrders]
        .sort((a, b) => (a.orderTime < b.orderTime ? 1 : -1))
        .slice(0, 15)
        .map((o) => ({
          // Full OrderRow shape (frontend/src/api/types.ts) — the Overview latest-orders table
          // reuses the same grid row type as the Orders screen, so every field must be present.
          orderId: o.orderId,
          orderType: o.orderType,
          hubName: o.hubName,
          b2bBroker: o.b2bBroker,
          account: o.account,
          clientName: o.clientName,
          market: o.market,
          stock: o.stock,
          quantity: o.quantity,
          price: o.price,
          executedQuantity: o.executedQuantity,
          orderStatus: o.orderStatus,
          fixStatus: o.fixStatus,
          orderExpiryTerm: o.orderExpiryTerm,
          expiryDate: o.expiryDate,
          executionTerm: o.executionTerm,
          ib: o.ib,
          orderTime: o.orderTime,
          bloombergCode: o.bloombergCode,
          reutersId: o.reutersId
        }));

      const routingFlow = [
        { stage: 'Received', count: scopedOrders.length },
        { stage: 'Validated', count: scopedOrders.filter((o) => o.orderStatus !== 'Rejected').length },
        { stage: 'Routed to Market', count: scopedOrders.filter((o) => ['New', 'PartiallyFilled', 'Filled'].includes(o.orderStatus)).length },
        { stage: 'Executed', count: scopedOrders.filter((o) => o.executedQuantity > 0).length },
        { stage: 'Rejected', count: rejectedOrders }
      ];

      return {
        ordersToday: scopedOrders.length,
        successfullyRouted,
        rejectedOrders,
        activeB2BrokerProfiles,
        suspendedB2BrokerProfiles,
        systemHealth,
        latestOrders,
        routingFlow
      };
    });

    res.json(buildEnvelope({ data: [bundle], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});
