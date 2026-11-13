import {archiveRequest} from './archiveQueryPolicy';
import {brokerCodesForGroup} from './etBrokerGroups';
import sql from 'mssql';
import { getSqlPool,reportingViewsEnabled } from './sqlServer';
import { AppError, badRequest } from '../lib/errors';
export const ATDL_RECORD_LIMIT = 50000;
export const ATDL_FILTER_KEYS = ['fromDate','toDate','broker','brokerGroup','currency','market','accessCode','tradingCode','isin','bloomberg','codeType','mapping','conversion','search','minUsd','maxUsd','side','account'] as const;
export type AtdlFilters = Record<typeof ATDL_FILTER_KEYS[number], string>;
export interface AtdlRecord {clientName?:string|null;
  orderDate: string; broker: string; currency: string; accessCode: string; tradingCode: string;
  market: string; isin: string; codeType: string; orderCount: number; executionCount: number; quantity: number; localAmount: number;direction?:'Buy'|'Sell'|'Short sell'|null;
}
export function atdlUseSqlServer(){return (process.env.ATDL_DATA_SOURCE?.trim().toLowerCase()||'sqlserver')==='sqlserver';}
function mockAtdlRecords(day:string):AtdlRecord[]{
  return [
    {clientName:'Demo Institutional Client',orderDate:day,broker:'EFG',currency:'USD',accessCode:'ACC-1001',tradingCode:'TRD-1001',market:'EG',isin:'EGS69082C013',codeType:'1',orderCount:18,executionCount:31,quantity:145000,localAmount:236500,direction:'Buy'},
    {clientName:'Demo Asset Manager',orderDate:day,broker:'BLOM',currency:'USD',accessCode:'ACC-2040',tradingCode:'TRD-2040',market:'AE',isin:'AEA002001013',codeType:'1',orderCount:11,executionCount:19,quantity:82000,localAmount:184200,direction:'Sell'},
    {clientName:'Demo Regional Fund',orderDate:day,broker:'HSBC',currency:'USD',accessCode:'ACC-3308',tradingCode:'TRD-3308',market:'KW',isin:'KW0EQ0601058',codeType:'1',orderCount:7,executionCount:12,quantity:41000,localAmount:97300,direction:'Short sell'}
  ];
}
export function atdlConnectionSettings(){
  const rawPort=process.env.SQL_ATDL_PORT?.trim();
  return{database:process.env.SQL_ATDL_DATABASE?.trim()||'PostTrade',server:process.env.SQL_ATDL_SERVER?.trim()||'EFGHorizonDB-AG.uae.efg-Hermes.local',port:rawPort?Number(rawPort):null};
}
export async function describeAtdlConnection():Promise<{server:string;database:string;windowsIdentity:string}>{
  const settings=atdlConnectionSettings(),pool=await getSqlPool(settings.database,settings.server,settings.port);
  const result=await pool.request().query<{database:string;windowsIdentity:string}>(`SELECT DB_NAME() AS [database],SUSER_SNAME() AS windowsIdentity; SELECT TOP (0) OrderID,OrderDateTime,B2BBrokerCode,Currency,AccessCode,TradingCode,MarketCode,SecurityCodeValue,SecurityCodeTypeID,OrderSideID FROM pti.Orders; SELECT TOP (0) OrderID,LastShares,Price FROM pti.Executions;`);
  const row=result.recordsets[0]?.[0];
  if(!row)throw new Error('ATDL connection identity probe returned no row.');
  return{server:settings.server,database:row.database,windowsIdentity:row.windowsIdentity};
}
export function atdlUnavailableMessage(error:unknown):string {
  const value=error as {number?:unknown;code?:unknown;message?:unknown;originalError?:{info?:{number?:unknown;message?:unknown}}},number=Number(value?.number??value?.originalError?.info?.number),code=String(value?.code??''),message=String(value?.message??value?.originalError?.info?.message??'').toLowerCase();
  if(number===18456||number===229||/login failed|permission was denied|not authorized/.test(message))return'ATDL PostTrade access was denied for the Windows account running the portal. Ask the DBA to grant read access to PostTrade pti.Orders and pti.Executions.';
  if(number===4060||/cannot open database|database .* is not accessible/.test(message))return'The configured PostTrade database could not be opened. Verify SQL_ATDL_DATABASE and Windows database access.';
  if(number===208||/invalid object name/.test(message))return'PostTrade was reached, but pti.Orders or pti.Executions is unavailable to this Windows account.';
  if(number===207||/invalid column name/.test(message))return'PostTrade was reached, but its ATDL columns do not match the configured report query. Run the ATDL connection test and review the live schema.';
  if(number===-2||code==='ETIMEOUT'||/timed?\s*out|timeout/.test(message))return'The PostTrade connection timed out. Check the company VPN, SQL listener and firewall, then retry.';
  if(code==='ENOTFOUND'||code==='EAI_AGAIN'||number===53||number===11001||/server was not found|name or service not known|getaddrinfo|could not open a connection/.test(message))return'The configured PostTrade server could not be reached. Connect to the company network or VPN and verify SQL_ATDL_SERVER.';
  if(/certificate|tls|ssl|trust server certificate/.test(message))return'PostTrade TLS certificate validation failed. Install the company CA or correct the SQL certificate configuration.';
  return'ATDL analysis is unavailable. Run the ATDL PostTrade connection test in Access Control → Database for the exact configuration stage.';
}
export function atdlDirectionSource(){
 const column=process.env.SQL_ATDL_DIRECTION_COLUMN?.trim()||'OrderSideID';
 if(column&&!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(column))throw new AppError(503,'ATDL direction column must be a plain SQL column name.');
 const buy=(process.env.ATDL_BUY_SIDE_VALUE?.trim()||(column==='OrderSideID'?'1':'Buy')).toLowerCase(),sell=(process.env.ATDL_SELL_SIDE_VALUE?.trim()||(column==='OrderSideID'?'2':'Sell')).toLowerCase();
 if(buy===sell||buy.length>80||sell.length>80)throw new AppError(503,'ATDL Buy and Sell source values must be distinct and at most 80 characters.');
 return{column,buy,sell,native:column==='OrderSideID'&&buy==='1'&&sell==='2'};
}
export function atdlReportingDay(now=new Date()):string {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=(type:string)=>parts.find(value=>value.type===type)!.value;
 return `${part('year')}-${part('month')}-${part('day')}`;
}
export function atdlFilters(query: Record<string, unknown>): AtdlFilters {
  const result = {} as AtdlFilters;
  for (const key of ATDL_FILTER_KEYS) {
    const value = query[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > 200)) throw badRequest(`Invalid ${key} filter.`);
    result[key] = typeof value === 'string' ? value.trim() : key.endsWith('Date') ? atdlReportingDay() : '';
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
  if(result.side&&!['Buy','Sell','Short sell'].includes(result.side))throw badRequest('Choose Buy, Sell or Short sell.');
  return result;
}
export async function findAtdlRecords(filters: AtdlFilters): Promise<AtdlRecord[]> {
  if(!atdlUseSqlServer()){
    const rows=mockAtdlRecords(atdlReportingDay());
    const exact=(value:string,filter:string)=>!filter||value.toLowerCase()===filter.toLowerCase();
    return rows.filter(row=>row.orderDate>=filters.fromDate&&row.orderDate<=filters.toDate&&exact(row.broker,filters.broker)&&(!filters.brokerGroup||row.broker.toLowerCase().includes(filters.brokerGroup.toLowerCase()))&&exact(row.currency,filters.currency)&&exact(row.market,filters.market)&&exact(row.accessCode,filters.accessCode)&&exact(row.tradingCode,filters.tradingCode)&&exact(row.isin,filters.isin)&&exact(row.codeType,filters.codeType)&&(!filters.side||row.direction===filters.side));
  }
  const direction=atdlDirectionSource();
  const directionExpression=direction.native?"CASE WHEN o.OrderSideID = 1 THEN 'Buy' WHEN o.OrderSideID = 2 THEN 'Sell' ELSE 'Short sell' END":`CONVERT(nvarchar(200),o.[${direction.column}])`;
  if(filters.side==='Short sell'&&!direction.native)throw badRequest('Short sell filtering requires the verified OrderSideID mapping.');
  const brokerFilter=filters.brokerGroup||filters.broker,brokerCodes=brokerFilter?await brokerCodesForGroup(brokerFilter):[];
  const settings=atdlConnectionSettings();
  const pool = await getSqlPool(settings.database,settings.server,settings.port);
  const request = archiveRequest(pool.request(),'historical');
  request.input('From',sql.VarChar(10),filters.fromDate).input('To',sql.VarChar(10),new Date(Date.parse(filters.toDate)+86400000).toISOString().slice(0,10));
  const predicates = ['o.OrderDateTime >= CONVERT(date,@From,23)','o.OrderDateTime < CONVERT(date,@To,23)'];
  if(filters.side){request.input('DirectionValue',sql.NVarChar(80),direction.native?filters.side:(filters.side==='Buy'?direction.buy:direction.sell));predicates.push(direction.native?`(${directionExpression})=@DirectionValue`:`LOWER(LTRIM(RTRIM(${directionExpression})))=@DirectionValue`);}
  for (const [key,column] of Object.entries({broker:'B2BBrokerCode',currency:'Currency',market:'MarketCode',accessCode:'AccessCode',tradingCode:'TradingCode',isin:'SecurityCodeValue',codeType:'SecurityCodeTypeID'})) {
    if (filters[key as keyof AtdlFilters]) {
      request.input(key,sql.NVarChar(200),filters[key as keyof AtdlFilters]);
      if(key==='broker'&&brokerCodes.length){request.input('EtBrokerCodes',sql.NVarChar(sql.MAX),JSON.stringify(brokerCodes));predicates.push(`(CONVERT(nvarchar(200),o.B2BBrokerCode)=@broker OR o.B2BBrokerCode IN(SELECT value FROM OPENJSON(@EtBrokerCodes)))`);}else predicates.push(`CONVERT(nvarchar(200),o.${column}) = @${key}`);
    }
  }
  if(filters.brokerGroup){if(!brokerCodes.length)throw badRequest('Choose a valid broker group.');request.input('EtBrokerGroupCodes',sql.NVarChar(sql.MAX),JSON.stringify(brokerCodes));predicates.push('o.B2BBrokerCode IN(SELECT value FROM OPENJSON(@EtBrokerGroupCodes))');}
  const atdlFrom=reportingViewsEnabled?.()?'FROM reporting.vw_AtdlExecutionDetail o':'FROM pti.Orders o INNER JOIN pti.Executions e ON e.OrderID = o.OrderID';
  const shares=reportingViewsEnabled?.()?'o.LastShares':'e.LastShares',price=reportingViewsEnabled?.()?'o.Price':'e.Price';
  const result = await request.query<Record<string,unknown>>(`SELECT TOP (${ATDL_RECORD_LIMIT+1})
    CAST(o.OrderDateTime AS date) AS orderDate, o.B2BBrokerCode AS broker, o.Currency AS currency,
    o.AccessCode AS accessCode, o.TradingCode AS tradingCode, o.MarketCode AS market,
    o.SecurityCodeValue AS isin, o.SecurityCodeTypeID AS codeType,${directionExpression} AS direction,
    COUNT_BIG(DISTINCT o.OrderID) AS orderCount, COUNT_BIG(*) AS executionCount,
    SUM(${shares}) AS quantity, SUM(${shares} * ${price}) AS localAmount
    ${atdlFrom}
    WHERE ${predicates.join(' AND ')}
    GROUP BY CAST(o.OrderDateTime AS date),o.B2BBrokerCode,o.Currency,o.AccessCode,o.TradingCode,o.MarketCode,o.SecurityCodeValue,o.SecurityCodeTypeID,${directionExpression}
    ORDER BY orderDate DESC,o.B2BBrokerCode,o.Currency,o.AccessCode,o.TradingCode,o.MarketCode,o.SecurityCodeValue,o.SecurityCodeTypeID, direction;`);
  if (result.recordset.length > ATDL_RECORD_LIMIT) throw new AppError(422,'More than 50,000 matching ATDL groups. Narrow the dates or source filters before viewing/exporting.');
  const text = (value: unknown) => value == null ? '' : String(value).trim();
  const number = (value: unknown) => { const n = Number(value); if(value == null || !Number.isFinite(n)) throw new AppError(503,'ATDL returned an invalid quantity, count or amount.'); return n; };
  return result.recordset.map(row => {
    const date = row.orderDate instanceof Date ? row.orderDate : new Date(text(row.orderDate));
    if (!Number.isFinite(date.getTime())) throw new AppError(503,'ATDL returned an invalid order date.');
    const orderCount = number(row.orderCount), executionCount = number(row.executionCount);
    if (!Number.isSafeInteger(orderCount) || orderCount < 0 || !Number.isSafeInteger(executionCount) || executionCount < orderCount) throw new AppError(503,'ATDL returned invalid execution counts.');
    const side=text(row.direction).toLowerCase();
    return {orderDate:date.toISOString().slice(0,10),broker:text(row.broker),currency:text(row.currency).toUpperCase(),accessCode:text(row.accessCode),tradingCode:text(row.tradingCode),market:text(row.market),isin:text(row.isin),codeType:text(row.codeType),orderCount,executionCount,quantity:number(row.quantity),localAmount:number(row.localAmount),direction:direction.native?(side==='buy'?'Buy':side==='sell'?'Sell':side==='short sell'?'Short sell':null):(side===direction.buy?'Buy':side===direction.sell?'Sell':null)};
  });
}
