import {brokerSearchTerms} from '../lib/brokerWorkspaceSearch';
import { cache, REFERENCE_TTL_MS } from '../lib/cache';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope } from '../lib/envelope';
import { AppError, badRequest, forbidden, notFound } from '../lib/errors';
import { brokerInteger, brokerMaintenanceView, changeBrokerConfiguration } from '../db/b2brokerMaintenance';
import { ordersUseSqlServer } from '../db/sqlServer';
import { routingWritesEnabled } from '../db/routingRulesRepository';
import {
  asDmaReferenceDatabaseError,
  findB2BrokerDetail,
  findB2Brokers,
  loadB2BrokerReference
} from '../db/dmaReferenceRepository';

export const b2brokerRouter = Router();

function requireBrokerAdmin(req: Parameters<typeof requireAuthenticatedUser>[0]) {
  const user=requireAuthenticatedUser(req);
  if(user.role!=='admin'&&!user.isSuperAdmin)throw forbidden('Administrator access is required for broker maintenance.');
  if(!ordersUseSqlServer())throw badRequest('Broker maintenance requires a live DMA SQL connection.');
  return user;
}
b2brokerRouter.get('/b2broker/:id/manage/:section',requireScreen('b2broker'),requireScreen('access-control'),async(req,res,next)=>{
  try{requireBrokerAdmin(req);const data=await brokerMaintenanceView(brokerInteger(String(req.params.id)),String(req.params.section));res.json({data:[{...data,writesEnabled:routingWritesEnabled()}]});}
  catch(error){next(error instanceof AppError?error:asDmaReferenceDatabaseError(error));}
});
b2brokerRouter.post('/b2broker/:id/manage/:section/:operation',requireScreen('b2broker'),requireScreen('access-control'),async(req,res,next)=>{
  try{
    const user=requireBrokerAdmin(req);if(!routingWritesEnabled())throw forbidden('Database writes are disabled on the compatibility service.');
    if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))throw badRequest('Configuration values are required.');
    const id=brokerInteger(String(req.params.id));await changeBrokerConfiguration(id,String(req.params.section),String(req.params.operation),req.body);
    cache.delete('b2broker:reference');
    console.info(JSON.stringify({event:'broker_configuration_changed',actor:user.userId,brokerId:id,section:req.params.section,operation:req.params.operation,atUtc:new Date().toISOString()}));
    res.status(204).end();
  }catch(error){next(error instanceof AppError?error:asDmaReferenceDatabaseError(error));}
});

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
    if(hubIdRaw!==undefined&&(!Number.isInteger(hubId)||Number(hubId)<0||Number(hubId)>32767))throw badRequest('Choose a valid hub ID.');
    for(const key of ['query','brokerId','brokerCode','internationalBrokerName','internationalBrokerId','fundManager','marketCodeType']){if(req.query[key]!==undefined&&typeof req.query[key]!=='string')throw badRequest(`${key} must be text.`);const value=stringQuery(req.query[key]);if(value&&value.length>200)throw badRequest(`${key} is limited to 200 characters.`);}
    if (status && status !== 'active' && status !== 'suspended') {
      throw badRequest('status must be active or suspended.');
    }
    const warnings:string[]=[];
    const fields=['brokerId','brokerCode','internationalBrokerName','internationalBrokerId','fundManager'] as const;
    const extra=Object.fromEntries(fields.map(key=>[key,stringQuery(req.query[key])]));
    for(const key of ['brokerId','internationalBrokerId'])if(extra[key]&&brokerSearchTerms(extra[key]).some(value=>!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>2147483647))throw badRequest(`${key} must contain numeric IDs separated by commas.`);
    const results = await findB2Brokers({
      ...extra,
      query: stringQuery(req.query.query),
      hubId: hubId !== undefined && Number.isFinite(hubId) ? hubId : undefined,
      status: status as 'active' | 'suspended' | undefined,
      marketCodeType: stringQuery(req.query.marketCodeType)
    },warnings);
    res.json(buildEnvelope({
      data: results,warnings,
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
