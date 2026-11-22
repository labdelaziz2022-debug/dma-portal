const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {performanceInvestigation}=load('backend/server/src/lib/performanceInvestigation.ts');
const facts=Array.from({length:25},(_,i)=>({orderId:i,b2bClOrdId:`c${i}`,mktClOrdId:`m${i}`,msgType:'D',hubServiceCode:'HubA',marketServiceCode:'ADX',timestampUtc:'2026-10-15T09:00:00Z',totalRoundTrip:i+5,marketRoundTrip:i+2,systemRoundTrip:3}));
facts.push({...facts[0],totalRoundTrip:999,marketRoundTripValid:false},{...facts[0],systemRoundTrip:-1},{...facts[0],marketRoundTrip:NaN});
const before=JSON.stringify(facts),r=performanceInvestigation(facts);
assert.equal(r.evaluatedSamples,28);assert.equal(r.validSamples,25);assert.equal(r.invalidSamples,3);assert.equal(r.slowestOrders.length,10);assert.equal(r.slowestOrders[0].orderId,24);assert.equal(r.slowestOrders[9].orderId,15);assert.equal(JSON.stringify(facts),before);assert.equal(Object.hasOwn(r.slowestOrders[0],'marketSentUtc'),false);assert.equal(performanceInvestigation([]).slowestOrders.length,0);
const perf=load('backend/server/src/mockData/performance.ts');const series=perf.rttSeriesOverall(facts.slice(0,25));assert.equal(series.length,1);assert.equal(series[0].avgTotalRoundTripMs,17);assert.equal(series[0].avgMarketRoundTripMs,14);assert.equal(series[0].avgSystemRoundTripMs,3);
console.log('Passed: full-set top ten, invalid sample exclusion, stable input, no invented leg timestamps, and three-series matched RTT aggregation.');
