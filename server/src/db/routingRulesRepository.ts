import sql from 'mssql';
import { getSqlPool, ordersDatabase,reportingViewsEnabled } from './sqlServer';
import { AppError, badRequest } from '../lib/errors';
import { markets as knownMarkets } from '../mockData/reference';

const tables = { RorIn: 'OrderRouter_RorIn', BlpIn: 'OrderRouter_BlpIn', FdsIn: 'OrderRouter_FdsIn' } as const;
// Live SQL maintenance is disabled unless the deployment explicitly enables it.
export function routingWritesEnabled(): boolean {
  return process.env.SQL_UPDATES_ENABLED === 'true' && process.env.ROUTING_WRITES_ENABLED !== 'false';
}
export type RoutingRouter = keyof typeof tables;
export interface RoutingRule { brokerCode: string; marketCode: string; securityCode: string; handleInstruction: number; targetSystemId: number; accountCode: string }
export interface RoutingBroker { brokerId: number; brokerCode: string; marketIdentifierTypeId: number; securityIdentifierTypeId: number }
export function routerDatabase(value: unknown): string {
  if (typeof value !== 'string' || !Object.hasOwn(tables, value)) throw badRequest('Choose RorIn, BlpIn or FdsIn.');
  return tables[value as RoutingRouter];
}
export function routerForHub(hub: number): RoutingRouter {
  if ([1, 8, 4010].includes(hub)) return 'RorIn';
  if ([2, 9, 4012].includes(hub)) return 'BlpIn';
  if ([3, 10, 4011].includes(hub)) return 'FdsIn';
  throw badRequest('Unsupported B2B hub. No router was selected.');
}
const specialView = '[EGY-BROKDBN3].[brok-H].dbo.VW_BS_KSASpecialRouting';
export async function routingLookups() {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query(`
    SELECT B2BBrokerID AS id, Code AS code FROM DMA.B2BBrokers ORDER BY Code, B2BBrokerID;
    SELECT MarketID AS id FROM DMA.Markets ORDER BY MarketID;
  `);
  const sets = result.recordsets as unknown as Record<string, unknown>[][];
  return { brokers: sets[0], markets: sets[1].map(row => ({ id: row.id, name: knownMarkets.find(m => m.marketId === Number(row.id))?.name ?? `Market ${row.id}` })), writesEnabled: routingWritesEnabled() };
}
export async function routingBrokerSource(id: number) {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().input('BrokerID', sql.Int, id).query(`
    SELECT DISTINCT Code AS brokerCode, _IDSourceID AS securityIdentifierTypeId,
      _MarketIdentifierTypeID AS marketIdentifierTypeId, B2BHubID AS hubId
    FROM ${specialView} WHERE B2BBrokerID = @BrokerID;
    SELECT CASE WHEN EXISTS (SELECT 1 FROM ${specialView}
      WHERE B2BBrokerID = @BrokerID AND (RoutingHub = 2 OR CompanyCode = '011'))
      THEN 1 ELSE 0 END AS excludeSaudi;
    SELECT DISTINCT mc.MarketID AS marketId, mc.Value AS marketCode
    FROM DMA.MarketCodes mc WHERE mc.MarketCodeTypeID IN
      (SELECT _MarketIdentifierTypeID FROM ${specialView} WHERE B2BBrokerID = @BrokerID)
    ORDER BY mc.MarketID, mc.Value;
  `);
  const sets = result.recordsets as unknown as Record<string, unknown>[][];
  const candidates = sets[0];
  if (!candidates.length || candidates.some(r => [r.brokerCode, r.securityIdentifierTypeId, r.marketIdentifierTypeId, r.hubId].some(v => v === null || v === undefined))) throw badRequest('Broker not found or required routing details are missing.');
  // The supplied TOP (1) is ambiguous when this view has conflicting mappings.
  return { brokerId: id, candidates, excludeSaudi: Boolean(sets[1][0].excludeSaudi), marketCodes: sets[2] };
}
export async function routingRecords(router: unknown, kind: 'rules' | 'brokers', code?: string) {
  const database = routerDatabase(router);
  const pool = await getSqlPool(ordersDatabase());
  const request = pool.request().input('Code', sql.VarChar(50), code || null);
  const result = await request.query(kind === 'rules' ? `
    SELECT TOP (1001) B2BBrokerCode AS brokerCode, MarketCode AS marketCode,
      CONVERT(varchar(50),SecurityCode) AS securityCode, HandleInstruction AS handleInstruction,
      TargetSystemID AS targetSystemId, CONVERT(varchar(50),AccountCode) AS accountCode
    FROM ${database}.${reportingViewsEnabled?.()?'reporting.vw_RouterMappings':'OrderRouter.RoutingConfigurations'}
    WHERE @Code IS NULL OR B2BBrokerCode = @Code ORDER BY B2BBrokerCode, MarketCode, HandleInstruction;
  ` : `
    SELECT TOP (1001) BrokerID AS brokerId, BrokerCode AS brokerCode,
      MatchingMarketCodeTypeID AS marketIdentifierTypeId, MatchingSecurityCodeTypeID AS securityIdentifierTypeId
    FROM ${database}.${reportingViewsEnabled?.()?'reporting.vw_RouterBrokers':'OrderRouter.B2BBrokers'}
    WHERE @Code IS NULL OR BrokerCode = @Code ORDER BY BrokerCode, BrokerID;
  `);
  return { rows: result.recordset.slice(0, 1000), truncated: result.recordset.length > 1000 };
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 50) throw badRequest('Routing codes must contain 1–50 characters.');
  return value.trim();
}
function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw badRequest('Routing IDs must be positive SQL integers.');
  return value;
}
export function validateRoutingRecord(kind: 'rules' | 'brokers', raw: unknown): RoutingRule | RoutingBroker {
  if (!raw || typeof raw !== 'object') throw badRequest('A routing record is required.');
  const row = raw as Record<string, unknown>;
  const brokerCode = text(row.brokerCode);
  if (kind === 'brokers') return { brokerCode, brokerId: integer(row.brokerId), marketIdentifierTypeId: integer(row.marketIdentifierTypeId), securityIdentifierTypeId: integer(row.securityIdentifierTypeId) };
  const targetSystemId = integer(row.targetSystemId), handleInstruction = integer(row.handleInstruction);
  if (targetSystemId > 4 || handleInstruction > 3) throw badRequest('Choose target system 1–4 and handle instruction 1–3.');
  return { brokerCode, marketCode: text(row.marketCode), securityCode: text(row.securityCode), accountCode: text(row.accountCode), targetSystemId, handleInstruction };
}
export async function editRoutingRecord(router: unknown, kind: 'rules' | 'brokers', before: unknown, after: unknown) {
  const database = routerDatabase(router), original = validateRoutingRecord(kind, before), updated = validateRoutingRecord(kind, after);
  const columns = kind === 'rules'
    ? { brokerCode: 'B2BBrokerCode', marketCode: 'MarketCode', securityCode: 'SecurityCode', handleInstruction: 'HandleInstruction', targetSystemId: 'TargetSystemID', accountCode: 'AccountCode' }
    : { brokerId: 'BrokerID', brokerCode: 'BrokerCode', marketIdentifierTypeId: 'MatchingMarketCodeTypeID', securityIdentifierTypeId: 'MatchingSecurityCodeTypeID' };
  const table = `${database}.OrderRouter.${kind === 'rules' ? 'RoutingConfigurations' : 'B2BBrokers'}`;
  const pool = await getSqlPool(ordersDatabase()), transaction = pool.transaction();
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const request = transaction.request();
    const entries = Object.entries(columns);
    for (const [key] of entries) {
      const oldValue = (original as unknown as Record<string, string | number>)[key], newValue = (updated as unknown as Record<string, string | number>)[key];
      request.input(`old_${key}`, typeof oldValue === 'number' ? sql.Int : sql.VarChar(50), oldValue);
      request.input(`new_${key}`, typeof newValue === 'number' ? sql.Int : sql.VarChar(50), newValue);
    }
    const predicate = entries.map(([key, column]) => `${column} = @old_${key}`).join(' AND ');
    const newPredicate = entries.map(([key, column]) => `${column} = @new_${key}`).join(' AND ');
    const result = await request.query(`
      IF (SELECT COUNT_BIG(*) FROM ${table} WITH (UPDLOCK,HOLDLOCK) WHERE ${predicate}) <> 1
        THROW 50010, 'Record changed or is ambiguous. Refresh before editing.', 1;
      IF EXISTS (SELECT 1 FROM ${table} WITH (UPDLOCK,HOLDLOCK) WHERE ${newPredicate} AND NOT (${predicate}))
        THROW 50011, 'The edited record already exists.', 1;
      UPDATE ${table} SET ${entries.map(([key, column]) => `${column} = @new_${key}`).join(', ')} WHERE ${predicate};
      SELECT @@ROWCOUNT AS changed;
    `);
    if (result.recordset[0]?.changed !== 1) throw new AppError(409, 'Record changed. Refresh before editing.');
    await transaction.commit();
  } catch (error) {
    await transaction.rollback().catch(() => undefined);
    if ((error as { number?: number }).number === 50010 || (error as { number?: number }).number === 50011) throw new AppError(409, 'Record changed, duplicated or ambiguous. Refresh before editing.');
    throw error;
  }
}

