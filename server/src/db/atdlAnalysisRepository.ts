import sql from 'mssql';
import { getSqlPool } from './sqlServer';
import { AppError, badRequest } from '../lib/errors';
export const ATDL_RECORD_LIMIT = 50000;
export const ATDL_FILTER_KEYS = ['fromDate','toDate','broker','currency','market','accessCode','tradingCode','isin','bloomberg','codeType','mapping','conversion','search','minUsd','maxUsd','side','account'] as const;
export type AtdlFilters = Record<typeof ATDL_FILTER_KEYS[number], string>;
export interface AtdlRecord {
  orderDate: string; broker: string; currency: string; accessCode: string; tradingCode: string;
  market: string; isin: string; codeType: string; orderCount: number; executionCount: number; quantity: number; localAmount: number;direction?:'Buy'|'Sell'|null;
}
export function atdlDirectionSource(){
 const column=process.env.SQL_ATDL_DIRECTION_COLUMN?.trim()||'';
 if(column&&!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(column))throw new AppError(503,'ATDL direction column must be a plain SQL column name.');
 const buy=(process.env.ATDL_BUY_SIDE_VALUE?.trim()||'Buy').toLowerCase(),sell=(process.env.ATDL_SELL_SIDE_VALUE?.trim()||'Sell').toLowerCase();
 if(buy===sell||buy.length>80||sell.length>80)throw new AppError(503,'ATDL Buy and Sell source values must be distinct and at most 80 characters.');
 return{column,buy,sell};
}
export function atdlFilters(query: Record<string, unknown>): AtdlFilters {
  const result = {} as AtdlFilters;
  for (const key of ATDL_FILTER_KEYS) {
    const value = query[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > 200)) throw badRequest(`Invalid ${key} filter.`);
    result[key] = typeof value === 'string' ? value.trim() : key.endsWith('Date') ? new Date().toISOString().slice(0,10) : '';
  }
  for (const value of [result.fromDate,result.toDate]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) throw badRequest('Choose valid report dates.');
  }
  const days = (Date.parse(result.toDate)-Date.parse(result.fromDate))/86400000+1;
  if (days < 1 || days > 366) throw badRequest('Choose an inclusive date range of 1–366 days.');
  if (result.mapping && !['matched','missing','ambiguous'].includes(result.mapping)) throw badRequest('Choose a valid mapping status.');
  if (result.conversion && !['converted','missing-rate','stale-rate'].includes(result.conversion)) throw badRequest('Choose a valid conversion status.');
  for (const key of ['minUsd','maxUsd'] as const) if (result[key] && (!Number.isFinite(Number(result[key])) || Number(result[key]) < 0)) throw badRequest('USD bounds must be zero or greater.');
  if (result.minUsd && result.maxUsd && Number(result.minUsd) > Number(result.maxUsd)) throw badRequest('Minimum USD must not exceed maximum USD.');
  if (result.codeType && !/^\d{1,10}$/.test(result.codeType)) throw badRequest('Identifier type must be a numeric ID.');
  if(result.account&&!/^[a-f0-9]{64}$/.test(result.account))throw badRequest('Choose an account pair from the report.');
  if(result.side&&!['Buy','Sell'].includes(result.side))throw badRequest('Choose Buy or Sell.');
  return result;
}
export async function findAtdlRecords(filters: AtdlFilters): Promise<AtdlRecord[]> {
  const direction=atdlDirectionSource();
  if(filters.side&&!direction.column)throw badRequest('ATDL direction is not configured for this source.');
  const port = process.env.SQL_ATDL_PORT?.trim() ? Number(process.env.SQL_ATDL_PORT) : null;
  const pool = await getSqlPool(process.env.SQL_ATDL_DATABASE?.trim() || 'PostTrade', process.env.SQL_ATDL_SERVER?.trim() || 'EFGHorizonDB-AG.uae.efg-Hermes.local', port);
  const request = pool.request();
  request.input('From',sql.VarChar(10),filters.fromDate).input('To',sql.VarChar(10),new Date(Date.parse(filters.toDate)+86400000).toISOString().slice(0,10));
  const predicates = ['o.OrderDateTime >= CONVERT(date,@From,23)','o.OrderDateTime < CONVERT(date,@To,23)'];
  if(filters.side){request.input('DirectionValue',sql.NVarChar(80),filters.side==='Buy'?direction.buy:direction.sell);predicates.push(`LOWER(LTRIM(RTRIM(CONVERT(nvarchar(200),o.[${direction.column}]))))=@DirectionValue`);}
  for (const [key,column] of Object.entries({broker:'B2BBrokerCode',currency:'Currency',market:'MarketCode',accessCode:'AccessCode',tradingCode:'TradingCode',isin:'SecurityCodeValue',codeType:'SecurityCodeTypeID'})) {
    if (filters[key as keyof AtdlFilters]) {
      request.input(key,sql.NVarChar(200),filters[key as keyof AtdlFilters]);
      predicates.push(`CONVERT(nvarchar(200),o.${column}) = @${key}`);
    }
  }
  const result = await request.query<Record<string,unknown>>(`SELECT TOP (${ATDL_RECORD_LIMIT+1})
    CAST(o.OrderDateTime AS date) AS orderDate, o.B2BBrokerCode AS broker, o.Currency AS currency,
    o.AccessCode AS accessCode, o.TradingCode AS tradingCode, o.MarketCode AS market,
    o.SecurityCodeValue AS isin, o.SecurityCodeTypeID AS codeType,${direction.column?`CONVERT(nvarchar(200),o.[${direction.column}])`:'CAST(NULL AS nvarchar(200))'} AS direction,
    COUNT_BIG(DISTINCT o.OrderID) AS orderCount, COUNT_BIG(*) AS executionCount,
    SUM(e.LastShares) AS quantity, SUM(e.LastShares * e.Price) AS localAmount
    FROM pti.Orders o INNER JOIN pti.Executions e ON e.OrderID = o.OrderID
    WHERE ${predicates.join(' AND ')}
    GROUP BY CAST(o.OrderDateTime AS date),o.B2BBrokerCode,o.Currency,o.AccessCode,o.TradingCode,o.MarketCode,o.SecurityCodeValue,o.SecurityCodeTypeID${direction.column?`,o.[${direction.column}]`:''}
    ORDER BY orderDate DESC,o.B2BBrokerCode,o.Currency,o.AccessCode,o.TradingCode,o.MarketCode,o.SecurityCodeValue,o.SecurityCodeTypeID;`);
  if (result.recordset.length > ATDL_RECORD_LIMIT) throw new AppError(422,'More than 50,000 matching ATDL groups. Narrow the dates or source filters before viewing/exporting.');
  const text = (value: unknown) => value == null ? '' : String(value).trim();
  const number = (value: unknown) => { const n = Number(value); if(value == null || !Number.isFinite(n)) throw new AppError(503,'ATDL returned an invalid quantity, count or amount.'); return n; };
  return result.recordset.map(row => {
    const date = row.orderDate instanceof Date ? row.orderDate : new Date(text(row.orderDate));
    if (!Number.isFinite(date.getTime())) throw new AppError(503,'ATDL returned an invalid order date.');
    const orderCount = number(row.orderCount), executionCount = number(row.executionCount);
    if (!Number.isSafeInteger(orderCount) || orderCount < 0 || !Number.isSafeInteger(executionCount) || executionCount < orderCount) throw new AppError(503,'ATDL returned invalid execution counts.');
    const side=text(row.direction).toLowerCase();
    return {orderDate:date.toISOString().slice(0,10),broker:text(row.broker),currency:text(row.currency).toUpperCase(),accessCode:text(row.accessCode),tradingCode:text(row.tradingCode),market:text(row.market),isin:text(row.isin),codeType:text(row.codeType),orderCount,executionCount,quantity:number(row.quantity),localAmount:number(row.localAmount),direction:direction.column&&side===direction.buy?'Buy':direction.column&&side===direction.sell?'Sell':null};
  });
}
