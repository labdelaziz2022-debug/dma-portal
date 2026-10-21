import fs from 'node:fs/promises';
import sql from 'mssql';
import {getSqlPool,ordersDatabase} from './sqlServer';
import {findPerformanceFacts} from './performanceRepository';
import {markets} from '../mockData/reference';
import {currencyRatesView} from './analysisRepository';
export interface MarketMetricRange {marketId:number;fromUtc:string;toUtc:string}
export interface MarketMetric {marketId:number;value:number|null;reason?:string;samples?:number}
export type MetricKind='orders'|'amount'|'latency';
const quote=(name:string)=>{if(!/^[A-Za-z0-9_]+$/.test(name))throw Error('Invalid reporting database name');return `[${name}]`;};
export function usdValue(local:number,currency:string,rates:Record<string,unknown>):number|null {
  if(!Number.isFinite(local))return null;
  if(local===0)return 0;
  if(currency==='USD')return local;
  const rate=rates[currency];
  return typeof rate==='number'&&Number.isFinite(rate)&&rate>0?local/rate:null;
}
export async function approvedRates():Promise<Record<string,unknown>> {
  const file=process.env.MARKET_USD_RATES_FILE;
  if(!file){
    const pool=await getSqlPool(ordersDatabase());
    const result=await pool.request().query<{currency:string;rate:number|string;rateCount:number}>(`SELECT shortnamee AS currency, MIN(CONVERT(decimal(28,12),DollarRate)) AS rate, COUNT_BIG(*) AS rateCount FROM ${currencyRatesView()} GROUP BY shortnamee;`);
    return Object.fromEntries(result.recordset.filter(row=>typeof row.currency==='string'&&row.currency.trim()&&Number(row.rateCount)===1&&Number.isFinite(Number(row.rate))&&Number(row.rate)>0).map(row=>[row.currency.trim().toUpperCase(),Number(row.rate)]));
  }
  try{
    const stat=await fs.stat(file);if(stat.size>16384)return {};
    const input=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,'')) as {asOfUtc?:string;rates?:Record<string,unknown>};
    if(typeof input.asOfUtc!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(input.asOfUtc))return {};
    const age=Date.now()-Date.parse(input.asOfUtc);
    return Number.isFinite(age)&&age>=-300000&&age<=48*3600000&&input.rates&&typeof input.rates==='object'?input.rates:{};
  }catch{return {};}
}
export function averageMarketLatency(facts:{marketId?:number;timestampUtc:string;marketRoundTrip:number;marketRoundTripValid?:boolean}[],ranges:MarketMetricRange[],truncated:boolean):MarketMetric[]{
  return ranges.map(range=>{
    if(truncated)return {marketId:range.marketId,value:null,reason:'Latency sample limit reached'};
    const from=Date.parse(range.fromUtc),to=Date.parse(range.toUtc);
    const valid=facts.filter(f=>f.marketId===range.marketId&&Date.parse(f.timestampUtc)>=from&&Date.parse(f.timestampUtc)<to&&f.marketRoundTripValid!==false&&Number.isFinite(f.marketRoundTrip)&&f.marketRoundTrip>=0);
    return {marketId:range.marketId,value:valid.length?valid.reduce((sum,f)=>sum+f.marketRoundTrip,0)/valid.length:null,samples:valid.length,reason:valid.length?undefined:'No matched market responses today'};
  });
}
export async function readMarketMetrics(kind:MetricKind,ranges:MarketMetricRange[]):Promise<MarketMetric[]> {
  if(!ranges.length)return [];
  if(kind==='latency'){
    const from=new Date(Math.min(...ranges.map(r=>Date.parse(r.fromUtc)))),to=new Date(Math.max(...ranges.map(r=>Date.parse(r.toUtc))));
    const result=await findPerformanceFacts('today',from,to);
    return averageMarketLatency(result.facts,ranges,result.truncated);
  }
  const pool=await getSqlPool(ordersDatabase()),request=pool.request(),reference=quote(ordersDatabase());
  const rows=ranges.map((range,i)=>{
    request.input(`Market${i}`,sql.Int,range.marketId).input(`From${i}`,sql.VarChar(33),range.fromUtc).input(`To${i}`,sql.VarChar(33),range.toUtc);
    return `SELECT @Market${i} AS MarketID, CONVERT(datetime2,@From${i},127) AS FromUtc, CONVERT(datetime2,@To${i},127) AS ToUtc`;
  }).join(' UNION ALL ');
  const amount=kind==='amount';
  const result=await request.query<{marketId:number;value:number|string}>(`
    WITH Ranges AS (${rows}), Facts AS (
      SELECT s.MarketID, ${amount?'SUM(CONVERT(decimal(38,6),e.LastShares)*CONVERT(decimal(38,10),e.Price))':'COUNT_BIG(*)'} AS Value
      FROM ${amount?'dma.Executions e INNER JOIN dma.Orders o ON o.OrderID=e.OrderID':'dma.Orders o'}
      INNER JOIN ${reference}.dma.Securities s ON s.SecurityID=o.SecurityID
      INNER JOIN Ranges r ON r.MarketID=s.MarketID
      WHERE ${amount?'e.OperationDate':'o.OrderDateTime'} >= r.FromUtc AND ${amount?'e.OperationDate':'o.OrderDateTime'} < r.ToUtc
      ${amount?'AND ISNULL(e.LastShares,0)>0':''}
      GROUP BY s.MarketID
    )
    SELECT r.MarketID AS marketId, ISNULL(f.Value,0) AS value
    FROM Ranges r INNER JOIN ${reference}.dma.Markets m ON m.MarketID=r.MarketID AND m.IsDMAEnabled=1
    LEFT JOIN Facts f ON f.MarketID=r.MarketID
  `);
  const rates=amount?await approvedRates():{};
  return result.recordset.map(row=>{
    const local=Number(row.value),currency=markets.find(m=>m.marketId===Number(row.marketId))?.currencyCode;
    const value=amount?(currency?usdValue(local,currency,rates):null):(Number.isFinite(local)?local:null);
    return {marketId:Number(row.marketId),value,reason:value===null?'USD conversion rate missing or invalid; check the SQL currency view or configured rates file':undefined};
  });
}