export async function deleteRoutingRules(router: unknown, raw: unknown) {
  const database = routerDatabase(router);
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 200) throw badRequest('Select 1–200 routing rules.');
  const rules = raw.map(row => validateRoutingRecord('rules', row) as RoutingRule);
  if (new Set(rules.map(row => JSON.stringify(row))).size !== rules.length) throw badRequest('Duplicate routing selections are not allowed.');
  const pool = await getSqlPool(ordersDatabase()), transaction = pool.transaction();
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    for (const rule of rules) {
      const request = transaction.request();
      const columns = { brokerCode:'B2BBrokerCode', marketCode:'MarketCode', securityCode:'SecurityCode', handleInstruction:'HandleInstruction', targetSystemId:'TargetSystemID', accountCode:'AccountCode' };
      for (const [key, value] of Object.entries(rule)) request.input(key, typeof value === 'number' ? sql.Int : sql.VarChar(50), value);
      const predicate = Object.entries(columns).map(([key,column]) => `${column}=@${key}`).join(' AND ');
      const result = await request.query(`
        SET XACT_ABORT ON;
        IF (SELECT COUNT_BIG(*) FROM ${database}.OrderRouter.RoutingConfigurations WITH (UPDLOCK,HOLDLOCK) WHERE ${predicate}) <> 1
          THROW 50010, 'A selected rule changed or is ambiguous. Refresh and select again.', 1;
        DELETE FROM ${database}.OrderRouter.RoutingConfigurations WHERE ${predicate};
        SELECT @@ROWCOUNT AS changed;
      `);
      if (result.recordset[0]?.changed !== 1) throw new AppError(409, 'A selected rule changed. No rules were deleted.');
    }
    await transaction.commit();
    return { deleted: rules.length };
  } catch (error) {
    await transaction.rollback().catch(() => undefined);
    if ((error as {number?:number}).number === 50010) throw new AppError(409, 'A selected rule changed or is ambiguous. No rules were deleted. Refresh and select again.');
    throw error;
  }
}

