import { routerDatabase } from './sqlSourceNames';
import {loadEtBrokerIdentities,type EtBrokerIdentity} from './etBrokerGroups';
import {brokerSearchTerms,brokerIdentityMatches,brokerIdentityQuery,brokerLikeValue} from '../lib/brokerWorkspaceSearch';
import {brokerNameSearch} from './etIdentitySql';
import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError,badRequest } from '../lib/errors';
import { marketCodeOf,markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase, dmaEtViewsEnabled } from './sqlServer';

interface UnknownRow {
  [key: string]: unknown;
}

function numberValue(value: unknown): number {
  const converted = Number(value ?? 0);
  return Number.isFinite(converted) ? converted : 0;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function nullableText(value: unknown): string | null {
  const converted = textValue(value);
  return converted || null;
}

function isoValue(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function booleanValue(value: unknown): boolean {
  return value === true || value === 1 || String(value).toLowerCase() === 'true';
}

function normalizedRouter(value: unknown): 'BlpIn' | 'FdsIn' | 'RorIn' {
  const raw = textValue(value).toLowerCase();
  if (raw.includes('fdsin')) return 'FdsIn';
  if (raw.includes('rorin')) return 'RorIn';
  return 'BlpIn';
}

/** Resolves the three router databases directly. The legacy reporting view also
 * joins a remote brokerage-market server, which makes a broker lookup take
 * 30-45 seconds even though this screen does not use those remote market names. */
function routingConfigurationCte() {
  return `
  ;WITH Main AS (
    SELECT 'OrderRouter_BlpIn' AS Router, B2BBrokerCode, MarketCode, SecurityCode,
      HandleInstruction, AccountCode, TargetSystemID
    FROM ${routerDatabase('BlpIn')}.OrderRouter.RoutingConfigurations
    UNION ALL
    SELECT 'OrderRouter_FdsIn', B2BBrokerCode, MarketCode, SecurityCode,
      HandleInstruction, AccountCode, TargetSystemID
    FROM ${routerDatabase('FdsIn')}.OrderRouter.RoutingConfigurations
    UNION ALL
    SELECT 'OrderRouter_RorIn', B2BBrokerCode, MarketCode, SecurityCode,
      HandleInstruction, AccountCode, TargetSystemID
    FROM ${routerDatabase('RorIn')}.OrderRouter.RoutingConfigurations
  ), Resolved AS (
    SELECT
      main.Router,
      main.B2BBrokerCode,
      broker.B2BBrokerID,
      main.MarketCode,
      marketCode.MarketID,
      marketCodeType.Name AS MarketCodeType,
      main.SecurityCode,
      CASE
        WHEN main.HandleInstruction = 1 THEN 'DMA'
        WHEN main.HandleInstruction IN (2, 3) THEN 'Care'
        ELSE CONVERT(varchar(20), main.HandleInstruction)
      END AS HandleInstruction,
      main.AccountCode,
      CASE
        WHEN main.Router = 'OrderRouter_FdsIn' AND main.TargetSystemID = 4 THEN 'SSnC FdsIn'
        WHEN main.Router = 'OrderRouter_BlpIn' AND main.TargetSystemID = 4 THEN 'SSnC BlpIn'
        WHEN main.Router = 'OrderRouter_RorIn' AND main.TargetSystemID = 4 THEN 'SSnC RorIn'
        WHEN main.TargetSystemID = 1 THEN 'Brokerage System'
        WHEN main.TargetSystemID = 2 THEN 'DMA System'
        WHEN main.TargetSystemID = 3 THEN 'Care System'
        ELSE target.Name
      END AS TargetSystem,
      CASE
        WHEN ISNULL(marketCodeType.Name, '0') = ISNULL(brokerCodeType.Name, '0') THEN 'Matched'
        ELSE 'Not Matched'
      END AS MarketCodeValidationWithB2bbroker
    FROM Main main
    LEFT JOIN ${routerDatabase('BlpIn')}.OrderRouter.TradingSystems target
      ON target.TradingSystemID = main.TargetSystemID
    LEFT JOIN DMA.B2BBrokers broker
      ON broker.Code = main.B2BBrokerCode COLLATE SQL_Latin1_General_CP1_CI_AS
    LEFT JOIN DMA._MarketCodeTypes brokerCodeType
      ON brokerCodeType.MarketCodeTypeID = broker.MarketCodeTypeID
    LEFT JOIN DMA.MarketCodes marketCode
      ON marketCode.Value = main.MarketCode COLLATE SQL_Latin1_General_CP1_CI_AS
      AND marketCode.MarketCodeTypeID = broker.MarketCodeTypeID
      AND marketCode.MarketID <> 18
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = marketCode.MarketID AND enabledMarket.IsDMAEnabled = 1
    LEFT JOIN DMA._MarketCodeTypes marketCodeType
      ON marketCodeType.MarketCodeTypeID = marketCode.MarketCodeTypeID
  )`;
}

export interface RouterFilters {
  pageSize: number;
  query?: string;
  source?: string;
  b2bBroker?: string;
  routeStatus?: string;
}

export async function findInboundActivity(filters: RouterFilters) {
  const pool = await getSqlPool(ordersDatabase());
  const request = pool.request().input('PageSize', sql.Int, filters.pageSize);
  const predicates: string[] = [];

  if (filters.query) {
    request.input('Query', sql.NVarChar(256), `%${filters.query}%`);
    predicates.push(`(
      CONVERT(varchar(32), o.OrderID) LIKE @Query
      OR b.Code LIKE @Query OR ${brokerNameSearch('b.Code','@Query')}
      OR o.RequestAccountCode LIKE @Query
      OR CONVERT(varchar(32), s.SecurityID) LIKE @Query
    )`);
  }
  if (filters.source) {
    request.input('Source', sql.NVarChar(100), filters.source);
    predicates.push('h.Name = @Source');
  }
  if (filters.b2bBroker) {
    request.input('Broker', sql.NVarChar(100), filters.b2bBroker);
    predicates.push('b.Code = @Broker');
  }
  if (filters.routeStatus) {
    request.input('RouteStatus', sql.NVarChar(100), filters.routeStatus);
    predicates.push(`CASE
      WHEN NULLIF(LTRIM(RTRIM(ISNULL(o.RejectReason, ''))), '') IS NOT NULL THEN 'Rejected'
      ELSE os.NameE
    END = @RouteStatus`);
  }

  const result = await request.query<UnknownRow>(`
    SELECT TOP (@PageSize)
      o.OrderID AS messageId,
      h.Name AS source,
      oss.NameE AS messageType,
      b.Code AS b2bBroker,
      CASE
        WHEN NULLIF(LTRIM(RTRIM(ISNULL(o.RejectReason, ''))), '') IS NOT NULL THEN 'Rejected'
        ELSE os.NameE
      END AS routeStatus,
      o.OrderDateTime AS receivedAtUtc,
      s.MarketID AS marketId,
      s.SecurityID AS securityId,
      o.RequestAccountCode AS account
    FROM DMA.Orders o
    INNER JOIN DMA.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN DMA.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    LEFT JOIN DMA.B2BHubs h ON h.B2BHubID = b.B2BHubID
    INNER JOIN DMA._OrderStatus os ON os._OrderStatusID = o.OrderStatusID
    INNER JOIN DMA._OrderSide oss ON oss._OrderSideID = o.OrderSideID
    ${predicates.length ? `WHERE ${predicates.join('\n      AND ')}` : ''}
    ORDER BY o.OrderID DESC
  `);

  return result.recordset.map((row) => {
    const marketId = numberValue(row.marketId);
    return {
      messageId: textValue(row.messageId),
      source: textValue(row.source, 'Unknown hub'),
      messageType: textValue(row.messageType, '—'),
      b2bBroker: textValue(row.b2bBroker, '—'),
      routeStatus: textValue(row.routeStatus, '—'),
      latencyMs: null,
      receivedAtUtc: isoValue(row.receivedAtUtc),
      marketId: String(marketId),
      market: marketCodeOf(marketId),
      securityId: textValue(row.securityId),
      account: textValue(row.account, '—')
    };
  });
}

export interface RouterMappingFilters {
  page?: number;
  pageSize: number;
  router?: string;
  b2bBrokerId?: number;
  b2bBrokerCode?: string;
  marketCode?: string;
  marketCodeType?: string;
  targetSystem?: string;
  routeStatus?: string;
  query?: string;
}

function rawRouterName(router: string): string {
  const lookup: Record<string, string> = {
    BlpIn: 'OrderRouter_BlpIn',
    FdsIn: 'OrderRouter_FdsIn',
    RorIn: 'OrderRouter_RorIn'
  };
  return lookup[router] ?? router;
}

export async function findRouterMappings(filters: RouterMappingFilters) {
  const pool = await getSqlPool(ordersDatabase());
  const request = pool.request().input('PageSize', sql.Int, filters.pageSize).input('Offset',sql.Int,((filters.page??1)-1)*filters.pageSize);
  const predicates: string[] = [];

  if (filters.router) {
    request.input('Router', sql.NVarChar(100), rawRouterName(filters.router));
    predicates.push('Router = @Router');
  }
  if (filters.b2bBrokerId !== undefined) {
    request.input('B2BBrokerID', sql.Int, filters.b2bBrokerId);
    predicates.push('B2BBrokerID = @B2BBrokerID');
  }
  if (filters.b2bBrokerCode) {
    request.input('BrokerCode', sql.NVarChar(100), filters.b2bBrokerCode);
    predicates.push('B2BBrokerCode = @BrokerCode');
  }
  if (filters.marketCode) {
    request.input('MarketCode', sql.NVarChar(100), `%${filters.marketCode}%`);
    predicates.push('CONVERT(nvarchar(100), MarketCode) LIKE @MarketCode');
  }
  if (filters.marketCodeType) {
    request.input('MarketCodeType', sql.NVarChar(100), filters.marketCodeType);
    predicates.push('MarketCodeType = @MarketCodeType');
  }
  if (filters.targetSystem) {
    request.input('TargetSystem', sql.NVarChar(100), `%${filters.targetSystem}%`);
    predicates.push('TargetSystem LIKE @TargetSystem');
  }
  if (filters.routeStatus) {
    request.input('RouteStatus', sql.NVarChar(100), filters.routeStatus);
    predicates.push('MarketCodeValidationWithB2bbroker = @RouteStatus');
  }
  if (filters.query) {
    request.input('Query', sql.NVarChar(256), `%${filters.query}%`);
    predicates.push(`(
      B2BBrokerCode LIKE @Query OR ${brokerNameSearch('B2BBrokerCode','@Query')}
      OR CONVERT(nvarchar(100), MarketCode) LIKE @Query
      OR SecurityCode LIKE @Query
      OR AccountCode LIKE @Query
      OR TargetSystem LIKE @Query
    )`);
  }

  const result = await request.query<UnknownRow>(`
    ${routingConfigurationCte()}
    SELECT
      Router AS router,
      B2BBrokerCode AS b2bBrokerCode,
      B2BBrokerID AS b2bBrokerId,
      MarketCode AS marketCode,
      MarketID AS marketId,
      MarketCodeType AS marketCodeType,
      SecurityCode AS securityCode,
      HandleInstruction AS handleInstruction,
      AccountCode AS accountCode,
      TargetSystem AS targetSystem,
      MarketCodeValidationWithB2bbroker AS routeStatus
    FROM Resolved
    ${predicates.length ? `WHERE ${predicates.join('\n      AND ')}` : ''}
    ORDER BY Router, B2BBrokerCode, MarketCode, B2BBrokerID, MarketID, MarketCodeType, SecurityCode, HandleInstruction, AccountCode, TargetSystem, MarketCodeValidationWithB2bbroker
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY
  `);

  return result.recordset.map((row) => ({
    router: normalizedRouter(row.router),
    b2bBrokerCode: textValue(row.b2bBrokerCode, 'Default'),
    b2bBrokerId: nullableText(row.b2bBrokerId),
    marketCode: textValue(row.marketCode, 'Any'),
    marketId: nullableText(row.marketId),
    marketCodeType: textValue(row.marketCodeType, '—'),
    securityCode: textValue(row.securityCode, 'Any'),
    handleInstruction: textValue(row.handleInstruction, 'Any'),
    accountCode: textValue(row.accountCode, 'Any'),
    targetSystem: textValue(row.targetSystem, '—'),
    marketCodeValidationWithB2BBroker: textValue(row.routeStatus, 'Unvalidated')
  }));
}

export async function loadRouterReference() {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT B2BHubID AS hubId, Name AS name FROM DMA.B2BHubs ORDER BY Name;
    SELECT B2BBrokerID AS id, Code AS code FROM DMA.B2BBrokers ORDER BY Code;
    SELECT MarketCodeTypeID AS id, Name AS name FROM DMA._MarketCodeTypes ORDER BY MarketCodeTypeID;
    SELECT NameE AS name FROM DMA._OrderStatus
      WHERE NULLIF(LTRIM(RTRIM(NameE)), '') IS NOT NULL ORDER BY NameE;
  `);
  const [hubRows = [], brokerRows = [], marketCodeTypeRows = [], statusRows = []] = result.recordsets as unknown as UnknownRow[][];

  return {
    routers: ['BlpIn', 'FdsIn', 'RorIn'],
    sources: hubRows.map((row) => ({ id: textValue(row.hubId), name: textValue(row.name) })),
    brokers: brokerRows.map((row) => ({ id: textValue(row.id), code: textValue(row.code) })),
    marketCodeTypes: marketCodeTypeRows.map((row) => textValue(row.name)).filter(Boolean),
    orderStatuses: [...new Set(['Rejected', ...statusRows.map((row) => textValue(row.name)).filter(Boolean)])]
  };
}

export interface B2BrokerFilters {
  brokerId?:string;brokerCode?:string;internationalBrokerName?:string;internationalBrokerId?:string;fundManager?:string;
  query?: string;
  hubId?: number;
  status?: 'active' | 'suspended';
  marketCodeType?: string;
}

export async function findB2Brokers(filters: B2BrokerFilters,warnings:string[] = []) {
  // Parent names are optional enrichment; a failed BS lookup must not block DMA ID/code searches.
  let identities:EtBrokerIdentity[]=[];
  try{identities=await loadEtBrokerIdentities();}catch(error){
    logOperationalError('B2Broker parent identity lookup failed:',error);
    if(filters.internationalBrokerName||filters.internationalBrokerId||filters.fundManager)throw new AppError(503,'IB / fund-manager search is unavailable. Check read access to the configured broker identity database. Connection ID and code search remain available.');
    warnings.push('IB and fund-manager names are unavailable. Results match connection IDs/codes only; verify the identity database read access.');
  }
  const pool = await getSqlPool(ordersDatabase()),request=pool.request(),predicates:string[]=[];
  const useViews = dmaEtViewsEnabled?.();
  const textPredicate=(column:string,value:string,prefix:string)=>brokerSearchTerms(value).map((term,index)=>{const key=`${prefix}${index}`;request.input(key,sql.NVarChar(512),brokerLikeValue(term));return `${column} COLLATE DATABASE_DEFAULT LIKE @${key} COLLATE DATABASE_DEFAULT ESCAPE '~'`;}).join(' OR ');
  if(filters.query){
    const terms=brokerSearchTerms(filters.query);
    const direct=terms.map((term,index)=>{request.input(`Query${index}`,sql.NVarChar(512),brokerLikeValue(term));return `(b.Code COLLATE DATABASE_DEFAULT LIKE @Query${index} COLLATE DATABASE_DEFAULT ESCAPE '~' OR CONVERT(varchar(20),b.B2BBrokerID) LIKE @Query${index} ESCAPE '~')`;});
    request.input('QueryCodes',sql.NVarChar(sql.MAX),JSON.stringify(identities.filter(row=>brokerIdentityQuery(row,filters.query!)).map(row=>row.code)));
    predicates.push(`(${direct.join(' OR ')} OR b.Code COLLATE DATABASE_DEFAULT IN (SELECT value COLLATE DATABASE_DEFAULT FROM OPENJSON(@QueryCodes)))`);
  }
  if(filters.brokerCode)predicates.push(`(${textPredicate('b.Code',filters.brokerCode,'BrokerCode')})`);
  if(filters.brokerId){request.input('BrokerIds',sql.NVarChar(sql.MAX),JSON.stringify(brokerSearchTerms(filters.brokerId)));predicates.push('b.B2BBrokerID IN (SELECT TRY_CONVERT(int,value) FROM OPENJSON(@BrokerIds))');}
  if(filters.internationalBrokerName||filters.internationalBrokerId||filters.fundManager){request.input('ParentCodes',sql.NVarChar(sql.MAX),JSON.stringify(identities.filter(row=>brokerIdentityMatches(row,filters)).map(row=>row.code)));predicates.push('b.Code COLLATE DATABASE_DEFAULT IN (SELECT value COLLATE DATABASE_DEFAULT FROM OPENJSON(@ParentCodes))');}
  if (filters.hubId !== undefined) {
    request.input('HubID', sql.SmallInt, filters.hubId);
    predicates.push('b.B2BHubID = @HubID');
  }
  if (filters.status) {
    request.input('Suspended', sql.Bit, filters.status === 'suspended');
    predicates.push('b.IsSuspended = @Suspended');
  }
  if (filters.marketCodeType) {
    request.input('MarketCodeType', sql.NVarChar(100), filters.marketCodeType);
    predicates.push(useViews ? 'b.MarketCodeType = @MarketCodeType' : 'mct.Name = @MarketCodeType');
  }

  const result = await request.query<UnknownRow>(`
    SELECT TOP (500)
      b.B2BBrokerID AS b2bBrokerId,
      b.Code AS code,
      b.IsSuspended AS suspended,
      b.B2BHubID AS hubId,
      ${useViews ? "b.HubName" : "h.Name"} AS hub,
      ${useViews ? "b.HubCode" : "h.Code"} AS hubCode,
      ${useViews ? "b.MarketCodeType" : "mct.Name"} AS marketCodeType,
      ${useViews ? "b.FIXProtocolVersion" : "pv.Name"} AS fixProtocolVersion,
      b.ReplyWithCurrencyISOCode AS replyWithCurrencyIsoCode
    ${useViews ? 'FROM dbo.ET_vw_B2BBrokerProfile b' : `
    FROM DMA.B2BBrokers b
    LEFT JOIN DMA.B2BHubs h ON h.B2BHubID = b.B2BHubID
    LEFT JOIN DMA._MarketCodeTypes mct ON mct.MarketCodeTypeID = b.MarketCodeTypeID
    LEFT JOIN DMA._ProtocolVersions pv ON pv.FIXProtocolVersionID = b.FIXProtocolVersionID`}
    ${predicates.length ? `WHERE ${predicates.join('\n      AND ')}` : ''}
    ORDER BY b.Code, b.B2BBrokerID
  `);

  if(result.recordset.length===500)warnings.push('The directory displays up to 500 connections. Narrow the search for additional connections.');
  const directory=new Map<string,EtBrokerIdentity[]>();for(const identity of identities){const key=identity.code.trim().toLocaleLowerCase();directory.set(key,[...(directory.get(key)??[]),identity]);}
  return result.recordset.map((row) => {const matches=directory.get(textValue(row.code).toLocaleLowerCase())??[];const identity=matches.length===1?matches[0]:null;return ({
    b2bBrokerId: textValue(row.b2bBrokerId),
    code: textValue(row.code),internationalBrokerId:identity?.internationalBrokerId??null,adviserId:identity?.adviserId??null,internationalBrokerName:identity?.internationalBrokerName??null,adviserName:identity?.adviserName??null,
    hubId: textValue(row.hubId),
    hub: textValue(row.hub, '—'),
    hubCode: textValue(row.hubCode, '—'),
    marketCodeType: textValue(row.marketCodeType, '—'),
    fixProtocolVersion: textValue(row.fixProtocolVersion, '—'),
    replyWithCurrencyIsoCode: booleanValue(row.replyWithCurrencyIsoCode),
    suspended: booleanValue(row.suspended)
  });});
}

export async function loadB2BrokerReference() {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT B2BHubID AS id, Name AS name, Code AS code FROM DMA.B2BHubs ORDER BY Name;
    SELECT MarketCodeTypeID AS id, Name AS name FROM DMA._MarketCodeTypes ORDER BY MarketCodeTypeID;
    SELECT COUNT_BIG(*) AS total,
      SUM(CASE WHEN IsSuspended = 0 THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN IsSuspended = 1 THEN 1 ELSE 0 END) AS suspended
    FROM DMA.B2BBrokers;
  `);
  const [hubRows = [], marketCodeTypeRows = [], totalsRows = []] = result.recordsets as unknown as UnknownRow[][];
  const totals = totalsRows[0] ?? {};
  return {
    hubs: hubRows.map((row) => ({ id: textValue(row.id), name: textValue(row.name), code: textValue(row.code) })),
    marketCodeTypes: marketCodeTypeRows.map((row) => ({ id: textValue(row.id), name: textValue(row.name) })),
    total: numberValue(totals.total),
    active: numberValue(totals.active),
    suspended: numberValue(totals.suspended)
  };
}

export async function findB2BrokerDetail(b2bBrokerId: number) {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request()
    .input('B2BBrokerID', sql.Int, b2bBrokerId)
    .query<UnknownRow>(`
    DECLARE @B2BBrokerCode nvarchar(100) = (
      SELECT TOP (1) Code FROM DMA.B2BBrokers WHERE B2BBrokerID = @B2BBrokerID
    );

    SELECT TOP (1)
      b.B2BBrokerID AS b2bBrokerId,
      b.Code AS code,
      b.IsSuspended AS suspended,
      b.B2BHubID AS hubId,
      h.Name AS hub,
      h.Code AS hubCode,
      mct.Name AS marketCodeType,
      pv.Name AS fixProtocolVersion,
      b.ReplyWithCurrencyISOCode AS replyWithCurrencyIsoCode
    FROM DMA.B2BBrokers b
    LEFT JOIN DMA.B2BHubs h ON h.B2BHubID = b.B2BHubID
    LEFT JOIN DMA._MarketCodeTypes mct ON mct.MarketCodeTypeID = b.MarketCodeTypeID
    LEFT JOIN DMA._ProtocolVersions pv ON pv.FIXProtocolVersionID = b.FIXProtocolVersionID
    WHERE b.B2BBrokerID = @B2BBrokerID;

    SELECT k.[Key] AS keyName,
      COALESCE(c.Value, k.DefaultValue) AS value,
      k.DefaultValue AS defaultValue,
      CASE WHEN c.B2BBrokerConfigurationKeyID IS NULL THEN 0 ELSE 1 END AS isOverride
    FROM DMA.B2BBrokerConfigurationKeys k
    LEFT JOIN ${dmaEtViewsEnabled?.() ? 'dbo.ET_vw_B2BBrokerConfiguration' : 'DMA.B2BBrokerConfigurations'} c
      ON c.B2BBrokerConfigurationKeyID = k.B2BBrokerConfigurationKeyID AND c.B2BBrokerID = @B2BBrokerID
    ORDER BY k.[Key];

    SELECT behavior.MarketID AS marketId, keys.Name AS behavior
    FROM ${dmaEtViewsEnabled?.() ? 'dbo.ET_vw_B2BBrokerBehavior' : 'DMA.B2BBrokerMarketCustomBehaviors'} behavior
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = behavior.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN DMA._B2BBrokerMarketCustomBehaviorKeys keys
      ON keys.B2BBrokerMarketCustomBehaviorKeyID = behavior.B2BBrokerMarketCustomBehaviorKeyID
    WHERE behavior.B2BBrokerID = @B2BBrokerID
    ORDER BY behavior.MarketID, keys.Name;

    SELECT matching.MarketID AS marketId,
      [Security Code Type] AS securityCodeType,
      [Security Code Type Tag55] AS securityCodeTypeTag55,
      [Account Code Type] AS accountCodeType,
      [Market Code Type] AS marketCodeTypeTag30
    FROM dbo.VW_DMA_B2BBrokerMatchingCriterias matching
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = matching.MarketID AND enabledMarket.IsDMAEnabled = 1
    WHERE matching.B2BBrokerID = @B2BBrokerID
    ORDER BY matching.MarketID;

    ${routingConfigurationCte()}
    SELECT TOP (1000)
      Router AS router, MarketCode AS marketCode, TargetSystem AS targetSystem,
      MarketCodeValidationWithB2bbroker AS routeStatus
    FROM Resolved
    WHERE B2BBrokerCode = @B2BBrokerCode
    ORDER BY Router, MarketCode;

    SELECT limits.MarketID AS marketId, MaxQuantityPerTrade AS maxQuantityPerTrade,
      MaxAmountPerTrade AS maxAmountPerTrade, UseMinorCurrency AS useMinorCurrency
    FROM ${dmaEtViewsEnabled?.() ? 'dbo.ET_vw_B2BBrokerLimit' : 'DMA.B2BBrokerMarketLimits'} limits
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = limits.MarketID AND enabledMarket.IsDMAEnabled = 1
    WHERE limits.B2BBrokerID = @B2BBrokerID
    ORDER BY limits.MarketID;

    SELECT config.MarketID AS marketId, keys.[Key] AS setting
    FROM ${dmaEtViewsEnabled?.() ? 'dbo.ET_vw_B2BBrokerMarketConfiguration' : 'DMA.B2BBrokerMarketConfigurations'} config
    INNER JOIN DMA.Markets enabledMarket
      ON enabledMarket.MarketID = config.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN DMA.B2BBrokerMarketConfigurationKeys keys
      ON keys.B2BBrokerMarketConfigurationKeyID = config.B2BBrokerMarketConfigurationKeyID
    WHERE config.B2BBrokerID = @B2BBrokerID
    ORDER BY config.MarketID, keys.[Key];

    SELECT
      brokerTemplate.B2BBrokerFIXTemplateID AS b2bBrokerFixTemplateId,
      brokerTemplate.B2BBrokerID AS b2bBrokerId,
      brokerTemplate.FIXMessageTemplateID AS fixMessageTemplateId,
      brokerTemplate.FIXMessageTemplateTypeID AS fixMessageTemplateTypeId,
      templateType.Name AS templateTypeName,
      templateType.FIXMessageType AS fixMessageType,
      template.FIXMessageTemplateID AS resolvedTemplateId,
      template.Name AS templateName,
      template.Description AS templateDescription,
      logicalValue.FIXTemplateLogicalValueID AS logicalValueId,
      logicalValue.FIXMessageTemplateID AS logicalTemplateId,
      logicalValue.Tag AS tag,
      logicalValue.FIXTagLogicalMeaningID AS logicalMeaningId,
      logicalValue.Format AS format,
      logicalMeaning.FIXTagLogicalMeaningID AS resolvedMeaningId,
      logicalMeaning.Meaning AS meaning
    FROM DMA.B2BBrokerFIXTemplates brokerTemplate
    LEFT JOIN DMA._FIXMessageTemplateTypes templateType
      ON brokerTemplate.FIXMessageTemplateTypeID = templateType.FIXMessageTemplateTypeID
    LEFT JOIN DMA.FIXMessageTemplates template
      ON brokerTemplate.FIXMessageTemplateID = template.FIXMessageTemplateID
    LEFT JOIN DMA.FIXTemplateLogicalValues logicalValue
      ON brokerTemplate.FIXMessageTemplateID = logicalValue.FIXMessageTemplateID
    LEFT JOIN DMA._FIXTagLogicalMeanings logicalMeaning
      ON logicalValue.FIXTagLogicalMeaningID = logicalMeaning.FIXTagLogicalMeaningID
    WHERE brokerTemplate.B2BBrokerID = @B2BBrokerID
    ORDER BY brokerTemplate.FIXMessageTemplateTypeID,
      brokerTemplate.FIXMessageTemplateID,
      logicalValue.Tag,
      logicalValue.FIXTemplateLogicalValueID;
  `);

  const recordsets = result.recordsets as unknown as UnknownRow[][];
  const [
    profileRows = [],
    configRows = [],
    behaviorRows = [],
    matchingRows = [],
    routingRows = [],
    limitsRows = [],
    marketConfigRows = [],
    fixTemplateRows = []
  ] = recordsets;
  const profileRow = profileRows[0];
  if (!profileRow) return null;
  const brokerCode = textValue(profileRow.code);

  const profile = {
    b2bBrokerId: textValue(profileRow.b2bBrokerId),
    code: brokerCode,
    suspended: booleanValue(profileRow.suspended),
    hubId: textValue(profileRow.hubId),
    hub: textValue(profileRow.hub, '—'),
    hubCode: textValue(profileRow.hubCode, '—'),
    marketCodeType: textValue(profileRow.marketCodeType, '—'),
    fixProtocolVersion: textValue(profileRow.fixProtocolVersion, '—'),
    replyWithCurrencyIsoCode: booleanValue(profileRow.replyWithCurrencyIsoCode)
  };

  const matchingCriteria = matchingRows.flatMap((row) => {
    const marketId = nullableText(row.marketId);
    const market = marketId === null ? 'All markets' : marketCodeOf(numberValue(marketId));
    return [
      { b2bBrokerId: profile.b2bBrokerId, field: `${market} · Security code (Tag 48)`, criteria: textValue(row.securityCodeType, '—') },
      { b2bBrokerId: profile.b2bBrokerId, field: `${market} · Security code (Tag 55)`, criteria: textValue(row.securityCodeTypeTag55, '—') },
      { b2bBrokerId: profile.b2bBrokerId, field: `${market} · Account code`, criteria: textValue(row.accountCodeType, '—') },
      { b2bBrokerId: profile.b2bBrokerId, field: `${market} · Market code (Tag 30)`, criteria: textValue(row.marketCodeTypeTag30, '—') }
    ];
  });

  return {
    profile,
    configKeys: configRows.map((row) => ({
      b2bBrokerId: profile.b2bBrokerId,
      key: textValue(row.keyName),
      value: textValue(row.value, '—'),
      description: booleanValue(row.isOverride)
        ? `Broker override · default ${textValue(row.defaultValue, '—')}`
        : 'Using system default'
    })),
    marketBehaviors: behaviorRows.map((row) => ({
      b2bBrokerId: profile.b2bBrokerId,
      market: marketCodeOf(numberValue(row.marketId)),
      behavior: textValue(row.behavior),
      value: 'Enabled'
    })),
    matchingCriteria,
    routingMappings: routingRows.map((row) => ({
      b2bBrokerId: profile.b2bBrokerId,
      router: normalizedRouter(row.router),
      marketCode: textValue(row.marketCode, 'Any'),
      targetSystem: textValue(row.targetSystem, '—'),
      status: textValue(row.routeStatus, 'Unvalidated')
    })),
    marketLimits: limitsRows.map((row) => ({
      b2bBrokerId: profile.b2bBrokerId,
      market: marketCodeOf(numberValue(row.marketId)),
      maxQuantityPerTrade: numberValue(row.maxQuantityPerTrade),
      maxAmountPerTrade: numberValue(row.maxAmountPerTrade),
      useMinorCurrency: booleanValue(row.useMinorCurrency)
    })),
    marketConfig: marketConfigRows.map((row) => ({
      b2bBrokerId: profile.b2bBrokerId,
      market: marketCodeOf(numberValue(row.marketId)),
      setting: textValue(row.setting),
      value: 'Enabled'
    })),
    fixTemplates: fixTemplateRows.map((row) => ({
      b2bBrokerFixTemplateId: textValue(row.b2bBrokerFixTemplateId),
      b2bBrokerId: textValue(row.b2bBrokerId),
      fixMessageTemplateId: textValue(row.fixMessageTemplateId),
      fixMessageTemplateTypeId: textValue(row.fixMessageTemplateTypeId),
      templateTypeName: nullableText(row.templateTypeName),
      fixMessageType: nullableText(row.fixMessageType),
      resolvedTemplateId: nullableText(row.resolvedTemplateId),
      templateName: nullableText(row.templateName),
      templateDescription: nullableText(row.templateDescription),
      logicalValueId: nullableText(row.logicalValueId),
      logicalTemplateId: nullableText(row.logicalTemplateId),
      tag: nullableText(row.tag),
      logicalMeaningId: nullableText(row.logicalMeaningId),
      format: nullableText(row.format),
      resolvedMeaningId: nullableText(row.resolvedMeaningId),
      meaning: nullableText(row.meaning)
    }))
  };
}

export interface SecurityFilters {
  query?: string;
  marketId?: number;
  currency?: string;
  status?: 'active' | 'suspended';
  sellMode?: 'standard' | 'sell-only' | 'short-enabled';
  page: number;
  pageSize: number;
  sortKey?:string;
  sortDirection?:'asc'|'desc';
}

const securitySortColumns:Record<string,string>={securityId:'s.SecurityID',bloomberg:'codes.bloombergCode',market:`CASE s.MarketID ${markets.map(m=>`WHEN ${m.marketId} THEN '${m.code.replace(/'/g,"''")}'`).join(' ')} ELSE CONVERT(varchar(30),s.MarketID) END`,currency:'currency.ISOCode',status:'s.Suspended',price:'s.Price',exchangeSymbol:'codes.exchangeSymbol',isin:'codes.isin'};
export function securitySortSql(key='securityId',direction='asc'):string {
  if(!Object.hasOwn(securitySortColumns,key)||!['asc','desc'].includes(direction))throw badRequest('Choose a valid security sort column and direction.');
  const suffix=direction==='desc'?'DESC':'ASC';
  return `${securitySortColumns[key]} ${suffix}${key==='securityId'?'':', s.SecurityID ASC'}`;
}

