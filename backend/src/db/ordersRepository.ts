import {archiveRequest} from './archiveQueryPolicy';
import {analysisQueryError} from './analysisQueryPolicy';
import {brokerIdentityApply,clientIdentityApply,brokerNameSearch} from './etIdentitySql';
import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import { marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, orderHistoryDatabase, ordersDatabase, dmaEtViewsEnabled, dmaArchiveExecutionViewEnabled } from './sqlServer';

export type OrdersSource = 'today' | 'historical';
export type OrderTextFilterMode = 'contains' | 'in' | 'exclude';
export type OrderNumberFilterMode = 'equals' | 'in' | 'exclude' | 'gte' | 'lte';
export type OrderSelectFilterMode = 'in' | 'exclude';
export type OrderDateFilterMode = 'on' | 'before' | 'after';

function marketRestriction(ids?:number[]){
  return ids?'AND s.MarketID IN ('+(ids.filter(Number.isSafeInteger).join(',')||'NULL')+')':'';
}
export function gridSql(raw:string,reveal:boolean,bind:(value:string)=>string){
  const invalid=()=>new AppError(400,'Invalid Orders column filter.');
  if(typeof raw!=='string'||raw.length>6000)throw invalid();
  let grid;
  try{grid=JSON.parse(raw)}catch{throw invalid()}
  if(!grid?.quick||!grid.selected||!grid.text)throw invalid();
  const columns=gridColumns(reveal);
  function value(key:string){
    if(!columns.has(key))throw invalid();
    return "LOWER(COALESCE(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(4000),"+columns.get(key)+"))),N''),N'—'))";
  }
  const result:string[]=[];
  function list(key:string,items:unknown,exclude=false){
    if(!Array.isArray(items)||items.some(x=>typeof x!=='string')||items.length>500)throw invalid();
    if(items.length)result.push(value(key)+(exclude?' NOT':'')+' IN (SELECT LOWER([value]) FROM OPENJSON('+bind(JSON.stringify(items))+'))');
  }
  for(const [key,items] of Object.entries(grid.selected))list(key,items);
  for(const [key,f] of Object.entries(grid.text) as [string,ColumnQuery][]){
    if(typeof f?.query!=='string')throw invalid();
    const q=f.query.trim();
    if(!q)continue;
    if(f.mode==='contains')result.push('CHARINDEX(LOWER('+bind(q)+'),'+value(key)+')>0');
    else if(f.mode==='exact')result.push((key==='orderTime'&&q.length===10?'LEFT('+value(key)+',10)':value(key))+'=LOWER('+bind(q)+')');
    else if(f.mode==='in'||f.mode==='exclude')list(key,q.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean),f.mode==='exclude');
    else throw invalid();
  }
  if(typeof grid.quick.text!=='string')throw invalid();
  if(grid.quick.text.trim()){
    const param=bind(grid.quick.text.trim());
    const keys=grid.quick.column?[grid.quick.column]:Array.from(columns.keys());
    result.push('('+keys.map(k=>'CHARINDEX(LOWER('+param+'),'+value(k)+')>0').join(' OR ')+')');
  }
  return result;
}
type ColumnQuery={query:string;mode:string};

export interface OrdersSqlFilters {
  facet?:string; grid?:string; reveal?:boolean;
  sortKey?: string;
  sortDirection?: string;
  source: OrdersSource;
  fromUtc: Date;
  toUtc: Date;
  fetchLimit: number;
  offset: number;
  hubId?: number;
  b2bBrokerId?: number;
  orderStatusId?: number;
  marketId?: number;
  marketMode?: OrderSelectFilterMode;
  orderSideId?: number;
  orderSideMode?: OrderSelectFilterMode;
  account?: string;
  accountMode?: OrderTextFilterMode;
  clientName?: string;
  clientNameMode?: OrderTextFilterMode;
  internationalBrokerSearch?: string;
  internationalBrokerSearchMode?: OrderTextFilterMode;
  securityId?: number;
  securitySearch?: string;
  securitySearchMode?: OrderTextFilterMode;
  status?: string;
  statusMode?: OrderSelectFilterMode;
  search?: string;
  orderId?: string;
  orderIdMode?: OrderTextFilterMode;
  orderDate?: string;
  orderDateMode?: OrderDateFilterMode;
  quantity?: string;
  quantityMode?: OrderNumberFilterMode;
  executedQuantity?: string;
  executedQuantityMode?: OrderNumberFilterMode;
  price?: string;
  priceMode?: OrderNumberFilterMode;
  b2bBrokerSearch?: string;
  b2bBrokerSearchMode?: OrderTextFilterMode;
  localBrokerSearch?: string;
  localBrokerSearchMode?: OrderTextFilterMode;
  fixStatusSearch?: string;
  fixStatusSearchMode?: OrderTextFilterMode;
  rejectionReasonSearch?: string;
  rejectionReasonSearchMode?: OrderTextFilterMode;
  executionState?: 'unexecuted' | 'partial' | 'completed';
  brokerCodes?: string[];
  automaticBrokerId?:number;automaticAdviserId?:number;
  allowedMarkets?:number[];
  excludeSaudiMarket?: boolean;
}

