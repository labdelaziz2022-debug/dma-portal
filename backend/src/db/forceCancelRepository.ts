import {assertForceCancelBroker,FORCE_CANCEL_EXCLUDED_BROKER_ID} from '../lib/forceCancelPolicy';
import sql from 'mssql';
import { getSqlPool, ordersDatabase, ordersUseSqlServer } from './sqlServer';
import { AppError, badRequest } from '../lib/errors';
import { markets } from '../mockData/reference';

export const FORCE_CANCEL_MAX_ORDERS=5000;
export function forceCancelId(value:unknown):number {
  if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1||Number(value)>2147483647)throw badRequest('Choose a valid hub, broker or market.');
  return Number(value);
}
export interface ForceCancelOrder {
  orderID:number;brokerId?:number;marketId:number;securityId:string;price:string;quantity:string;executedQuantity:string;
  orderStatus:string;fixStatus:string;side:string;account:string;orderDateTime:unknown;broker:string;
  rejectReason:string|null;sedol:string;isin:string;exchangeSymbol:string;bloomberg:string;newOrderFIXMessage:string|null;
}
function requireSql(){if(!ordersUseSqlServer())throw new AppError(503,'Force-cancel preparation requires the live DMA SQL connection.');}
/** Explicit all is allowed; omitted/empty required selectors never widen a request. */
export function forceCancelSelection(value:unknown):number|null {return value==='all'?null:forceCancelId(value);}
const eligibleFrom=`    FROM dma.Orders o
    JOIN DMA.Securities s ON s.SecurityID=o.SecurityID
    JOIN DMA.Markets m ON m.MarketID=s.MarketID AND m.IsDMAEnabled=1
    JOIN DMA.B2BBrokers b ON b.B2BBrokerID=o.B2BBrokerID
    JOIN DMA._OrderStatus os ON os._OrderStatusID=o.OrderStatusID
    JOIN DMA._FIXStatus f ON f._FIXStatusID=o.FIXStatusID
    JOIN DMA._OrderSide side ON side._OrderSideID=o.OrderSideID
    OUTER APPLY (SELECT SUM(e.LastShares) AS executedQuantity FROM dma.Executions e WHERE e.OrderID=o.OrderID) ex
    CROSS APPLY (
      SELECT MAX(CASE WHEN sc.SecurityCodeTypeID=2 THEN sc.Value END) AS sedol,
        MAX(CASE WHEN sc.SecurityCodeTypeID=4 THEN sc.Value END) AS isin,
        MAX(CASE WHEN sc.SecurityCodeTypeID=8 THEN sc.Value END) AS exchangeSymbol,
        MAX(CASE WHEN sc.SecurityCodeTypeID=10 THEN sc.Value END) AS bloomberg
      FROM DMA.SecurityCodes sc WHERE sc.SecurityID=o.SecurityID AND sc.SecurityCodeTypeID IN (2,4,8,10)
      GROUP BY sc.SecurityID HAVING COUNT(DISTINCT sc.SecurityCodeTypeID)=4
    ) codes`;
