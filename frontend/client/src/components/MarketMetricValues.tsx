import {metricText} from '../lib/marketMetrics';
export interface MetricSnapshot {data:{marketId:number;value:number|null;reason?:string}[];lastUpdatedUtc:string}
export function MarketMetricValues({marketId,snapshots}:{marketId:number;snapshots:Record<'latency'|'orders'|'amount',{data?:MetricSnapshot;isError:boolean;isPending:boolean}>}) {
  const labels={latency:'Avg latency',orders:'Orders today',amount:'Amount (USD)'};
  return <dl className="market-metric-values">{(['latency','orders','amount'] as const).map(kind=>{
    const query=snapshots[kind],entry=query.data?.data.find(r=>r.marketId===marketId);
    const reason=query.isError?'Metric unavailable':query.isPending?'Loading':entry?.reason ?? (entry?'':'Not available in your scope');
    return <div key={kind}><dt>{labels[kind]}</dt><dd title={reason || (query.data?`Updated ${new Date(query.data.lastUpdatedUtc).toLocaleString()}`:'Unavailable')}>{query.isPending?'…':metricText(query.isError?null:entry?.value,kind)}</dd></div>;
  })}</dl>;
}
