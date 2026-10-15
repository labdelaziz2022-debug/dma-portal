import {Router} from 'express';
import {requireScreen} from '../middleware/requireScreen';
import {canSeeSaudiIb12,requireAuthenticatedUser} from '../lib/entitlements';
import {badRequest} from '../lib/errors';
import {buildEnvelope} from '../lib/envelope';
import {cache} from '../lib/cache';
import {logOperationalError} from '../lib/logging';
import {ordersUseSqlServer} from '../db/sqlServer';
import {readMarketMetrics,type MarketMetricRange,type MetricKind} from '../db/marketMetricsRepository';
const ids=new Set([1,3,4,9,14,7,11,10]);
export function validatedMarketRanges(raw:unknown,saudi:boolean,now=Date.now()):MarketMetricRange[]{
  let input:unknown;try{input=JSON.parse(typeof raw==='string'?raw:'');}catch{throw badRequest('Invalid market ranges');}
  if(!Array.isArray(input)||input.length<1||input.length>8)throw badRequest('Request 1–8 markets');
  const seen=new Set<number>();
  return input.map((r:MarketMetricRange)=>{
    if(!r||!Number.isInteger(r.marketId)||!ids.has(r.marketId)||seen.has(r.marketId))throw badRequest('Invalid or duplicate market');
    seen.add(r.marketId);
    if(typeof r.fromUtc!=='string'||typeof r.toUtc!=='string')throw badRequest('Invalid market timestamps');
    const from=Date.parse(r.fromUtc),to=Date.parse(r.toUtc);
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>26*3600000||from<now-48*3600000||to>now+48*3600000)throw badRequest('Request a current market business day');
    return {marketId:r.marketId,fromUtc:new Date(from).toISOString(),toUtc:new Date(to).toISOString()};
  }).filter(r=>saudi||r.marketId!==14);
}
export const marketMetricsRouter=Router();
marketMetricsRouter.get('/market-metrics',requireScreen('overview'),async(req,res,next)=>{
  try{
    const user=requireAuthenticatedUser(req),kind=req.query.kind;
    if(kind!=='orders'&&kind!=='amount'&&kind!=='latency')throw badRequest('Invalid market metric');
    const ranges=validatedMarketRanges(req.query.ranges,canSeeSaudiIb12(user));
    if(!ordersUseSqlServer())return res.json(buildEnvelope({data:ranges.map(r=>({marketId:r.marketId,value:null,reason:'Live SQL reporting is not configured'})),appliedScope:{basis:'executed DMA trades',currency:'USD'}}));
    const key=`market-metrics:${user.userId}:${user.entitlements.desks.slice().sort().join(',')}:${kind}:${JSON.stringify(ranges)}`;
    const snapshot=await cache.getOrSet(key,kind==='latency'?60000:15000,async()=>({data:await readMarketMetrics(kind as MetricKind,ranges),asOf:new Date().toISOString()}));
    return res.json({...buildEnvelope({data:snapshot.data,appliedScope:{currency:'USD',amountBasis:'positive executed fills today',latencyBasis:'mean matched market round-trip milliseconds',businessDay:'exchange local day'}}),lastUpdatedUtc:snapshot.asOf});
  }catch(error){logOperationalError('market_metrics_failed',error);return next(error);}
});
