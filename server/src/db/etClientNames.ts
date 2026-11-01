import {createHash} from 'crypto';
import sql from 'mssql';
import {getSqlPool,ordersDatabase,ordersUseSqlServer} from './sqlServer';
import {etDatabase,quoteIdentityDatabase,clientIdentityApply} from './etIdentitySql';
import {cache,REFERENCE_TTL_MS} from '../lib/cache';
/** For already-authorized live order IDs. Never infer a ClientID from the account string itself. */
export async function loadClientNamesForOrders(ids:number[],excludeSaudi:boolean){
 if(!ids.length||!ordersUseSqlServer())return new Map<number,string>();
 const key=createHash('sha256').update(JSON.stringify([ids,excludeSaudi,etDatabase()])).digest('hex');
 const rows=await cache.getOrSet(`et-order-names:${key}`,REFERENCE_TTL_MS,async()=>{
  const pool=await getSqlPool(ordersDatabase());const result=await pool.request().input('Ids',sql.NVarChar(sql.MAX),JSON.stringify(ids)).query<{id:number;clientName:string|null}>(`SELECT o.OrderID AS id,etClient.clientName FROM DMA.Orders o JOIN DMA.Securities s ON s.SecurityID=o.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1
  ${clientIdentityApply('o.RequestAccountCode','s.MarketID',quoteIdentityDatabase(ordersDatabase()))}
  WHERE o.OrderID IN(SELECT TRY_CONVERT(bigint,value) FROM OPENJSON(@Ids)) ${excludeSaudi?'AND s.MarketID<>14':''}`);return result.recordset;
 });return new Map(rows.filter(row=>row.clientName).map(row=>[Number(row.id),row.clientName!]));
}
/** Both nonempty ATDL codes must resolve to the same unique AccountID in a verified market. */
export async function loadAccountPairClientNames(rows:{accessCode:string;tradingCode:string;market:string}[],marketMap:Record<string,number>){
 const inputs=rows.flatMap((row,index)=>{const market=marketMap[row.market.toUpperCase()];return market&&row.accessCode&&row.tradingCode?[{index,market,first:row.accessCode,second:row.tradingCode}]:[];});
 if(!inputs.length||!ordersUseSqlServer())return new Map<number,string>();
 const key=createHash('sha256').update(JSON.stringify([inputs,etDatabase()])).digest('hex');
 const found=await cache.getOrSet(`et-pair-names:${key}`,REFERENCE_TTL_MS,async()=>{
  const pool=await getSqlPool(ordersDatabase());const result=await pool.request().input('Pairs',sql.NVarChar(sql.MAX),JSON.stringify(inputs)).query<{index:number;clientName:string|null}>(`SELECT input.[index],names.clientName FROM OPENJSON(@Pairs) WITH([index] int,market int,first nvarchar(200),second nvarchar(200)) input
  OUTER APPLY(SELECT COUNT(DISTINCT ac.AccountID) AS clients,COUNT(DISTINCT ac.Value) AS codes,MIN(ac.AccountID) AS clientId FROM DMA.AccountCodes ac
    WHERE (ac.Value=input.first COLLATE DATABASE_DEFAULT OR ac.Value=input.second COLLATE DATABASE_DEFAULT) AND (ac.MarketID=input.market OR ac.MarketID IS NULL)) matches
  OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END clientName FROM ${etDatabase()}.dbo.ETclients WHERE ClientID=matches.clientId) names
  WHERE matches.clients=1 AND matches.codes=CASE WHEN input.first COLLATE DATABASE_DEFAULT=input.second COLLATE DATABASE_DEFAULT THEN 1 ELSE 2 END;`);return result.recordset;
 });return new Map(found.filter(row=>row.clientName).map(row=>[Number(row.index),row.clientName!]));
}
