const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./helpers/load-ts.cjs');
const React=require('../client/node_modules/react'),{renderToStaticMarkup:render}=require('../client/node_modules/react-dom/server');
const schedules=require('../backend/DmaPortal.Api/Config/market-schedules.json');
function preview(open=false,failed=false){
 let stateIndex=0;const options=[];
 const component=load('client/src/components/MarketSchedulePanel.tsx',{
  react:{...React,useEffect:()=>{},useMemo:fn=>fn(),useState:initial=>[stateIndex++===5?open:initial,()=>{}]},
  '../api/client':{apiRequest:()=>{throw Error('SSR must not query network')}},
  '../api/screens/userSettings':{fetchUserSettings:()=>{},updateUserSettings:()=>{}},
  '../context/AuthContext':{useAuth:()=>({user:{id:'operator'}})},
  '@tanstack/react-query':{useQueryClient:()=>({invalidateQueries:()=>{}}),useQuery:config=>{
    options.push(config);const base={isPending:false,isFetching:false,isError:false,refetch:()=>Promise.resolve()};
    if(config.queryKey[0]==='market-schedules')return {...base,data:{data:schedules,canEdit:true,lastUpdatedUtc:new Date().toISOString()}};
    if(config.queryKey[0]==='market-card-preferences')return {...base,data:{data:[{autoRefresh:{}}]}};
    return {...base,isError:failed&&config.queryKey[2]==='amount',data:{data:schedules.map(s=>({marketId:s.marketId,value:config.queryKey[2]==='latency'?24:config.queryKey[2]==='orders'?324:1000})),lastUpdatedUtc:new Date().toISOString()}};
  }}
 });
 return {html:render(React.createElement(component.MarketSchedulePanel)),options};
}
const {html,options}=preview();
assert.equal((html.match(/Avg latency/g)||[]).length,8);assert.equal((html.match(/Amount \(USD\)/g)||[]).length,8);assert.equal((html.match(/Orders today/g)||[]).length,8);
assert(html.includes('/assets/market-landmarks.png'));assert(!html.includes('market-monogram'));assert(!html.includes('15m'));
const queries=options.filter(o=>o.queryKey[0]==='market-card-metrics');assert.deepEqual(queries.map(q=>q.refetchInterval),[900000,60000,60000]);
assert(queries.every(q=>q.queryKey.includes('operator')));assert(queries.every(q=>JSON.parse(q.queryKey[3]).length===8));
assert(preview(true).html.includes('Market settings'));assert(preview(true).html.includes('Latency refresh'));assert(preview(true).html.includes('Edit phases'));
assert(preview(false,true).html.includes('title="Metric unavailable">—'));
const png=fs.readFileSync('client/public/assets/market-landmarks.png');assert.equal(png.readUInt32BE(16),1672);assert.equal(png.readUInt32BE(20),941);
console.log('Passed: eight right-side metric groups, exact artwork asset, one refresh control, default independent timers, scoped query keys, settings popover and hidden failed values.');
