import type { LatencyFact } from '../mockData/performance';

/** Rank the complete filtered set, never just the current raw-message page. */
export function performanceInvestigation(facts: readonly LatencyFact[]) {
  const valid = facts.filter(row => row.marketRoundTripValid !== false &&
    [row.totalRoundTrip, row.marketRoundTrip, row.systemRoundTrip].every(value => Number.isFinite(value) && value >= 0));
  const slowest = valid.reduce<LatencyFact[]>((top, row) => {
    top.push(row);
    top.sort((a,b) => b.totalRoundTrip-a.totalRoundTrip || b.timestampUtc.localeCompare(a.timestampUtc) || b.orderId-a.orderId);
    if(top.length>10)top.pop();
    return top;
  }, []);
  return {
    evaluatedSamples: facts.length,
    validSamples: valid.length,
    invalidSamples: facts.length-valid.length,
    slowestOrders: slowest.map(row => ({
      orderId:row.orderId,b2bClOrdId:row.b2bClOrdId,mktClOrdId:row.mktClOrdId,
      hubServiceCode:row.hubServiceCode,marketServiceCode:row.marketServiceCode,
      msgType:row.msgType,timestampUtc:row.timestampUtc,
      totalRoundTripMs:row.totalRoundTrip,marketRoundTripMs:row.marketRoundTrip,systemRoundTripMs:row.systemRoundTrip
    }))
  };
}
