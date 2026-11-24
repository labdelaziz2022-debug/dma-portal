const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
function page(available){
 const {AnalysisPage}=load('frontend/client/src/pages/AnalysisPage.tsx',{
 './AnalysisWorkspace.css':{},'react-router-dom':{Link:({to,children})=>React.createElement('a',{href:to},children)},
 '../components/BrokerGroupSelect':{BrokerGroupSelect:()=>React.createElement('label',null,'Broker group')},
 '../api/screens/analysis':{fetchAnalysis:()=>{}},
 '../lib/useScreenQuery':{STALE_TIME:{reporting:0},useScreenQuery:()=>({data:{lastUpdatedUtc:'2026-10-15T09:00:00Z',data:[{usdAvailable:available,overview:{activeBrokers:2},turnoverMatrixUsd:[{clientListGroup:'A',market:'ADX',currency:'USD',buyTurnover:30,sellTurnover:10,totalTurnover:40},{clientListGroup:'B',market:'EGX',currency:'USD',buyTurnover:20,sellTurnover:40,totalTurnover:60}],turnoverMatrixLocal:[{clientListGroup:'A',market:'ADX',currency:'AED',buyTurnover:110,sellTurnover:37,totalTurnover:147},{clientListGroup:'B',market:'EGX',currency:'EGP',buyTurnover:1000,sellTurnover:2000,totalTurnover:3000}],base:[],brokerGrouping:[]}]},refresh(){}})}
 });return render(React.createElement(AnalysisPage));
}
const html=page(true);assert(html.includes('Market concentration'));assert(html.includes('Top 3 share'));assert(html.includes('40.0%'));assert(html.includes('60.0%'));assert(html.includes('100.0%'));assert(html.includes('aria-controls="ta-filter-fields"'));assert(html.includes('Broker / client list'));assert(!html.includes('undefined'));
const unavailable=page(false);assert(unavailable.includes('USD totals and concentration are hidden'));assert(unavailable.includes('Cross-currency totals and shares are omitted'));assert(!unavailable.includes('60.0%'));assert(unavailable.includes('3,000'));assert(unavailable.includes('EGP'));
(async()=>{

 const router=load('backend/server/src/routes/analysis.ts',{
 '../db':{db:{}},'../middleware/requireScreen':{requireScreen:()=>()=>{}},
 '../lib/entitlements':{requireAuthenticatedUser:()=>({role:'admin',entitlements:{desks:['saudi']}}),describeScope:()=>({}),applySaudiWall:rows=>rows},
 '../lib/cache':{REPORTING_TTL_MS:0,cache:{getOrSet:(_key,_ttl,fn)=>fn()},TtlCache:{hashFilters:()=>''}},
 '../db/sqlServer':{tradeAnalysisUseSqlServer:()=>true},
 '../db/analysisRepository':{asTradeAnalysisDatabaseError:e=>e,findTradeAnalysisRows:async()=>[{broker:'A',rawB2BrokerCode:'A',b2bBrokerId:1,accountsBrokerId:1,accountsAdviserId:null,bloomberg:'TEST',securityId:1,direction:'Buy',marketName:'EGX',marketId:1,currencyCode:'EGP',totalAmountLocalCurrency:500,totalAmountUSD:999,dollarRate:1,quantity:20}]},
 '../db/marketMetricsRepository':{approvedRates:async()=>{throw new Error('Trade analysis must not read external FX rates');}},
 '../mockData/securities':{findSecurity:()=>undefined}
 }).analysisRouter;
 const layer=router.stack.find(layer=>layer.route?.path==='/analysis'),handler=layer.route.stack.at(-1).handle;
 async function request(query={}){let value;await handler({query},{json:body=>{value=body}},e=>{throw e});return value.data[0];}
 let result=await request();assert.equal(result.usdAvailable,true);assert.equal(result.overview.grandTotalUsd,999);assert.equal(result.base[0].totalAmountUSD,999);assert.equal(result.fxBasis,'sql-query');
 result=await request();assert.equal(result.usdAvailable,true);assert.equal(result.turnoverMatrixLocal[0].totalTurnover,500);assert.equal(result.overview.grandTotalUsd,999);
 result=await request({source:'historical',fromDate:'2026-01-01',toDate:'2026-06-30'});assert.equal(result.overview.grandTotalUsd,999);
 await assert.rejects(request({source:'historical',fromDate:'2024-01-01',toDate:'2026-06-30'}),/366 days/);
 console.log('Passed: advanced trade summaries, currency-safe local table, missing USD suppression, SQL-provided USD preservation and full local turnover retention.');
})().catch(e=>{console.error(e);process.exitCode=1});
