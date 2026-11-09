import {automaticBrokerGroups,loadEtBrokerIdentities} from '../db/etBrokerGroups';
import { describeSqlConnection, ordersUseSqlServer } from "../db/sqlServer";
import {atdlUnavailableMessage,describeAtdlConnection} from '../db/atdlAnalysisRepository';
/**
 * Access control screen — admin-only. Role -> screen permission matrix and
 * B2Broker groups/client lists. All writes are in-memory only (never
 * persisted to "SQL" — the mock's one deliberately-mutable screen).
 */
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { buildEnvelope } from '../lib/envelope';
import { badRequest, notFound, forbidden, AppError } from '../lib/errors';
import { clientListGroupsState, roleMatrixState, ClientListGroup } from '../mockData/accessControl';
import { roleMatrixPatch } from '../lib/accessControlValidation';

export const accessControlRouter = Router();


accessControlRouter.get('/access-control/database/connection',requireScreen('access-control'),async(req,res,next)=>{
  try {
    const user=requireAuthenticatedUser(req);
    if(!user.isSuperAdmin)throw forbidden('Super administrator access required.');
    if(!ordersUseSqlServer())throw badRequest('Demo data is active. Restart from PowerShell with npm.cmd run dev:sql to enable Windows-authenticated SQL.');
    try {
      const connection=await describeSqlConnection();
      res.json(buildEnvelope({data:[{server:process.env.SQL_SERVER,database:connection.database,windowsIdentity:connection.windowsIdentity,authentication:'Windows Integrated Authentication'}],appliedScope:describeScope(user)}));
    } catch {throw new AppError(503,'Could not connect using the Windows account running the API. Check company network/VPN, SQL permissions, ODBC driver and SQL certificate trust.');}
  }catch(error){next(error);}
});

accessControlRouter.get('/access-control/database/atdl-connection',requireScreen('access-control'),async(req,res,next)=>{
  try{
    const user=requireAuthenticatedUser(req);
    if(!user.isSuperAdmin)throw forbidden('Super administrator access required.');
    if(!ordersUseSqlServer())throw badRequest('Demo data is active. Restart with npm.cmd run dev:sql before testing PostTrade.');
    try{
      const connection=await describeAtdlConnection();
      res.json(buildEnvelope({data:[{...connection,authentication:'Windows Integrated Authentication',objects:'pti.Orders · pti.Executions'}],appliedScope:describeScope(user)}));
    }catch(error){throw new AppError(503,atdlUnavailableMessage(error));}
  }catch(error){next(error);}
});

accessControlRouter.get('/access-control/role-matrix', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({ data: [roleMatrixState], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});

accessControlRouter.put('/access-control/role-matrix', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const patch = roleMatrixPatch(req.body);
    for (const [role, screens] of Object.entries(patch)) Object.assign(roleMatrixState[role as keyof typeof roleMatrixState], screens);

    // Admin always keeps access to Access control itself — an admin can't lock themselves out.
    roleMatrixState.admin['access-control'] = true;

    res.json(buildEnvelope({ data: [roleMatrixState], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});

accessControlRouter.get('/access-control/client-list-groups', requireScreen('access-control'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({ data: [...clientListGroupsState,...automaticBrokerGroups(await loadEtBrokerIdentities())], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});

function validateGroupBody(body: unknown): Omit<ClientListGroup, 'id'> {
  const b = body as Partial<ClientListGroup> | undefined;
  if (!b || typeof b !== 'object') throw badRequest('Request body must describe a client-list group.');
  if (typeof b.name !== 'string' || !b.name.trim()) throw badRequest('name is required.');
  if (b.side !== 'buy' && b.side !== 'sell') throw badRequest("side must be 'buy' or 'sell'.");
  if (b.groupingKey !== 'IB' && b.groupingKey !== 'IB+FM') throw badRequest("groupingKey must be 'IB' or 'IB+FM'.");
  if (!Array.isArray(b.rawCodes) || !b.rawCodes.every((c) => typeof c === 'string')) throw badRequest('rawCodes must be an array of strings.');
  return { name: b.name.trim(), side: b.side, groupingKey: b.groupingKey, rawCodes: b.rawCodes };
}

accessControlRouter.post('/access-control/client-list-groups', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const parsed = validateGroupBody(req.body);
    const group: ClientListGroup = { id: `clg-${Date.now()}-${Math.floor(Math.random() * 1000)}`, ...parsed };
    clientListGroupsState.push(group);
    res.status(201).json(buildEnvelope({ data: [group], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});

accessControlRouter.put('/access-control/client-list-groups/:id', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const id = String(req.params.id);
    const idx = clientListGroupsState.findIndex((g) => g.id === id);
    if (idx === -1) throw notFound(`No client-list group with id ${req.params.id}.`);
    const parsed = validateGroupBody(req.body);
    clientListGroupsState[idx] = { id, ...parsed };
    res.json(buildEnvelope({ data: [clientListGroupsState[idx]], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});

accessControlRouter.delete('/access-control/client-list-groups/:id', requireScreen('access-control'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const idx = clientListGroupsState.findIndex((g) => g.id === req.params.id);
    if (idx === -1) throw notFound(`No client-list group with id ${req.params.id}.`);
    const [removed] = clientListGroupsState.splice(idx, 1);
    res.json(buildEnvelope({ data: [removed], appliedScope: describeScope(user) }));
  } catch (err) {
    next(err);
  }
});
