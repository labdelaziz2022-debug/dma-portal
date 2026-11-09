import { logOperationalError } from '../lib/logging';
import { AppError } from '../lib/errors';
import { marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase,reportingViewsEnabled } from './sqlServer';
import sql from 'mssql';
import { badRequest } from '../lib/errors';
import { routingWritesEnabled } from './routingRulesRepository';

export interface SqlLocalBrokerMarketRow {
  localBrokerMarketId: string;
  marketId: number;
  market: string;
  marketName: string;
  localBrokerId: string;
  localBrokerCode: string;
  localBrokerSuspended: boolean;
  b2bBrokerId: string | null;
  b2bBroker: string | null;
  isDefault: boolean;
  securityCodeTypeId: string | null;
  symbolCodeTypeId: string | null;
  marketCodeTypeId: string | null;
  accountCodeTypeId: string | null;
  destinationHubId: string | null;
  fixProtocolVersionId: string | null;
}

interface UnknownRow {
  [key: string]: unknown;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function nullableText(value: unknown): string | null {
  const text = textValue(value);
  return text || null;
}

function numberValue(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export async function findLocalBrokerMarkets(): Promise<SqlLocalBrokerMarketRow[]> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(reportingViewsEnabled?.()?`
    SELECT LocalBrokerMarketID AS localBrokerMarketId,MarketID AS marketId,MarketCode AS marketCode,
      LocalBrokerID AS localBrokerId,LocalBrokerCode AS localBrokerCode,LocalBrokerSuspended AS localBrokerSuspended,
      B2BBrokerID AS b2bBrokerId,B2BBrokerCode AS b2bBroker,DefaultForDMA AS isDefault,
      SecurityCodeTypeID AS securityCodeTypeId,SymbolCodeTypeID AS symbolCodeTypeId,MarketCodeTypeID AS marketCodeTypeId,
      AccountCodeTypeID AS accountCodeTypeId,DestinationHubID AS destinationHubId,FIXProtocolVersionID AS fixProtocolVersionId
    FROM reporting.vw_LocalBrokerMarketMapping
    ORDER BY MarketID,DefaultForDMA DESC,LocalBrokerCode,B2BBrokerCode
  `:`
    SELECT
      lbm.LocalBrokerMarketID AS localBrokerMarketId,
      lbm.MarketID AS marketId,
      marketCode.marketCode,
      lb.LocalBrokerID AS localBrokerId,
      lb.Code AS localBrokerCode,
      lb.Suspended AS localBrokerSuspended,
      lbm.B2BBrokerID AS b2bBrokerId,
      b.Code AS b2bBroker,
      lbm.DefaultForDMA AS isDefault,
      lb.SecurityCodeTypeID AS securityCodeTypeId,
      lb.SymbolCodeTypeID AS symbolCodeTypeId,
      lb.MarketCodeTypeID AS marketCodeTypeId,
      lb.AccountCodeTypeID AS accountCodeTypeId,
      lb.DestinationHubID AS destinationHubId,
      lb.FIXProtocolVersionID AS fixProtocolVersionId
    FROM DMA.LocalBrokerMarkets lbm
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = lbm.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN DMA.LocalBrokers lb ON lb.LocalBrokerID = lbm.LocalBrokerID
    LEFT JOIN DMA.B2BBrokers b ON b.B2BBrokerID = lbm.B2BBrokerID
    OUTER APPLY (
      SELECT MAX(mc.Value) AS marketCode
      FROM DMA.MarketCodes mc
      WHERE mc.MarketID = lbm.MarketID
        AND mc.MarketCodeTypeID = 1
    ) marketCode
    ORDER BY lbm.MarketID, lbm.DefaultForDMA DESC, lb.Code, b.Code
  `);

  return result.recordset.map((row) => {
    const marketId = numberValue(row.marketId);
    const market = markets.find((candidate) => candidate.marketId === marketId);
    const marketCode = textValue(row.marketCode, market?.code ?? marketCodeOf(marketId));
    return {
      localBrokerMarketId: textValue(row.localBrokerMarketId),
      marketId,
      market: marketCode,
      marketName: market?.name ?? `${marketCode} market`,
      localBrokerId: textValue(row.localBrokerId),
      localBrokerCode: textValue(row.localBrokerCode, '—'),
      localBrokerSuspended: Boolean(row.localBrokerSuspended),
      b2bBrokerId: nullableText(row.b2bBrokerId),
      b2bBroker: nullableText(row.b2bBroker),
      isDefault: Boolean(row.isDefault),
      securityCodeTypeId: nullableText(row.securityCodeTypeId),
      symbolCodeTypeId: nullableText(row.symbolCodeTypeId),
      marketCodeTypeId: nullableText(row.marketCodeTypeId),
      accountCodeTypeId: nullableText(row.accountCodeTypeId),
      destinationHubId: nullableText(row.destinationHubId),
      fixProtocolVersionId: nullableText(row.fixProtocolVersionId)
    };
  });
}

export function asLocalBrokersDatabaseError(error: unknown): AppError {
  logOperationalError('Local Brokers SQL Server query failed:', error);
  return new AppError(503, 'The Local Brokers lookup is temporarily unavailable.');
}

export async function localBrokerReferences() {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query(`
    SELECT LocalBrokerID AS id, Code AS code FROM DMA.LocalBrokers ORDER BY Code;
    SELECT B2BBrokerID AS id, Code AS code FROM DMA.B2BBrokers ORDER BY Code;
    SELECT MarketID AS id FROM DMA.Markets WHERE IsDMAEnabled=1 ORDER BY MarketID;
  `);
  const sets = result.recordsets as unknown as UnknownRow[][];
  return { localBrokers: sets[0], b2bBrokers: sets[1], markets: sets[2].map(m => ({id: m.id, name: markets.find(item => item.marketId === Number(m.id))?.name ?? `Market ${m.id}`})), writesEnabled: routingWritesEnabled() };
}

function validId(raw: unknown): number {
  const value = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw badRequest('Choose valid market, local broker and B2B broker IDs.');
  return value;
}
export type LocalBrokerOperation = 'create' | 'update' | 'default' | 'delete';
export async function changeLocalBrokerAssignment(operation: LocalBrokerOperation, raw: unknown) {
  if (!raw || typeof raw !== 'object') throw badRequest('Local broker assignment is required.');
  const input = raw as Record<string, unknown>;
  const before = input.before as Record<string, unknown> | undefined;
  const id = operation === 'create' ? null : validId(before?.localBrokerMarketId);
  if (operation !== 'delete' && typeof input.isDefault !== 'boolean') throw badRequest('Default must be true or false.');
  const pool = await getSqlPool(ordersDatabase()), transaction = pool.transaction();
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    let current: UnknownRow | undefined;
    if (id !== null) {
      const result = await transaction.request().input('Id', sql.Int, id).query<UnknownRow>(`
        SELECT LocalBrokerMarketID AS localBrokerMarketId, MarketID AS marketId,
          LocalBrokerID AS localBrokerId, B2BBrokerID AS b2bBrokerId, DefaultForDMA AS isDefault
        FROM DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK) WHERE LocalBrokerMarketID=@Id;
      `);
      current = result.recordset[0];
      if (result.recordset.length !== 1 || !before || ['localBrokerMarketId','marketId','localBrokerId'].some(key => String(current![key]) !== String(before[key])) || nullableText(current.b2bBrokerId) !== nullableText(before.b2bBrokerId) || Boolean(current.isDefault) !== before.isDefault) throw new AppError(409, 'Assignment changed. Refresh and review it again.');
      if ((operation === 'delete' || operation === 'update') && (!current.b2bBrokerId || Number(current.b2bBrokerId) < 1)) throw new AppError(403, 'Rules without a B2B broker are protected. Only their default flag can be changed.');
    }
    const marketId = operation === 'create' ? validId(input.marketId) : validId(current!.marketId);
    const request = transaction.request().input('Id', sql.Int, id).input('Market', sql.Int, marketId);
    // Serialize the market-wide default decision, including currently non-default rows.
    await request.query('SELECT LocalBrokerMarketID FROM DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK) WHERE MarketID=@Market;');
    const replacing = Boolean(current?.isDefault) && (operation === 'delete' || input.isDefault === false);
    if(replacing) {
      const replacement = validId(input.replacementId);
      if(replacement===id)throw badRequest('Choose a different default assignment in this market.');
      request.input('Replacement',sql.Int,replacement);
      await request.query(`
        IF NOT EXISTS (SELECT 1 FROM DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK) WHERE MarketID=@Market AND LocalBrokerMarketID=@Replacement)
          THROW 50022, 'Choose a replacement default in the same market.', 1;
        UPDATE DMA.LocalBrokerMarkets SET DefaultForDMA=CASE WHEN LocalBrokerMarketID=@Replacement THEN 1 ELSE 0 END WHERE MarketID=@Market;
      `);
    }
    if (operation === 'delete') {
      const result = await request.query(`DELETE FROM DMA.LocalBrokerMarkets WHERE LocalBrokerMarketID=@Id AND B2BBrokerID IS NOT NULL AND B2BBrokerID>0; SELECT @@ROWCOUNT AS changed;`);
      if (result.recordset[0]?.changed !== 1) throw new AppError(409, 'Assignment was not deleted. Refresh and retry.');
    } else {
      request.input('Default', sql.Bit, input.isDefault);
      if (operation === 'create' || operation === 'update') {
        const localBrokerId = validId(input.localBrokerId), b2bBrokerId = validId(input.b2bBrokerId);
        request.input('Local', sql.Int, localBrokerId).input('B2B', sql.Int, b2bBrokerId);
        await request.query(`
          IF NOT EXISTS (SELECT 1 FROM DMA.Markets WHERE MarketID=@Market AND IsDMAEnabled=1)
            OR NOT EXISTS (SELECT 1 FROM DMA.LocalBrokers WHERE LocalBrokerID=@Local)
            OR NOT EXISTS (SELECT 1 FROM DMA.B2BBrokers WHERE B2BBrokerID=@B2B)
            THROW 50020, 'Market or broker no longer exists.', 1;
          IF EXISTS (SELECT 1 FROM DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK)
            WHERE MarketID=@Market AND B2BBrokerID=@B2B AND (@Id IS NULL OR LocalBrokerMarketID<>@Id))
            THROW 50021, 'This B2B broker already has an assignment in this market. Edit that assignment instead.', 1;
        `);
      }
      // DefaultForDMA selects a default within a market; other markets are independent.
      if (input.isDefault) await request.query('UPDATE DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK) SET DefaultForDMA=0 WHERE MarketID=@Market AND DefaultForDMA=1;');
      const result = await request.query(operation === 'create' ? `
        INSERT INTO DMA.LocalBrokerMarkets (MarketID,LocalBrokerID,B2BBrokerID,DefaultForDMA)
        VALUES (@Market,@Local,@B2B,@Default); SELECT @@ROWCOUNT AS changed;
      ` : operation === 'update' ? `
        UPDATE DMA.LocalBrokerMarkets SET LocalBrokerID=@Local,B2BBrokerID=@B2B,DefaultForDMA=@Default WHERE LocalBrokerMarketID=@Id;
        SELECT @@ROWCOUNT AS changed;
      ` : `UPDATE DMA.LocalBrokerMarkets SET DefaultForDMA=@Default WHERE LocalBrokerMarketID=@Id; SELECT @@ROWCOUNT AS changed;`);
      if (result.recordset[0]?.changed !== 1) throw new AppError(409, 'Assignment changed. Refresh and retry.');
    }
    await request.query(`IF (SELECT COUNT_BIG(*) FROM DMA.LocalBrokerMarkets WITH (UPDLOCK,HOLDLOCK) WHERE MarketID=@Market AND DefaultForDMA=1) <> 1
      THROW 50022, 'Each market must have exactly one default. Select a default assignment.', 1;`);
    await transaction.commit();
    return { operation, marketId, assignmentId: id };
  } catch (error) {
    await transaction.rollback().catch(() => undefined);
    const number = (error as {number?:number}).number;
    if (number === 50020) throw badRequest('Selected market or broker no longer exists. Refresh the lookup.');
    if (number === 50021) throw new AppError(409, 'This B2B broker already has an assignment in this market. Edit that assignment instead.');
    if (number === 50022) throw new AppError(409, 'Choose exactly one default assignment in this market. A default cannot be removed without a replacement.');
    throw error;
  }
}
