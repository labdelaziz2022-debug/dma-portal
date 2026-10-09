import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope } from '../lib/envelope';
import { badRequest, notFound } from '../lib/errors';
import {
  asDmaReferenceDatabaseError,
  findB2BrokerDetail,
  findB2Brokers,
  loadB2BrokerReference
} from '../db/dmaReferenceRepository';

export const b2brokerRouter = Router();

function stringQuery(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

b2brokerRouter.get('/b2broker/reference', requireScreen('b2broker'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const reference = await cache.getOrSet('b2broker:reference', REFERENCE_TTL_MS, loadB2BrokerReference);
    res.json(buildEnvelope({
      data: [reference],
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    next(asDmaReferenceDatabaseError(error));
  }
});

b2brokerRouter.get('/b2broker/search', requireScreen('b2broker'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const hubIdRaw = stringQuery(req.query.hubId);
    const hubId = hubIdRaw === undefined ? undefined : Number(hubIdRaw);
    const status = stringQuery(req.query.status);
    if (status && status !== 'active' && status !== 'suspended') {
      throw badRequest('status must be active or suspended.');
    }
    const results = await findB2Brokers({
      query: stringQuery(req.query.query),
      hubId: hubId !== undefined && Number.isFinite(hubId) ? hubId : undefined,
      status: status as 'active' | 'suspended' | undefined,
      marketCodeType: stringQuery(req.query.marketCodeType)
    });
    res.json(buildEnvelope({
      data: results,
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asDmaReferenceDatabaseError(error));
  }
});

b2brokerRouter.get('/b2broker/:id', requireScreen('b2broker'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const b2bBrokerId = Number(req.params.id);
    if (!Number.isInteger(b2bBrokerId) || b2bBrokerId < 0) {
      throw badRequest('B2BrokerID must be a non-negative integer.');
    }
    const bundle = await findB2BrokerDetail(b2bBrokerId);
    if (!bundle) throw notFound(`No B2Broker connection with B2BrokerID ${req.params.id}.`);
    res.json(buildEnvelope({
      data: [bundle],
      appliedScope: { ...describeScope(user), database: 'DMA', access: 'read-only' }
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'AppError') return next(error);
    next(asDmaReferenceDatabaseError(error));
  }
});