interface SecurityResultRow {
 securityId:string;marketId:string;market:string;price:number;minPrice:number;maxPrice:number;currency:string;
 suspended:boolean;allowSellOnly:boolean;allowSellShort:boolean;sedol:string|null;isin:string|null;ric:string|null;
 exchangeSymbol:string|null;bloombergCode:string|null;bourseMarketCode:string|null;ordersIdentifier:string|null;other:string|null;
}

export async function findSecurities(filters: SecurityFilters):Promise<{rows:SecurityResultRow[];totalCount:number}> {
  const sort=securitySortSql(filters.sortKey,filters.sortDirection);
  const pool = await getSqlPool(ordersDatabase());
  const offset = (filters.page - 1) * filters.pageSize;
  const request = pool.request()
    .input('Offset', sql.Int, offset)
    .input('PageSize', sql.Int, filters.pageSize);
  const predicates: string[] = [];

  if (filters.query) {
    request.input('Query', sql.NVarChar(256), `%${filters.query}%`);
    predicates.push(`(
      CONVERT(varchar(32), s.SecurityID) LIKE @Query
      OR EXISTS (
        SELECT 1 FROM DMA.VW_DMAPortal_SecurityCodes searchCode
        WHERE searchCode.SecurityID = s.SecurityID AND searchCode.Value LIKE @Query
      )
    )`);
  }
  if (filters.marketId !== undefined) {
    request.input('MarketID', sql.Int, filters.marketId);
    predicates.push('s.MarketID = @MarketID');
  }
  if (filters.currency) {
    request.input('Currency', sql.NVarChar(20), filters.currency);
    predicates.push('currency.ISOCode = @Currency');
  }
  if (filters.status) {
    request.input('Suspended', sql.Bit, filters.status === 'suspended');
    predicates.push('s.Suspended = @Suspended');
  }
  if (filters.sellMode === 'standard') predicates.push('s.AllowSellOnly = 0 AND s.AllowSellShort = 0');
  if (filters.sellMode === 'sell-only') predicates.push('s.AllowSellOnly = 1');
  if (filters.sellMode === 'short-enabled') predicates.push('s.AllowSellShort = 1');

  const result = await request.query<UnknownRow>(`
    SELECT
      COUNT_BIG(*) OVER () AS totalCount,
      s.SecurityID AS securityId,
      s.MarketID AS marketId,
      s.Price AS price,
      s.MinimumPrice AS minPrice,
      s.MaximumPrice AS maxPrice,
      currency.ISOCode AS currency,
      s.Suspended AS suspended,
      s.AllowSellOnly AS allowSellOnly,
      s.AllowSellShort AS allowSellShort,
      codes.sedol,
      codes.isin,
      codes.ric,
      codes.exchangeSymbol,
      codes.bloombergCode,
      codes.bourseMarketCode,
      codes.ordersIdentifier,
      codes.other
    FROM DMA.Securities s
    ${dmaEtViewsEnabled?.()
      ? 'INNER JOIN dbo.ET_vw_DmaSecurityDetail detail ON detail.SecurityID = s.SecurityID AND detail.MarketID = s.MarketID'
      : 'INNER JOIN DMA.Markets enabledMarket ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1'}
    LEFT JOIN DMA.Currencies currency ON currency.CurrencyID = s.CurrencyID
    OUTER APPLY (
      SELECT
        MAX(CASE WHEN sc.SecurityCodeTypeID = 2 THEN sc.Value END) AS sedol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 4 THEN sc.Value END) AS isin,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 5 THEN sc.Value END) AS ric,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 8 THEN sc.Value END) AS exchangeSymbol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 10 THEN sc.Value END) AS bloombergCode,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 77 THEN sc.Value END) AS bourseMarketCode,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 78 THEN sc.Value END) AS ordersIdentifier,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 99 THEN sc.Value END) AS other
      FROM DMA.VW_DMAPortal_SecurityCodes sc
      WHERE sc.SecurityID = s.SecurityID
    ) codes
    ${predicates.length ? `WHERE ${predicates.join('\n      AND ')}` : ''}
    ORDER BY ${sort}
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY
  `);

  const rows = result.recordset.map((row) => {
    const marketId = numberValue(row.marketId);
    return {
      securityId: textValue(row.securityId),
      marketId: String(marketId),
      market: marketCodeOf(marketId),
      price: numberValue(row.price),
      minPrice: numberValue(row.minPrice),
      maxPrice: numberValue(row.maxPrice),
      currency: textValue(row.currency, '—'),
      suspended: booleanValue(row.suspended),
      allowSellOnly: booleanValue(row.allowSellOnly),
      allowSellShort: booleanValue(row.allowSellShort),
      sedol: nullableText(row.sedol),
      isin: nullableText(row.isin),
      ric: nullableText(row.ric),
      exchangeSymbol: nullableText(row.exchangeSymbol),
      bloombergCode: nullableText(row.bloombergCode),
      bourseMarketCode: nullableText(row.bourseMarketCode),
      ordersIdentifier: nullableText(row.ordersIdentifier),
      other: nullableText(row.other)
    };
  });

  if(!rows.length&&filters.page>1){const first=await findSecurities({...filters,page:1,pageSize:1});return {rows,totalCount:first.totalCount};}
  return {
    rows,
    totalCount: result.recordset.length ? numberValue(result.recordset[0].totalCount) : 0
  };
}

