import {clientIdentityApply,quoteIdentityDatabase} from './etIdentitySql';
import sql from 'mssql';
import { currencyRatesView } from './analysisRepository';
import { AppError, badRequest } from '../lib/errors';
import { getSqlPool, ordersDatabase, tradeAnalysisUseSqlServer, tradeAnalysisDatabase } from './sqlServer';
import {brokerCodesForGroup} from './etBrokerGroups';
import {normalizeBrokerLabel} from '../mockData/b2brokers';
import {analysisQueryTimeoutMs} from './analysisQueryPolicy';
export interface ClientAnalysisFilters {source?:'today'|'historical';fromDate:string;toDate:string;broker:string;brokerGroup:string;market:string;side:string;nin:string;security:string;currency:string;system:string;minUsd:string}
export interface ExecutionAnalysisRecord {clientName?:string|null;orderDate:string;broker:string;bloomberg:string;direction:'Buy'|'Sell';nin:string;market:string;currency:string;dollarRate:number|null;system:string;localAmount:number;usdAmount:number|null;quantity:number}
export const CLIENT_ANALYSIS_LIMIT=50000;
export function clientAnalysisView(source?:'today'|'historical'):string {
 const name=(source==='historical'?process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW?.trim():undefined)||process.env.SQL_CLIENT_ANALYSIS_VIEW?.trim()||'dbo.VW_MIS_DMA_TradesAnalysis';
 const parts=name.split('.').map(part=>part.startsWith('[')&&part.endsWith(']')?part.slice(1,-1):part);
 if(parts.length<2||parts.length>4||parts.some(part=>!/^\w[\w-]*$/.test(part)))throw new AppError(503,'SQL_CLIENT_ANALYSIS_VIEW must be a valid two-, three- or four-part view name.');
 return parts.map(part=>`[${part}]`).join('.');
}
/** Archive transactions use live reference data, matching the established Trade Analysis connection. */
export function clientAnalysisHistoricalSource():string {
 const database=ordersDatabase();
 if(!/^[A-Za-z0-9_]+$/.test(database))throw new AppError(503,'Invalid live reference database identifier.');
 const live=`[${database}].DMA`;
 return `(SELECT CAST(o.OrderDateTime AS date) AS [OrderDate],
 CASE WHEN b.Code LIKE 'JPMO%' THEN 'JPMO' WHEN b.Code LIKE 'MS%' THEN 'MS'
 WHEN b.Code LIKE 'GSP%' THEN 'GS' WHEN b.Code LIKE 'MLROR%' THEN 'BAML'
 WHEN b.Code LIKE 'INETOM%' THEN 'Instinet' WHEN b.Code LIKE 'BNP%' THEN 'BNP'
 WHEN b.Code LIKE 'Instinet%' THEN 'INETOM' WHEN b.Code LIKE 'Cowen%' THEN 'COWENEFG'
 WHEN b.Code LIKE 'EFGDMAOUT%' THEN 'Brokrage' ELSE b.Code END AS [Broker],
 codes.Bloomberg AS [Bloomberg], side.NameE AS [Direction], o.RequestAccountCode AS [NIN],
 CASE s.MarketID WHEN 3 THEN 'ADX' WHEN 4 THEN 'DFM' WHEN 7 THEN 'KWT' WHEN 11 THEN 'QSE'
 WHEN 14 THEN 'KSA' WHEN 1 THEN 'EGX' WHEN 10 THEN 'MSM' ELSE CONVERT(varchar(20),s.MarketID) END AS [Market Name],
 c.ISOCode AS [Currency Code], cr.DollarRate AS [DollarRate], 'DMA' AS [Internal System],
 SUM(CONVERT(decimal(38,6),eq.CummulativeAmount)) AS [Total Amount Local Currency],
 CASE WHEN cr.rateCount=1 AND cr.DollarRate>0 THEN
 SUM(CONVERT(decimal(38,6),eq.CummulativeAmount)/NULLIF(cr.DollarRate,0)) END AS [Total Amount USD],
 SUM(CONVERT(decimal(38,6),eq.CummulativeQuantity)) AS [quantity]
 FROM (SELECT eq.OrderID,
 SUM(CONVERT(decimal(38,6),eq.CummulativeAmount)) AS CummulativeAmount,
 SUM(CONVERT(decimal(38,6),eq.CummulativeQuantity)) AS CummulativeQuantity
 FROM DMA.ExecutedQuantities eq
 INNER JOIN DMA.Orders selectedOrder ON selectedOrder.OrderID=eq.OrderID
 WHERE selectedOrder.OrderDateTime>=CONVERT(date,@From,23) AND selectedOrder.OrderDateTime<CONVERT(date,@To,23)
 GROUP BY eq.OrderID) eq
 INNER JOIN DMA.Orders o ON o.OrderID=eq.OrderID
 INNER JOIN ${live}.Securities s ON s.SecurityID=o.SecurityID
 INNER JOIN ${live}.Currencies c ON c.CurrencyID=o.CurrencyID
 INNER JOIN ${live}.B2BBrokers b ON b.B2BBrokerID=o.B2BBrokerID
 INNER JOIN ${live}._OrderSide side ON side._OrderSideID=o.OrderSideID
 CROSS APPLY (SELECT MAX(sc.Value) AS Bloomberg FROM ${live}.SecurityCodes sc
 WHERE sc.SecurityID=o.SecurityID AND sc.SecurityCodeTypeID=10 HAVING COUNT_BIG(*)>0) codes
 LEFT JOIN (SELECT shortnamee,COUNT_BIG(*) AS rateCount,MIN(CONVERT(decimal(28,12),DollarRate)) AS DollarRate
 FROM ${currencyRatesView()} GROUP BY shortnamee) cr ON cr.shortnamee=c.ISOCode COLLATE Arabic_CI_AI
 WHERE o.OrderDateTime>=CONVERT(date,@From,23) AND o.OrderDateTime<CONVERT(date,@To,23)
 GROUP BY CAST(o.OrderDateTime AS date),b.Code,codes.Bloomberg,side.NameE,o.RequestAccountCode,s.MarketID,c.ISOCode,cr.DollarRate,cr.rateCount
 HAVING SUM(eq.CummulativeAmount)>0) AS HistoricalAnalysis`;
}
export function clientAnalysisFilters(query:Record<string,unknown>):ClientAnalysisFilters {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=(type:string)=>parts.find(value=>value.type===type)!.value;
 const today=`${part('year')}-${part('month')}-${part('day')}`;
 const result={} as ClientAnalysisFilters;
 for(const key of ['fromDate','toDate','broker','brokerGroup','market','side','nin','security','currency','system','minUsd'] as const){
  const value=query[key];if(value!==undefined&&(typeof value!=='string'||value.length>200))throw badRequest(`Invalid ${key} filter.`);
  result[key]=typeof value==='string'?value.trim():key==='fromDate'||key==='toDate'?today:'';
 }
 if(query.source!==undefined){if(query.source!=='today'&&query.source!=='historical')throw badRequest('Choose Today or Historical.');result.source=query.source;if(result.source==='today'){result.fromDate=today;result.toDate=today;}else if(result.toDate>=today)throw badRequest('Historical dates must be before today.');}
 for(const value of [result.fromDate,result.toDate])if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw badRequest('Choose valid calendar dates.');
 const days=(Date.parse(result.toDate)-Date.parse(result.fromDate))/86400000+1;
 if(days<1||days>366)throw badRequest('Choose an inclusive date range of 1–366 days.');
 if(result.side&&!['Buy','Sell'].includes(result.side))throw badRequest('Choose Buy or Sell.');
 if(result.minUsd&&(!Number.isFinite(Number(result.minUsd))||Number(result.minUsd)<0))throw badRequest('Minimum executed USD value must be zero or greater.');
 return result;
}
export async function findClientAnalysisRecords(filters:ClientAnalysisFilters,saudi:boolean):Promise<ExecutionAnalysisRecord[]> {
 if(!tradeAnalysisUseSqlServer())throw new AppError(503,'Broker & Client Analysis requires the configured SQL reporting connection.');
 const historical=filters.source==='historical';
 const archiveTables=historical&&!process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW?.trim();
 const database=historical?(process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE?.trim()||tradeAnalysisDatabase('historical')):(process.env.SQL_CLIENT_ANALYSIS_DATABASE?.trim()||ordersDatabase());
 const source=archiveTables?clientAnalysisHistoricalSource():clientAnalysisView(filters.source);
 const pool=await getSqlPool(database),request=pool.request();
 Object.assign(request,{overrides:{requestTimeout:analysisQueryTimeoutMs(filters.source)}});
 request.input('From',sql.VarChar(10),filters.fromDate).input('To',sql.VarChar(10),new Date(Date.parse(filters.toDate)+86400000).toISOString().slice(0,10));
 const predicates=['[OrderDate]>=CONVERT(date,@From,23)','[OrderDate]<CONVERT(date,@To,23)'];
 for(const [key,column] of Object.entries({broker:'Broker',market:'Market Name',side:'Direction',currency:'Currency Code',system:'Internal System'})){
  const value=filters[key as keyof ClientAnalysisFilters];if(value){request.input(key,sql.NVarChar(200),value);predicates.push(`[${column}]=@${key}`);}
 }
 if(filters.brokerGroup){const raw=await brokerCodesForGroup(filters.brokerGroup);const codes=[...new Set(raw.flatMap(code=>[code,normalizeBrokerLabel(code)]))];if(!codes.length)throw badRequest('Choose a valid broker group.');request.input('BrokerGroupCodes',sql.NVarChar(sql.MAX),JSON.stringify(codes));predicates.push('[Broker] IN (SELECT value FROM OPENJSON(@BrokerGroupCodes))');}
 if(filters.security){request.input('Security',sql.NVarChar(410),`%${filters.security.replace(/[~%_[]/g,'~$&')}%`);predicates.push("[Bloomberg] LIKE @Security ESCAPE '~'");}
 if(filters.nin){request.input('NIN',sql.NVarChar(200),filters.nin);predicates.push('[NIN]=@NIN');}
 if(filters.minUsd){request.input('MinUsd',sql.Decimal(28,6),Number(filters.minUsd));predicates.push('[Total Amount USD]>=@MinUsd');}
 // The view has no AccountsBrokerID; conservatively exclude Saudi flow for non-Saudi sessions.
 if(!saudi)predicates.push("UPPER(LTRIM(RTRIM([Market Name]))) NOT IN ('KSA','SAUDI','SAUDI ARABIA','TADAWUL','14') AND UPPER([Market Name]) NOT LIKE '%SAUDI%'");
 const result=await request.query<Record<string,unknown>>(`SELECT TOP (${CLIENT_ANALYSIS_LIMIT+1})
 etClient.clientName, [OrderDate] AS orderDate,[Broker] AS broker,[Bloomberg] AS bloomberg,[Direction] AS direction,
 CONVERT(nvarchar(200),[NIN]) AS nin,[Market Name] AS market,[Currency Code] AS currency,[DollarRate] AS dollarRate,
 [Internal System] AS system,[Total Amount Local Currency] AS localAmount,[Total Amount USD] AS usdAmount,[quantity] AS quantity
 FROM ${source}
 ${clientIdentityApply('CONVERT(nvarchar(200),[NIN])',"CASE [Market Name] WHEN 'EGX' THEN 1 WHEN 'ADX' THEN 3 WHEN 'DFM' THEN 4 WHEN 'KWT' THEN 7 WHEN 'NASDAQ' THEN 9 WHEN 'MSM' THEN 10 WHEN 'OMAN' THEN 10 WHEN 'QSE' THEN 11 WHEN 'KSA' THEN 14 WHEN 'GDR' THEN 2 WHEN 'NILE' THEN 18 ELSE TRY_CONVERT(int,[Market Name]) END",quoteIdentityDatabase(ordersDatabase()))} WHERE ${predicates.join(' AND ')}
 ORDER BY [OrderDate] DESC,[Broker],[NIN],[Bloomberg],[Direction],[Market Name],[Currency Code],[Internal System],[DollarRate],[Total Amount Local Currency],[Total Amount USD],[quantity];`);
 if(result.recordset.length>CLIENT_ANALYSIS_LIMIT)throw new AppError(422,`More than ${CLIENT_ANALYSIS_LIMIT.toLocaleString()} matching analysis records. Narrow the date range or filters before viewing or exporting.`);
 const text=(value:unknown)=>value==null?'':String(value).trim();
 const numeric=(value:unknown)=>{const result=Number(value);if(value==null||!Number.isFinite(result))throw new AppError(503,'The analysis view returned an invalid quantity or local amount.');return result;};
 return result.recordset.map(row=>{
  const direction=text(row.direction).toLowerCase();if(direction!=='buy'&&direction!=='sell')throw new AppError(503,'The analysis view returned an unsupported direction. Expected Buy or Sell.');
  const date=row.orderDate instanceof Date?row.orderDate:new Date(text(row.orderDate));if(!Number.isFinite(date.getTime()))throw new AppError(503,'The analysis view returned an invalid order date.');
  return {clientName:row.clientName==null?null:text(row.clientName),orderDate:date.toISOString().slice(0,10),broker:text(row.broker),bloomberg:text(row.bloomberg),direction:direction==='buy'?'Buy':'Sell',nin:text(row.nin),market:text(row.market),currency:text(row.currency),dollarRate:row.dollarRate==null?null:numeric(row.dollarRate),system:text(row.system),localAmount:numeric(row.localAmount),usdAmount:row.usdAmount==null?null:numeric(row.usdAmount),quantity:numeric(row.quantity)};
 });
}