function eligibleWhere(excludeSaudi:boolean,activeOnly:boolean){return `o.B2BBrokerID<>@ExcludedBroker ${activeOnly?"AND os.NameE=N'Active' AND ISNULL(ex.executedQuantity,0)<>o.Quantity":''} ${excludeSaudi?'AND s.MarketID<>14':''}`;}
export async function forceCancelReference(excludeSaudi:boolean,activeOnly=true,allowed?:number[]){
  requireSql();const pool=await getSqlPool(ordersDatabase());
  const result=await pool.request().input('ExcludedBroker',sql.Int,FORCE_CANCEL_EXCLUDED_BROKER_ID).query<{hubId:number|null;hub:string;brokerId:number;broker:string;marketId:number;securityId:string;bloomberg:string;orderCount:number}>(`
    SELECT TOP (50001) b.B2BHubID AS hubId,COALESCE(h.Name,N'Unassigned hub') AS hub,
      b.B2BBrokerID AS brokerId,b.Code AS broker,s.MarketID AS marketId,CONVERT(varchar(30),s.SecurityID) AS securityId,codes.bloomberg,COUNT_BIG(*) AS orderCount
    ${eligibleFrom}
    LEFT JOIN DMA.B2BHubs h ON h.B2BHubID=b.B2BHubID
    WHERE ${eligibleWhere(excludeSaudi,activeOnly)}
    GROUP BY b.B2BHubID,h.Name,b.B2BBrokerID,b.Code,s.MarketID,s.SecurityID,codes.bloomberg
    ORDER BY h.Name,b.Code,s.MarketID;
  `);
  if(result.recordset.length>50000)throw new AppError(422,'Too many available cancellation filter combinations. No partial options were returned.');
  const availability=result.recordset.filter(row=>(!allowed||allowed.includes(Number(row.marketId)))&&Number(row.brokerId)!==FORCE_CANCEL_EXCLUDED_BROKER_ID).map(row=>({...row,hubId:row.hubId==null?null:Number(row.hubId),brokerId:Number(row.brokerId),marketId:Number(row.marketId),orderCount:Number(row.orderCount)}));
  if(availability.some(row=>!Number.isSafeInteger(row.orderCount)||row.orderCount<1))throw new AppError(503,'Cancellation filter counts could not be represented safely.');
  return{availability,
    hubs:[...new Map(availability.filter(row=>row.hubId!==null).map(row=>[row.hubId,{id:row.hubId!,name:row.hub}])).values()],
    brokers:[...new Map(availability.map(row=>[row.brokerId,{id:row.brokerId,code:row.broker}])).values()],
    markets:[...new Map(availability.map(row=>[row.marketId,{id:row.marketId,name:markets.find(m=>m.marketId===row.marketId)?.name??`Market ${row.marketId}`}])).values()]};
}
export async function findForceCancelOrders(brokerId:number|null,marketId:number|null,excludeSaudi:boolean,hubId:number|null=null,orderId:number|null=null,securityId:number|null=null,orderIds:number[]|null=null,activeOnly=true):Promise<ForceCancelOrder[]>{
  assertForceCancelBroker(brokerId);requireSql();if(excludeSaudi&&marketId===14)throw new AppError(403,'This market is outside your order scope.');
  const pool=await getSqlPool(ordersDatabase());
  const request=pool.request().input('ExcludedBroker',sql.Int,FORCE_CANCEL_EXCLUDED_BROKER_ID).input('Security',sql.Int,securityId).input('OrderID',sql.BigInt,orderId).input('Broker',sql.Int,brokerId).input('Market',sql.Int,marketId).input('Hub',sql.Int,hubId).input('Limit',sql.Int,FORCE_CANCEL_MAX_ORDERS+1);
  orderIds?.forEach((id,index)=>request.input(`SelectedOrder${index}`,sql.BigInt,id));
  const selectedPredicate=orderIds?.length?`o.OrderID IN (${orderIds.map((_,index)=>`@SelectedOrder${index}`).join(',')})`:'1=1';
  const result=await request.query<ForceCancelOrder>(`
    SELECT TOP (@Limit) CONVERT(varchar(30),o.OrderID) AS orderID,o.B2BBrokerID AS brokerId,s.MarketID AS marketId,
      CONVERT(varchar(30),s.SecurityID) AS securityId,CONVERT(varchar(80),o.Price) AS price,
      CONVERT(varchar(80),o.Quantity) AS quantity,CONVERT(varchar(80),ISNULL(ex.executedQuantity,0)) AS executedQuantity,
      os.NameE AS orderStatus,f.NameE AS fixStatus,side.NameE AS side,o.RequestAccountCode AS account,
      o.OrderDateTime AS orderDateTime,b.Code AS broker,o.RejectReason AS rejectReason,
      codes.sedol,codes.isin,codes.exchangeSymbol,codes.bloomberg,o.NewOrderFIXMessage AS newOrderFIXMessage
    ${eligibleFrom}
    WHERE (@Broker IS NULL OR o.B2BBrokerID=@Broker) AND (@Market IS NULL OR s.MarketID=@Market)
      AND (@Hub IS NULL OR b.B2BHubID=@Hub) AND (@OrderID IS NULL OR o.OrderID=@OrderID) AND (${selectedPredicate}) AND (@Security IS NULL OR s.SecurityID=@Security) AND ${eligibleWhere(excludeSaudi,activeOnly)}
    ORDER BY s.MarketID,o.OrderID DESC;
  `);
  if(result.recordset.length>FORCE_CANCEL_MAX_ORDERS)throw new AppError(422,`More than ${FORCE_CANCEL_MAX_ORDERS} eligible orders match. No partial payload was generated; a larger-batch workflow is required.`);
  const seen=new Set<number>();
  return result.recordset.filter(row=>Number(row.brokerId)!==FORCE_CANCEL_EXCLUDED_BROKER_ID).map(row=>{
    const id=Number(row.orderID);
    if(!/^\d+$/.test(String(row.orderID))||!Number.isSafeInteger(id)||id<1||seen.has(id))throw new AppError(422,'Order identifiers are ambiguous or cannot be represented safely. No payload was generated.');
    seen.add(id);return{...row,orderID:id};
  });
}
