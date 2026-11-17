import sql from 'mssql';
import {getSqlPool,ordersDatabase,ordersUseSqlServer} from './sqlServer';
import {AppError} from '../lib/errors';
export function apiReportingDay(now=new Date()) {const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const part=(type:string)=>parts.find(p=>p.type===type)!.value;return `${part('year')}-${part('month')}-${part('day')}`;}
// Pre-order rejections have no usable OrderID. Verify their security instead;
// an unknown market must not bypass the restricted-market boundary.
export async function findVisibleApiSecurities(isins:string[]){
 if(!isins.length)return new Set<string>();
 if(!ordersUseSqlServer())throw new AppError(503,'Live SQL security access is required to verify API data scope.');
 const visible=new Set<string>(),pool=await getSqlPool(ordersDatabase());
 for(let offset=0;offset<isins.length;offset+=1000){const chunk=isins.slice(offset,offset+1000),request=pool.request();chunk.forEach((isin,i)=>request.input(`Isin${i}`,sql.NVarChar(100),isin));
  const response=await request.query<{isin:string}>(`SELECT sc.Value AS isin FROM DMA.SecurityCodes sc JOIN DMA.Securities s ON s.SecurityID=sc.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID WHERE sc.SecurityCodeTypeID=4 AND sc.Value IN (${chunk.map((_isin,i)=>`@Isin${i}`).join(',')}) GROUP BY sc.Value HAVING MIN(CASE WHEN s.MarketID<>14 AND m.IsDMAEnabled=1 THEN 1 ELSE 0 END)=1`);
  response.recordset.forEach(row=>visible.add(row.isin));
 }
 return visible;
}
export async function findCurrentApiOrders(ids:number[],excludeSaudi:boolean){
 if(!ordersUseSqlServer())throw new AppError(503,'Live SQL order access is required to verify API data scope.');
 const result=new Set<number>();const pool=await getSqlPool(ordersDatabase());
 for(let offset=0;offset<ids.length;offset+=1000){const chunk=ids.slice(offset,offset+1000),request=pool.request().input('Day',sql.VarChar(10),apiReportingDay());chunk.forEach((id,i)=>request.input(`Id${i}`,sql.Int,id));
  const response=await request.query<{id:number}>(`SELECT o.OrderID AS id FROM DMA.Orders o JOIN DMA.Securities s ON s.SecurityID=o.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1 WHERE o.OrderID IN (${chunk.map((_id,i)=>`@Id${i}`).join(',')}) AND o.OrderDateTime>=CONVERT(date,@Day,23) AND o.OrderDateTime<DATEADD(day,1,CONVERT(date,@Day,23)) ${excludeSaudi?'AND s.MarketID<>14':''}`);
  response.recordset.forEach(row=>result.add(Number(row.id)));
 }
 return result;
}

/** Resolve only unambiguous DMA securities; never infer a market from an ISIN prefix. */
export async function findApiSecurityIdentities(isins:string[],excludeSaudi:boolean){
 const result=new Map<string,{securityId:number;marketId:number;bloombergCode:string|null}>();
 if(!isins.length||!ordersUseSqlServer())return result;
 const pool=await getSqlPool(ordersDatabase());
 for(let offset=0;offset<isins.length;offset+=1000){
  const chunk=isins.slice(offset,offset+1000),request=pool.request();chunk.forEach((isin,i)=>request.input(`Isin${i}`,sql.NVarChar(100),isin));
  const response=await request.query<{isin:string;securityId:number;marketId:number;bloombergCode:string|null}>(`
   SELECT sc.Value AS isin,MIN(s.SecurityID) AS securityId,MIN(s.MarketID) AS marketId,
    CASE WHEN COUNT(DISTINCT NULLIF(LTRIM(RTRIM(bb.Value)),''))=1 THEN MIN(NULLIF(LTRIM(RTRIM(bb.Value)),'')) END AS bloombergCode
   FROM DMA.SecurityCodes sc JOIN DMA.Securities s ON s.SecurityID=sc.SecurityID
   JOIN DMA.Markets m ON m.MarketID=s.MarketID
   LEFT JOIN DMA.SecurityCodes bb ON bb.SecurityID=s.SecurityID AND bb.SecurityCodeTypeID=10
   WHERE sc.SecurityCodeTypeID=4 AND sc.Value IN (${chunk.map((_isin,i)=>`@Isin${i}`).join(',')})
   GROUP BY sc.Value HAVING COUNT(DISTINCT s.SecurityID)=1
    AND MIN(CASE WHEN m.IsDMAEnabled=1 ${excludeSaudi?'AND s.MarketID<>14':''} THEN 1 ELSE 0 END)=1`);
  for(const row of response.recordset)result.set(row.isin,{securityId:Number(row.securityId),marketId:Number(row.marketId),bloombergCode:row.bloombergCode});
 }
 return result;
}