export interface SqlOrderRow {
  orderId: string;
  marketId: number;
  securityId: number;
  orderType: string;
  hubName: string;
  b2bBroker: string;
  localBrokerCode: string | null;
  account: string;
  clientName: string;
  clientId?:number|null;internationalBrokerId?:number|null;
  internationalBrokerName?:string|null;adviserName?:string|null;
  market: string;
  stock: string;
  quantity: number;
  price: number;
  executedQuantity: number;
  executionCount: number;
  orderStatus: string;
  fixStatus: string;
  orderExpiryTerm: string;
  expiryDate: string | null;
  executionTerm: string;
  ib: string;
  orderTime: string;
  bloombergCode: string | null;
  reutersId: string | null;
  sedol: string | null;
  isin: string | null;
  exchangeSymbol: string | null;
  rejectReason: string | null;
}

export interface SqlOrdersSummary {
  matchingOrders: number;
  orderedQuantity: number;
  executedQuantity: number;
  executionCount: number;
  completedOrders: number;
}

export interface SqlOrdersPage {
  values?:string[];
  rows: SqlOrderRow[];
  totalCount: number;
  summary: SqlOrdersSummary;
}

export interface SqlExecutionRow {
  executionId: string;
  operationNumber: string;
  operationTime: string;
  lastShares: number;
  price: number;
  cumulativeQuantity: number;
  fillNumber: number;
}

export interface SqlOrderScope {
  hubs: {
    hubId: string;
    hubName: string;
    b2bBrokers: { b2bBrokerId: string; code: string }[];
  }[];
  clientListGroups: [];
  markets: { marketId: number; code: string; name: string }[];
  statuses: { orderStatusId: number; name: string }[];
  sides: { orderSideId: number; name: string }[];
}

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

function quotedDatabase(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`Invalid SQL Server database identifier '${name}'.`);
  }
  return `[${name}]`;
}

