import sql from 'mssql';
import {getSqlPool,ordersDatabase,ordersUseSqlServer} from './sqlServer';
import {AppError} from '../lib/errors';
export function apiReportingDay(now=new Date()) {const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const part=(type:string)=>parts.find(p=>p.type===type)!.value;return `${part('year')}-${part('month')}-${part('day')}`;}
export async function findCurrentApiOrders(ids:number[],excludeSaudi:boolean){
 if(!ordersUseSqlServer())throw new AppError(503,'Live SQL order access is required to verify API data scope.');
 const result=new Set<number>();const pool=await getSqlPool(ordersDatabase());
 for(let offset=0;offset<ids.length;offset+=1000){const chunk=ids.slice(offset,offset+1000),request=pool.request().input('Day',sql.VarChar(10),apiReportingDay());chunk.forEach((id,i)=>request.input(`Id${i}`,sql.Int,id));
  const response=await request.query<{id:number}>(`SELECT o.OrderID AS id FROM DMA.Orders o JOIN DMA.Securities s ON s.SecurityID=o.SecurityID JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1 WHERE o.OrderID IN (${chunk.map((_id,i)=>`@Id${i}`).join(',')}) AND o.OrderDateTime>=CONVERT(date,@Day,23) AND o.OrderDateTime<DATEADD(day,1,CONVERT(date,@Day,23)) ${excludeSaudi?'AND s.MarketID<>14':''}`);
  response.recordset.forEach(row=>result.add(Number(row.id)));
 }
 return result;
}
