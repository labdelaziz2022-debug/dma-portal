const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
const schedules=require('../../backend/DmaPortal.Api/Config/market-schedules.json');
// Fixed exchange-day clock: EGX pre-open is exactly 15 minutes away.
function preview(open=false,failed=false,now=Date.parse('2026-10-19T06:15:00Z')){
 let stateIndex=0;const options=[];
 const component=load('frontend/client/src/components/MarketSchedulePanel.tsx',{
  react:{...React,useEffect:()=>{},useMemo:fn=>fn(),useState:initial=>{const index=stateIndex++;return [index===5?open:index===1?now:initial,()=>{}]}},
  '../api/client':{apiRequest:()=>{throw Error('SSR must not query network')}},
  '../api/screens/userSettings':{fetchUserSettings:()=>{},updateUserSettings:()=>{}},
  '../context/AuthContext':{useAuth:()=>({user:{id:'operator'}})},
  '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:()=>{}}),useQuery:config=>{
    options.push(config);const base={isPending:false,isFetching:false,isError:false,refetch:()=>Promise.resolve()};
    if(config.queryKey[0]==='market-schedules')return {...base,data:{data:schedules,canEdit:true,lastUpdatedUtc:new Date(now).toISOString()}};
    if(config.queryKey[0]==='market-card-preferences')return {...base,data:{data:[{autoRefresh:{}}]}};
    return {...base,isError:failed&&config.queryKey[2]==='amount',data:{data:schedules.map(s=>({marketId:s.marketId,value:config.queryKey[2]==='latency'?24:config.queryKey[2]==='orders'?324:1000})),lastUpdatedUtc:new Date(now).toISOString()}};
  }}
 });
 return {html:render(React.createElement(component.MarketSchedulePanel)),options};
}
const {html,options}=preview();
assert.equal((html.match(/Avg latency/g)||[]).length,8);assert.equal((html.match(/Amount \(USD\)/g)||[]).length,8);assert.equal((html.match(/Orders today/g)||[]).length,8);
assert(html.includes('/assets/market-landmarks.png'));assert(!html.includes('market-monogram'));
const metricGroups=html.match(/<dl class="market-metric-values">[\s\S]*?<\/dl>/g)||[];
assert.equal(metricGroups.length,8);
assert(metricGroups.every(group=>!group.includes('15m')),'Refresh intervals must not appear in metric values');
assert(html.includes('in 15m 00s'),'A valid 15-minute phase countdown must still be shown');
const queries=options.filter(o=>o.queryKey[0]==='market-card-metrics');assert.deepEqual(queries.map(q=>q.refetchInterval),[900000,60000,60000]);
assert(queries.every(q=>q.queryKey.includes('operator')));assert(queries.every(q=>JSON.parse(q.queryKey[3]).length===8));
assert(preview(true).html.includes('Market settings'));assert(preview(true).html.includes('Latency refresh'));assert(preview(true).html.includes('Edit phases'));
assert(preview(false,true).html.includes('title="Metric unavailable">—'));
const png=fs.readFileSync('frontend/client/public/assets/market-landmarks.png');assert.equal(png.readUInt32BE(16),1672);assert.equal(png.readUInt32BE(20),941);
console.log('Passed: eight right-side metric groups, exact artwork asset, one refresh control, default independent timers, scoped query keys, settings popover and hidden failed values.');