function isoValue(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function mapOrder(row: UnknownRow): SqlOrderRow {
  const marketId = numberValue(row.marketId);
  const exchangeSymbol = nullableText(row.exchangeSymbol);
  const quantity = numberValue(row.quantity);
  const executedQuantity = numberValue(row.executedQuantity);
  return {
    orderId: textValue(row.orderId),
    marketId,
    securityId: numberValue(row.securityId),
    orderType: textValue(row.orderType, '—'),
    hubName: textValue(row.hubName, '—'),
    b2bBroker: textValue(row.b2bBroker, '—'),
    localBrokerCode: nullableText(row.localBrokerCode),
    account: textValue(row.account, '—'),
    clientName: textValue(row.clientName),
    clientId:row.clientId==null?null:numberValue(row.clientId),
    internationalBrokerId:row.internationalBrokerId==null?null:numberValue(row.internationalBrokerId),
    internationalBrokerName: nullableText(row.internationalBrokerName),
    adviserName: nullableText(row.adviserName),
    market: marketCodeOf(marketId),
    stock: exchangeSymbol ?? textValue(row.securityId),
    quantity,
    price: numberValue(row.price),
    executedQuantity,
    executionCount: numberValue(row.executionCount),
    orderStatus:
      quantity > 0 && executedQuantity >= quantity
        ? 'Completed'
        : textValue(row.orderStatus, '—'),
    fixStatus: textValue(row.fixStatus, '—'),
    orderExpiryTerm: textValue(row.orderExpiryTerm, '—'),
    expiryDate: row.expiryDate ? isoValue(row.expiryDate) : null,
    executionTerm: textValue(row.executionTerm, '—'),
    ib: '',
    orderTime: isoValue(row.orderTime),
    bloombergCode: nullableText(row.bloombergCode),
    reutersId: nullableText(row.reutersId),
    sedol: nullableText(row.sedol),
    isin: nullableText(row.isin),
    exchangeSymbol,
    rejectReason: nullableText(row.rejectReason)
  };
}

/**
 * The list query deliberately aggregates executions in OUTER APPLY. It never
 * selects OperationNumber/OperationDate/LastShares, so each order stays one row.
 */
export async function findOrders(filters: OrdersSqlFilters): Promise<SqlOrdersPage> {
  const pool = await getSqlPool(orderHistoryDatabase(filters.source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const request = archiveRequest(pool.request(),filters.source)
    .input('FetchLimit', sql.Int, filters.fetchLimit)
    .input('Offset', sql.Int, filters.offset)
    // This workstation currently has the legacy 64-bit "SQL Server" ODBC
    // driver, which cannot bind modern SQL date/time parameter types. Bind a
    // strict ISO value and convert it server-side instead.
    .input('FromUtc', sql.VarChar(33), filters.fromUtc.toISOString())
    .input('ToUtc', sql.VarChar(33), filters.toUtc.toISOString());
  const predicates = [
    'o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)',
    'o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)'
  ];
  const listValues = (value: string): string[] => [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))].slice(0, 50);
  const addTextFilter = (column: string, value: string | undefined, mode: OrderTextFilterMode | undefined, parameterBase: string): void => {
    if (!value) return;
    const selectedMode = mode ?? 'contains';
    const values = selectedMode === 'contains' ? [value] : listValues(value);
    if (values.length === 0) return;
    const parameters = values.map((item, index) => {
      const name = `${parameterBase}${index}`;
      request.input(name, sql.NVarChar(256), selectedMode === 'in' ? item : `%${item}%`);
      return `@${name}`;
    });
    if (selectedMode === 'contains') predicates.push(`${column} LIKE ${parameters[0]}`);
    else if (selectedMode === 'in') predicates.push(`${column} IN (${parameters.join(', ')})`);
    else predicates.push(`(${column} IS NULL OR (${parameters.map((parameter) => `${column} NOT LIKE ${parameter}`).join(' AND ')}))`);
  };
  const addNumberFilter = (column: string, value: string | undefined, mode: OrderNumberFilterMode | undefined, parameterBase: string): void => {
    if (!value) return;
    const selectedMode = mode ?? 'equals';
    const values = listValues(value).filter((item) => Number.isFinite(Number(item)));
    if (values.length === 0) return;
    const parameters = values.map((item, index) => {
      const name = `${parameterBase}${index}`;
      request.input(name, sql.VarChar(64), item);
      return `TRY_CONVERT(decimal(38, 10), @${name})`;
    });
    if (selectedMode === 'gte') predicates.push(`${column} >= ${parameters[0]}`);
    else if (selectedMode === 'lte') predicates.push(`${column} <= ${parameters[0]}`);
    else if (selectedMode === 'in') predicates.push(`${column} IN (${parameters.join(', ')})`);
    else if (selectedMode === 'exclude') predicates.push(`${column} NOT IN (${parameters.join(', ')})`);
    else predicates.push(`${column} = ${parameters[0]}`);
  };

  if (filters.hubId !== undefined) {
    request.input('HubID', sql.SmallInt, filters.hubId);
    predicates.push('b.B2BHubID = @HubID');
  }
  if (filters.b2bBrokerId !== undefined) {
    request.input('B2BBrokerID', sql.Int, filters.b2bBrokerId);
    predicates.push('o.B2BBrokerID = @B2BBrokerID');
  }
  if (filters.orderStatusId !== undefined) {
    request.input('OrderStatusID', sql.Int, filters.orderStatusId);
    predicates.push('o.OrderStatusID = @OrderStatusID');
  }
  if (filters.marketId !== undefined) {
    request.input('MarketID', sql.Int, filters.marketId);
    predicates.push(`s.MarketID ${filters.marketMode === 'exclude' ? '<>' : '='} @MarketID`);
  }
  if (filters.orderSideId !== undefined) {
    request.input('OrderSideID', sql.Int, filters.orderSideId);
    predicates.push(`o.OrderSideID ${filters.orderSideMode === 'exclude' ? '<>' : '='} @OrderSideID`);
  }
  if (filters.status) {
    request.input('Status', sql.NVarChar(100), filters.status);
    const fullyExecuted = '(o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity)';
    const statusPredicate =
      filters.status.toLowerCase() === 'completed'
        ? `(${fullyExecuted} OR os.NameE = @Status)`
        : `(os.NameE = @Status AND NOT ${fullyExecuted})`;
    predicates.push(filters.statusMode === 'exclude' ? `NOT (${statusPredicate})` : statusPredicate);
  }
  addTextFilter('o.RequestAccountCode', filters.account, filters.accountMode, 'AccountFilter');
  if (filters.securityId !== undefined) {
    request.input('SecurityIDFilter', sql.Int, filters.securityId);
    predicates.push('o.SecurityID = @SecurityIDFilter');
  }
  addTextFilter('codes.bloombergCode', filters.securitySearch, filters.securitySearchMode, 'SecurityFilter');
  if (filters.search) {
    request.input('Search', sql.NVarChar(256), `%${filters.search}%`);
    predicates.push(`(
      CONVERT(varchar(20), o.OrderID) LIKE @Search
      OR b.Code LIKE @Search OR ${brokerNameSearch('b.Code','@Search')}
      OR o.RequestAccountCode LIKE @Search
      OR codes.exchangeSymbol LIKE @Search
      OR codes.bloombergCode LIKE @Search
      OR codes.isin LIKE @Search
      OR codes.sedol LIKE @Search
      OR localBroker.Code LIKE @Search
      OR f.NameE LIKE @Search
      OR o.RejectReason LIKE @Search
    )`);
  }
  addTextFilter('CONVERT(varchar(20), o.OrderID)', filters.orderId, filters.orderIdMode, 'OrderIdFilter');
  if (filters.orderDate) {
    request.input('OrderDate', sql.VarChar(10), filters.orderDate);
    if (filters.orderDateMode === 'before') predicates.push('o.OrderDateTime < CONVERT(date, @OrderDate, 23)');
    else if (filters.orderDateMode === 'after') predicates.push('o.OrderDateTime >= DATEADD(day, 1, CONVERT(date, @OrderDate, 23))');
    else predicates.push(`o.OrderDateTime >= CONVERT(date, @OrderDate, 23)
      AND o.OrderDateTime < DATEADD(day, 1, CONVERT(date, @OrderDate, 23))`);
  }
  addNumberFilter('o.Quantity', filters.quantity, filters.quantityMode, 'QuantityFilter');
  addNumberFilter('ISNULL(executions.executedQuantity, 0)', filters.executedQuantity, filters.executedQuantityMode, 'ExecutedFilter');
  addNumberFilter('o.Price', filters.price, filters.priceMode, 'PriceFilter');
  if(filters.b2bBrokerSearch&&(filters.b2bBrokerSearchMode===undefined||filters.b2bBrokerSearchMode==='contains')){
    const codeSearch=/^[A-Za-z0-9_.:/-]+$/.test(filters.b2bBrokerSearch);
    request.input('BrokerIdentitySearch',sql.NVarChar(256),`%${filters.b2bBrokerSearch}%`);
    predicates.push(codeSearch?'b.Code LIKE @BrokerIdentitySearch':`(b.Code LIKE @BrokerIdentitySearch OR ${brokerNameSearch('b.Code','@BrokerIdentitySearch')})`);
  }else addTextFilter('b.Code', filters.b2bBrokerSearch, filters.b2bBrokerSearchMode, 'B2BBrokerFilter');
  addTextFilter('localBroker.Code', filters.localBrokerSearch, filters.localBrokerSearchMode, 'LocalBrokerFilter');
  addTextFilter('etClient.clientName', filters.clientName, filters.clientNameMode, 'EndClientFilter');
  addTextFilter('etBroker.internationalBrokerName', filters.internationalBrokerSearch, filters.internationalBrokerSearchMode, 'InternationalBrokerFilter');
  addTextFilter('f.NameE', filters.fixStatusSearch, filters.fixStatusSearchMode, 'FixStatusFilter');
  addTextFilter('o.RejectReason', filters.rejectionReasonSearch, filters.rejectionReasonSearchMode, 'RejectReasonFilter');
  if (filters.executionState === 'unexecuted') predicates.push('ISNULL(executions.executedQuantity, 0) = 0');
  if (filters.executionState === 'partial') predicates.push('ISNULL(executions.executedQuantity, 0) > 0 AND ISNULL(executions.executedQuantity, 0) < o.Quantity');
  if (filters.executionState === 'completed') predicates.push('o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity');
  if(filters.automaticBrokerId!==undefined){request.input('AutomaticIB',sql.Int,filters.automaticBrokerId);predicates.push('etBroker.internationalBrokerId=@AutomaticIB');}
  if(filters.automaticAdviserId!==undefined){request.input('AutomaticAdviser',sql.Int,filters.automaticAdviserId);predicates.push('etBroker.adviserId=@AutomaticAdviser');}
  if (filters.brokerCodes?.length) {
    const parameters = filters.brokerCodes.map((code, index) => {
      const parameter = `BrokerCode${index}`;
      request.input(parameter, sql.NVarChar(256), code);
      return `@${parameter}`;
    });
    predicates.push(`b.Code IN (${parameters.join(', ')})`);
  }
  if(filters.allowedMarkets)predicates.push(marketRestriction(filters.allowedMarkets).slice(4));
  if(filters.grid){
    let index=0;
    predicates.push(...gridSql(filters.grid,!!filters.reveal,v=>{
      const name='Grid'+index++;
      request.input(name,sql.NVarChar(sql.MAX),v);
      return '@'+name;
    }));
  }
  if (filters.excludeSaudiMarket) {
    predicates.push('s.MarketID <> 14');
  }

  const facet=filters.facet&&gridColumns(!!filters.reveal).get(filters.facet);
  if(filters.facet&&!facet)throw new AppError(400,'Unknown Orders column.');
  const result = await request.query<UnknownRow>(`
    ${facet?"SELECT DISTINCT COALESCE(NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(4000),"+facet+"))),N''),N'—') AS lookupValue":`
    SELECT
      COUNT_BIG(*) OVER () AS totalCount,
      SUM(CONVERT(bigint, ISNULL(o.Quantity, 0))) OVER () AS totalOrderedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executedQuantity, 0))) OVER () AS totalExecutedQuantity,
      SUM(CONVERT(bigint, ISNULL(executions.executionCount, 0))) OVER () AS totalExecutionCount,
      SUM(CONVERT(bigint, CASE WHEN o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity THEN 1 ELSE 0 END)) OVER () AS totalCompletedOrders,
      o.OrderID AS orderId,
      s.MarketID AS marketId,
      s.SecurityID AS securityId,
      oss.NameE AS orderType,
      h.Name AS hubName,
      b.Code AS b2bBroker,etClient.clientName AS clientName,etClientKey.clientId,etBroker.internationalBrokerId,etBroker.internationalBrokerName,etBroker.adviserName,
      localBroker.Code AS localBrokerCode,
      o.RequestAccountCode AS account,
      o.Quantity AS quantity,
      o.Price AS price,
      ISNULL(executions.executedQuantity, 0) AS executedQuantity,
      ISNULL(executions.executionCount, 0) AS executionCount,
      CASE
        WHEN o.Quantity > 0 AND ISNULL(executions.executedQuantity, 0) >= o.Quantity
          THEN 'Completed'
        ELSE os.NameE
      END AS orderStatus,
      f.NameE AS fixStatus,
      expiryTerm.NameE AS orderExpiryTerm,
      o.ExpireDate AS expiryDate,
      executionTerm.NameE AS executionTerm,
      o.OrderDateTime AS orderTime,
      codes.bloombergCode AS bloombergCode,
      codes.reutersId AS reutersId,
      codes.sedol AS sedol,
      codes.isin AS isin,
      codes.exchangeSymbol AS exchangeSymbol,
      o.RejectReason AS rejectReason
    `}
    FROM dma.Orders o
    INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN ${liveReferenceDb}.dma.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    LEFT JOIN ${liveReferenceDb}.dma.B2BHubs h ON h.B2BHubID = b.B2BHubID
    INNER JOIN ${liveReferenceDb}.dma._OrderStatus os ON os._OrderStatusID = o.OrderStatusID
    INNER JOIN ${liveReferenceDb}.dma._FIXStatus f ON f._FIXStatusID = o.FIXStatusID
    INNER JOIN ${liveReferenceDb}.dma._OrderSide oss ON oss._OrderSideID = o.OrderSideID
    LEFT JOIN ${liveReferenceDb}.dma._OrderExpireTerms expiryTerm
      ON expiryTerm._OrderExpireTermID = o.OrderExpireTermID
    LEFT JOIN ${liveReferenceDb}.dma._ExecutionTerms executionTerm
      ON executionTerm._ExecutionTermID = o.ExecutionTermID
    OUTER APPLY (
      SELECT TOP (1) lb.Code
      FROM ${liveReferenceDb}.dma.LocalBrokers lb
      LEFT JOIN ${liveReferenceDb}.dma.LocalBrokerMarkets lbm
        ON lbm.LocalBrokerID = lb.LocalBrokerID
        AND lbm.MarketID = s.MarketID
      WHERE lb.LocalBrokerID = o.LocalBrokerID
      ORDER BY
        CASE WHEN lbm.B2BBrokerID = o.B2BBrokerID THEN 0 WHEN lbm.B2BBrokerID IS NULL THEN 1 ELSE 2 END,
        lbm.DefaultForDMA DESC,
        lbm.LocalBrokerMarketID
    ) localBroker
    OUTER APPLY (
      SELECT
        SUM(CONVERT(bigint, ISNULL(e.LastShares, 0))) AS executedQuantity,
        COUNT_BIG(*) AS executionCount
      FROM dma.Executions e
      WHERE e.OrderID = o.OrderID
    ) executions
    OUTER APPLY (
      SELECT
        MAX(CASE WHEN sc.SecurityCodeTypeID = 2 THEN sc.Value END) AS sedol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 4 THEN sc.Value END) AS isin,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 5 THEN sc.Value END) AS reutersId,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 8 THEN sc.Value END) AS exchangeSymbol,
        MAX(CASE WHEN sc.SecurityCodeTypeID = 10 THEN sc.Value END) AS bloombergCode
      FROM ${liveReferenceDb}.dma.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
    ) codes
    ${brokerIdentityApply('b.Code')}
    ${clientIdentityApply('o.RequestAccountCode','s.MarketID',liveReferenceDb)}
    WHERE ${predicates.join('\n      AND ')}
    ${facet?"ORDER BY lookupValue":`ORDER BY ${orderSortSql(filters.sortKey, filters.sortDirection)}
    OFFSET @Offset ROWS FETCH NEXT @FetchLimit ROWS ONLY`}
    OPTION (RECOMPILE)
  `);

  const first = result.recordset[0];
  if(!first && filters.offset>0) {
    const totals=await findOrders({...filters,offset:0,fetchLimit:1});
    return {...totals,rows:[]};
  }
  const summary: SqlOrdersSummary = first ? {
    matchingOrders: numberValue(first.totalCount),
    orderedQuantity: numberValue(first.totalOrderedQuantity),
    executedQuantity: numberValue(first.totalExecutedQuantity),
    executionCount: numberValue(first.totalExecutionCount),
    completedOrders: numberValue(first.totalCompletedOrders)
  } : { matchingOrders: 0, orderedQuantity: 0, executedQuantity: 0, executionCount: 0, completedOrders: 0 };

  return {
    rows: facet?[]:result.recordset.map(mapOrder),
    values:facet?result.recordset.map(row=>String(row.lookupValue)):undefined,
    totalCount: summary.matchingOrders,
    summary
  };
}

