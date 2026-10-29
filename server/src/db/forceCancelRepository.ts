import sql from 'mssql';
import { getSqlPool, ordersDatabase, ordersUseSqlServer } from './sqlServer';
import { AppError, badRequest } from '../lib/errors';
import { markets } from '../mockData/reference';

export const FORCE_CANCEL_MAX_ORDERS=5000;
export function forceCancelId(value:unknown):number {
  if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1||Number(value)>2147483647)throw badRequest('Choose a valid broker and market.');
  return Number(value);
}
export interface ForceCancelOrder {
  orderID:number;marketId:number;securityId:string;price:string;quantity:string;executedQuantity:string;
  orderStatus:string;fixStatus:string;side:string;account:string;orderDateTime:unknown;broker:string;
  rejectReason:string|null;sedol:string;isin:string;exchangeSymbol:string;bloomberg:string;newOrderFIXMessage:string|null;
}
function requireSql(){if(!ordersUseSqlServer())throw new AppError(503,'Force-cancel preparation requires the live DMA SQL connection.');}
export async function forceCancelReference(excludeSaudi:boolean){
  requireSql();const pool=await getSqlPool(ordersDatabase());
  const result=await pool.request().query(`SELECT B2BBrokerID AS id,Code AS code FROM DMA.B2BBrokers ORDER BY Code,B2BBrokerID;
    SELECT MarketID AS id FROM DMA.Markets WHERE IsDMAEnabled=1 ${excludeSaudi?'AND MarketID<>14':''} ORDER BY MarketID;`);
  const sets=result.recordsets as unknown as {id:number;code?:string}[][];
  return{brokers:sets[0],markets:sets[1].map(row=>({...row,name:markets.find(m=>m.marketId===Number(row.id))?.name??`Market ${row.id}`}))};
}
export async function findForceCancelOrders(brokerId:number,marketId:number,excludeSaudi:boolean):Promise<ForceCancelOrder[]>{
  requireSql();if(excludeSaudi&&marketId===14)throw new AppError(403,'This market is outside your order scope.');
  const pool=await getSqlPool(ordersDatabase());
  const result=await pool.request().input('Broker',sql.Int,brokerId).input('Market',sql.Int,marketId).input('Limit',sql.Int,FORCE_CANCEL_MAX_ORDERS+1).query<ForceCancelOrder>(`
    SELECT TOP (@Limit) CONVERT(varchar(30),o.OrderID) AS orderID,s.MarketID AS marketId,
      CONVERT(varchar(30),s.SecurityID) AS securityId,CONVERT(varchar(80),o.Price) AS price,
      CONVERT(varchar(80),o.Quantity) AS quantity,CONVERT(varchar(80),ISNULL(ex.executedQuantity,0)) AS executedQuantity,
      os.NameE AS orderStatus,f.NameE AS fixStatus,side.NameE AS side,o.RequestAccountCode AS account,
      o.OrderDateTime AS orderDateTime,b.Code AS broker,o.RejectReason AS rejectReason,
      codes.sedol,codes.isin,codes.exchangeSymbol,codes.bloomberg,o.NewOrderFIXMessage AS newOrderFIXMessage
    FROM dma.Orders o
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
    ) codes
    WHERE o.B2BBrokerID=@Broker AND s.MarketID=@Market AND os.NameE=N'Active'
      AND ISNULL(ex.executedQuantity,0)<>o.Quantity ${excludeSaudi?'AND s.MarketID<>14':''}
    ORDER BY s.MarketID,o.OrderID DESC;
  `);
  if(result.recordset.length>FORCE_CANCEL_MAX_ORDERS)throw new AppError(422,`More than ${FORCE_CANCEL_MAX_ORDERS} eligible orders match. No partial payload was generated; a larger-batch workflow is required.`);
  const seen=new Set<number>();
  return result.recordset.map(row=>{
    const id=Number(row.orderID);
    if(!/^\d+$/.test(String(row.orderID))||!Number.isSafeInteger(id)||id<1||seen.has(id))throw new AppError(422,'Order identifiers are ambiguous or cannot be represented safely. No payload was generated.');
    seen.add(id);return{...row,orderID:id};
  });
}