export async function createRoutingRules(raw: unknown) {
  const input = raw as { brokerId?: unknown; targetSystemId?: unknown; marketIds?: unknown; expectedSource?: unknown } | null;
  const brokerId = integer(input?.brokerId), target = integer(input?.targetSystemId);
  if (target > 4 || !Array.isArray(input?.marketIds) || !input.marketIds.length || input.marketIds.length > 100) throw badRequest('Choose a target system and 1–100 markets.');
  const marketIds = new Set(input.marketIds.map(integer));
  const source = await routingBrokerSource(brokerId);
  if (JSON.stringify(input.expectedSource) !== JSON.stringify(source)) throw new AppError(409, 'Broker source details changed. Reload the broker and preview again.');
  if (source.candidates.length !== 1) throw badRequest('Conflicting broker source details must be resolved first.');
  const broker = source.candidates[0];
  const router = routerForHub(Number(broker.hubId)), database = routerDatabase(router);
  const codes = [...new Set(source.marketCodes.filter(m => marketIds.has(Number(m.marketId)) && (!source.excludeSaudi || Number(m.marketId) !== 14)).map(m => String(m.marketCode)))];
  if (!codes.length || codes.length > 500) throw badRequest('No matching market codes, or too many codes for one transaction.');
  const pool = await getSqlPool(ordersDatabase()), transaction = pool.transaction();
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const request = transaction.request()
      .input('Broker', sql.Int, brokerId).input('Code', sql.VarChar(50), text(broker.brokerCode))
      .input('MarketType', sql.Int, integer(Number(broker.marketIdentifierTypeId)))
      .input('SecurityType', sql.Int, integer(Number(broker.securityIdentifierTypeId)))
      .input('Target', sql.Int, target);
    const values = codes.map((code, i) => { request.input(`Code${i}`, sql.VarChar(50), text(code)); return `(@Code${i})`; }).join(',');
    const result = await request.query(`
      SET XACT_ABORT ON;
      DECLARE @Instructions TABLE (Instruction int NOT NULL);
      IF @Target=2 INSERT INTO @Instructions VALUES (1);
      ELSE INSERT INTO @Instructions VALUES (2),(3);
      IF EXISTS (SELECT 1 FROM ${database}.OrderRouter.B2BBrokers WITH (UPDLOCK,HOLDLOCK)
        WHERE (BrokerID = @Broker OR BrokerCode = @Code) AND
          (BrokerID <> @Broker OR BrokerCode <> @Code OR MatchingMarketCodeTypeID <> @MarketType OR MatchingSecurityCodeTypeID <> @SecurityType
           OR MatchingMarketCodeTypeID IS NULL OR MatchingSecurityCodeTypeID IS NULL))
        THROW 50012, 'Existing broker registration conflicts with source details.', 1;
      DECLARE @Inserted TABLE (MarketCode varchar(50));
      IF EXISTS (SELECT 1 FROM ${database}.OrderRouter.RoutingConfigurations r WITH (UPDLOCK,HOLDLOCK)
        INNER JOIN (VALUES ${values}) c(MarketCode) ON r.MarketCode=c.MarketCode
        WHERE r.B2BBrokerCode=@Code AND r.SecurityCode=-1 AND r.AccountCode=-1
          AND r.HandleInstruction IN (SELECT Instruction FROM @Instructions) AND (r.TargetSystemID<>@Target OR r.TargetSystemID IS NULL))
        THROW 50012, 'Existing routing target conflicts with proposed rules.', 1;
      INSERT INTO ${database}.OrderRouter.RoutingConfigurations
        (B2BBrokerCode,MarketCode,SecurityCode,HandleInstruction,TargetSystemID,AccountCode)
        OUTPUT inserted.MarketCode INTO @Inserted
      SELECT @Code,c.MarketCode,-1,h.Instruction,@Target,-1
      FROM (VALUES ${values}) c(MarketCode) CROSS JOIN @Instructions h
      WHERE NOT EXISTS (SELECT 1 FROM ${database}.OrderRouter.RoutingConfigurations r WITH (UPDLOCK,HOLDLOCK)
        WHERE r.B2BBrokerCode=@Code AND r.MarketCode=c.MarketCode AND r.SecurityCode=-1
          AND r.HandleInstruction=h.Instruction AND r.TargetSystemID=@Target AND r.AccountCode=-1);
      IF NOT EXISTS (SELECT 1 FROM ${database}.OrderRouter.B2BBrokers WITH (UPDLOCK,HOLDLOCK) WHERE BrokerID=@Broker AND BrokerCode=@Code)
        INSERT INTO ${database}.OrderRouter.B2BBrokers
          (BrokerID,BrokerCode,MatchingMarketCodeTypeID,MatchingSecurityCodeTypeID)
          VALUES (@Broker,@Code,@MarketType,@SecurityType);
      SELECT COUNT(*) AS inserted FROM @Inserted;
    `);
    await transaction.commit();
    return { inserted: Number(result.recordset[0].inserted), router };
  } catch (error) {
    await transaction.rollback().catch(() => undefined);
    if ((error as { number?: number }).number === 50012) throw new AppError(409, 'Existing broker registration or routing target conflicts with the proposed configuration.');
    throw error;
  }
}