export async function loadSecuritiesReference() {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT DISTINCT s.MarketID AS id
    FROM DMA.Securities s
    ${dmaEtViewsEnabled?.()
      ? 'INNER JOIN dbo.ET_vw_DmaSecurityDetail detail ON detail.SecurityID = s.SecurityID AND detail.MarketID = s.MarketID'
      : 'INNER JOIN DMA.Markets enabledMarket ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1'}
    ORDER BY s.MarketID;
    SELECT DISTINCT c.ISOCode AS code
    FROM DMA.Securities s
    ${dmaEtViewsEnabled?.()
      ? 'INNER JOIN dbo.ET_vw_DmaSecurityDetail detail ON detail.SecurityID = s.SecurityID AND detail.MarketID = s.MarketID'
      : 'INNER JOIN DMA.Markets enabledMarket ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1'}
    INNER JOIN DMA.Currencies c ON c.CurrencyID = s.CurrencyID
    WHERE NULLIF(LTRIM(RTRIM(c.ISOCode)), '') IS NOT NULL
    ORDER BY c.ISOCode;
    SELECT COUNT_BIG(*) AS total,
      SUM(CASE WHEN Suspended = 0 THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN Suspended = 1 THEN 1 ELSE 0 END) AS suspended
    FROM DMA.Securities s
    ${dmaEtViewsEnabled?.()
      ? 'INNER JOIN dbo.ET_vw_DmaSecurityDetail detail ON detail.SecurityID = s.SecurityID AND detail.MarketID = s.MarketID'
      : 'INNER JOIN DMA.Markets enabledMarket ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1'};
  `);
  const [marketRows = [], currencyRows = [], totalsRows = []] = result.recordsets as unknown as UnknownRow[][];
  const totals = totalsRows[0] ?? {};
  return {
    markets: marketRows.map((row) => {
      const id = numberValue(row.id);
      return { id: String(id), code: marketCodeOf(id) };
    }),
    currencies: currencyRows.map((row) => textValue(row.code)).filter(Boolean),
    total: numberValue(totals.total),
    active: numberValue(totals.active),
    suspended: numberValue(totals.suspended)
  };
}

export function asDmaReferenceDatabaseError(error: unknown): AppError {
  logOperationalError('DMA reference-data query failed:', error);
  if(error instanceof AppError)return error;
  const number=(error as {number?:number}|null)?.number;
  if(number===208||number===207)return new AppError(503,'A required reference-data view, table or column is unavailable. Ask the DBA to verify the deployed reporting schema.');
  if(number===229)return new AppError(503,'The portal SQL identity does not have permission to read the required reference data.');
  if(number===468||number===4191)return new AppError(503,'Reference-data search encountered incompatible SQL collations. Ask the DBA to verify the reporting source collation.');
  return new AppError(503, 'Reference data could not be loaded. Verify the reporting database connection and read permissions.');
}