export async function findOrderAccess(orderId: number, source: OrdersSource): Promise<{
  quantity: number;
  marketId: number;
} | null> {
  const pool = await getSqlPool(orderHistoryDatabase(source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const result = await archiveRequest(pool.request(),source)
    .input('OrderID', sql.Int, orderId)
    .query<UnknownRow>(`
      SELECT TOP (1)
        o.Quantity AS quantity,
        s.MarketID AS marketId
      FROM dma.Orders o
      INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
      INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
        ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
      WHERE o.OrderID = @OrderID
    `);
  const row = result.recordset[0];
  return row
    ? { quantity: numberValue(row.quantity), marketId: numberValue(row.marketId) }
    : null;
}

/** Loads e.Price as the execution/fill price, not the parent order price. */
export async function findOrderExecutions(orderId: number, source: OrdersSource): Promise<SqlExecutionRow[]> {
  const pool = await getSqlPool(orderHistoryDatabase(source));
  const useExecutionView = source === 'today' ? dmaEtViewsEnabled?.() : dmaArchiveExecutionViewEnabled?.();
  const result = await archiveRequest(pool.request(),source)
    .input('OrderID', sql.Int, orderId)
    .query<UnknownRow>(useExecutionView ? `
      SELECT ExecutionID AS executionId, OperationNumber AS operationNumber, OperationTime AS operationTime,
        LastShares AS lastShares, Price AS price, CumulativeQuantity AS cumulativeQuantity, FillNumber AS fillNumber
      FROM dbo.ET_vw_DmaExecutionDetail
      WHERE OrderID = @OrderID
      ORDER BY OperationTime, ExecutionID
    ` : `
      SELECT
        e.ExecutionID AS executionId,
        e.OperationNumber AS operationNumber,
        e.OperationDate AS operationTime,
        e.LastShares AS lastShares,
        e.Price AS price,
        SUM(CONVERT(bigint, ISNULL(e.LastShares, 0))) OVER (
          ORDER BY e.OperationDate, e.ExecutionID
          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS cumulativeQuantity,
        ROW_NUMBER() OVER (ORDER BY e.OperationDate, e.ExecutionID) AS fillNumber
      FROM dma.Executions e
      WHERE e.OrderID = @OrderID
      ORDER BY e.OperationDate, e.ExecutionID
    `);

  return result.recordset.map((row) => ({
    executionId: textValue(row.executionId),
    operationNumber: textValue(row.operationNumber, '—'),
    operationTime: isoValue(row.operationTime),
    lastShares: numberValue(row.lastShares),
    price: numberValue(row.price),
    cumulativeQuantity: numberValue(row.cumulativeQuantity),
    fillNumber: numberValue(row.fillNumber)
  }));
}

export async function loadOrderScope(filters: {
  source: OrdersSource;
  fromUtc: Date;
  toUtc: Date;
  allowedMarkets?:number[];
  excludeSaudiMarket?: boolean;
}): Promise<SqlOrderScope> {
  const pool = await getSqlPool(orderHistoryDatabase(filters.source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const scopeRequest = () =>
    archiveRequest(pool.request(),filters.source)
      .input('FromUtc', sql.VarChar(33), filters.fromUtc.toISOString())
      .input('ToUtc', sql.VarChar(33), filters.toUtc.toISOString());
  const saudiPredicate = marketRestriction(filters.allowedMarkets)+(filters.excludeSaudiMarket ? ' AND s.MarketID <> 14' : '');
  const [hubResult, statusResult, sideResult, marketResult] = await Promise.all([
    scopeRequest().query<UnknownRow>(`
      SELECT DISTINCT
        h.B2BHubID AS hubId,
        h.Name AS hubName,
        b.B2BBrokerID AS b2bBrokerId,
        b.Code AS brokerCode
      FROM dma.Orders o
      INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
      INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
        ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
      INNER JOIN ${liveReferenceDb}.dma.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
      INNER JOIN ${liveReferenceDb}.dma.B2BHubs h ON h.B2BHubID = b.B2BHubID
      WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
        AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
        ${saudiPredicate}
      ORDER BY h.Name, b.Code
    `),
    scopeRequest().query<UnknownRow>(`
      WITH AvailableStatuses AS (
        SELECT DISTINCT os.NameE AS name
        FROM dma.Orders o
        INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
        INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
          ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
        INNER JOIN ${liveReferenceDb}.dma._OrderStatus os ON os._OrderStatusID = o.OrderStatusID
        WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
          AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
          ${saudiPredicate}
        UNION
        SELECT 'Completed'
        WHERE EXISTS (
          SELECT 1
          FROM dma.Orders availableOrder
          INNER JOIN ${liveReferenceDb}.dma.Securities availableSecurity
            ON availableSecurity.SecurityID = availableOrder.SecurityID
          INNER JOIN ${liveReferenceDb}.dma.Markets availableMarket
            ON availableMarket.MarketID = availableSecurity.MarketID AND availableMarket.IsDMAEnabled = 1
          WHERE availableOrder.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
            AND availableOrder.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
            ${saudiPredicate.replaceAll('s.MarketID','availableSecurity.MarketID')}
        )
      )
      SELECT ROW_NUMBER() OVER (ORDER BY name) AS orderStatusId, name
      FROM AvailableStatuses
      ORDER BY name
    `),
    scopeRequest().query<UnknownRow>(`
      SELECT DISTINCT oss._OrderSideID AS orderSideId, oss.NameE AS name
      FROM dma.Orders o
      INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
      INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
        ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
      INNER JOIN ${liveReferenceDb}.dma._OrderSide oss ON oss._OrderSideID = o.OrderSideID
      WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
        AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
        AND oss._OrderSideID <> 0
        ${saudiPredicate}
      ORDER BY oss._OrderSideID
    `),
    scopeRequest().query<UnknownRow>(`
      SELECT DISTINCT s.MarketID AS marketId
      FROM dma.Orders o
      INNER JOIN ${liveReferenceDb}.dma.Securities s ON s.SecurityID = o.SecurityID
      INNER JOIN ${liveReferenceDb}.dma.Markets enabledMarket
        ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
      WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
        AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
        ${saudiPredicate}
      ORDER BY s.MarketID
    `)
  ]);

  const hubMap = new Map<string, SqlOrderScope['hubs'][number]>();
  for (const row of hubResult.recordset) {
    const hubId = textValue(row.hubId);
    let hub = hubMap.get(hubId);
    if (!hub) {
      hub = {
        hubId,
        hubName: textValue(row.hubName, `Hub ${hubId}`),
        b2bBrokers: []
      };
      hubMap.set(hubId, hub);
    }
    if (row.b2bBrokerId !== null && row.b2bBrokerId !== undefined) {
      hub.b2bBrokers.push({
        b2bBrokerId: textValue(row.b2bBrokerId),
        code: textValue(row.brokerCode)
      });
    }
  }

  return {
    hubs: [...hubMap.values()],
    clientListGroups: [],
    markets: marketResult.recordset.map((row) => {
      const marketId = numberValue(row.marketId);
      const reference = markets.find((market) => market.marketId === marketId);
      return {
        marketId,
        code: reference?.code ?? marketCodeOf(marketId),
        name: reference?.name ?? `Market ${marketId}`
      };
    }),
    statuses: statusResult.recordset.map((row) => ({
      orderStatusId: numberValue(row.orderStatusId),
      name: textValue(row.name)
    })),
    sides: sideResult.recordset.map((row) => ({
      orderSideId: numberValue(row.orderSideId),
      name: textValue(row.name)
    }))
  };
}

export function asOrdersDatabaseError(error: unknown): AppError {
  logOperationalError('Orders SQL Server query failed:', error);
  return analysisQueryError(error,'DMA Orders');
}

export const orderSortColumns: Record<string, string> = {
  orderId: 'orderId', orderTime: 'orderTime', security: 'bloombergCode',
  market: 'marketId', side: 'orderType', quantity: 'quantity',
  executedQuantity: 'executedQuantity', price: 'price', account: 'account',
  broker: 'b2bBroker', localBroker: 'localBrokerCode', status: 'orderStatus'
};
export function orderSortSql(key?: string, direction?: string): string {
  const column = key && Object.hasOwn(orderSortColumns, key) ? orderSortColumns[key] : 'orderId';
  const sortDirection=direction === 'asc' ? 'ASC' : 'DESC';
  return column==='orderId'?`o.OrderID ${sortDirection}`:`[${column}] ${sortDirection}, o.OrderID DESC`;
}

function gridColumns(reveal:boolean){
  return new Map(Object.entries({
    orderId:'o.OrderID',orderTime:'CONVERT(varchar(19),o.OrderDateTime,126)',broker:'b.Code',security:'codes.bloombergCode',
    market:"CASE s.MarketID "+markets.map(m=>"WHEN "+m.marketId+" THEN '"+m.code+"'").join(' ')+" ELSE CONVERT(varchar(20),s.MarketID) END",
    side:'oss.NameE',quantity:'o.Quantity',executedQuantity:'ISNULL(executions.executedQuantity,0)',price:'CONVERT(float,o.Price)',
    account:'o.RequestAccountCode',localBroker:'localBroker.Code',internationalBrokerName:'etBroker.internationalBrokerName',adviserName:'etBroker.adviserName',
    status:"CASE WHEN o.Quantity>0 AND ISNULL(executions.executedQuantity,0)>=o.Quantity THEN 'Completed' ELSE os.NameE END",
    fixStatus:'f.NameE',orderExpiryTerm:'expiryTerm.NameE',rejectReason:'o.RejectReason',isin:'codes.isin',exchangeSymbol:'codes.exchangeSymbol',
    clientName:reveal?'etClient.clientName':'NULL'
  }));
}
