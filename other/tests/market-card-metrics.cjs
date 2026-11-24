const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
const express=require('../../backend/server/node_modules/express');
(async()=>{
 const captured=[];
 const pool={request(){return {input(){return this},async query(text){captured.push(text);if(text.includes('shortnamee AS currency'))return {recordset:[{currency:'EGP',rate:50,rateCount:1}]};return {recordset:[{marketId:1,value:500},{marketId:9,value:25}]}}}}};
 const repo=load('backend/server/src/db/marketMetricsRepository.ts',{'./sqlServer':{getSqlPool:async()=>pool,ordersDatabase:()=> 'DMA'},'./performanceRepository':{findPerformanceFacts:async()=>({facts:[],truncated:false})}});
 assert.equal(repo.usdValue(100,'EGP',{}),null);assert.equal(repo.usdValue(0,'EGP',{}),0);assert.equal(repo.usdValue(100,'USD',{}),100);assert.equal(repo.usdValue(100,'EGP',{EGP:50}),2);assert.equal(repo.usdValue(100,'EGP',{EGP:0}),null);
 const now=Date.now(),range={marketId:1,fromUtc:new Date(now-3600000).toISOString(),toUtc:new Date(now+3600000).toISOString()};
 const facts=[{marketId:1,timestampUtc:new Date(now).toISOString(),marketRoundTrip:10},{marketId:1,timestampUtc:new Date(now).toISOString(),marketRoundTrip:30},{marketId:1,timestampUtc:new Date(now).toISOString(),marketRoundTrip:-10},{marketId:9,timestampUtc:new Date(now).toISOString(),marketRoundTrip:999}];
 assert.equal(repo.averageMarketLatency(facts,[range],false)[0].value,20);assert.equal(repo.averageMarketLatency(facts,[range],true)[0].value,null);assert.equal(repo.averageMarketLatency([],[range],false)[0].value,null);
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'dma-fx-')),file=path.join(folder,'rates.json');process.env.MARKET_USD_RATES_FILE=file;
 try{
  await fs.writeFile(file,'\uFEFF'+JSON.stringify({asOfUtc:new Date().toISOString(),rates:{EGP:50}}));
  assert.equal((await repo.readMarketMetrics('amount',[range]))[0].value,10);
  assert(captured.at(-1).includes('e.OperationDate'));assert(captured.at(-1).includes('e.LastShares'));assert(!captured.at(-1).includes('DROP TABLE'));
  await fs.writeFile(file,JSON.stringify({asOfUtc:new Date(now-72*3600000).toISOString(),rates:{EGP:50}}));
  assert.equal((await repo.readMarketMetrics('amount',[range]))[0].value,null);
  assert.equal((await repo.readMarketMetrics('orders',[range]))[0].value,500);assert(captured.at(-1).includes('o.OrderDateTime'));
 }finally{delete process.env.MARKET_USD_RATES_FILE;await fs.rm(folder,{recursive:true,force:true});}
 assert.equal((await repo.readMarketMetrics('amount',[range]))[0].value,10,'Default rates come from the existing SQL currency view');
 assert.ok(captured.some(sql=>sql.includes('VW_BS_LatestCurrencyRates')));
 const calls=[];
 const routes=load('backend/server/src/routes/marketMetrics.ts',{'../db/marketMetricsRepository':{readMarketMetrics:async(kind,ranges)=>{calls.push({kind,ranges});return ranges.map(r=>({marketId:r.marketId,value:1}));}},'../db/sqlServer':{ordersUseSqlServer:()=>true}});
 assert.equal(routes.validatedMarketRanges(JSON.stringify([range,{...range,marketId:14}]),false).length,1);
 assert.throws(()=>routes.validatedMarketRanges(JSON.stringify([range,range]),true));
 assert.throws(()=>routes.validatedMarketRanges(JSON.stringify([{...range,fromUtc:{toString:'invalid'}}]),true));
 assert.throws(()=>routes.validatedMarketRanges(JSON.stringify([{...range,marketId:999}]),true));
 assert.throws(()=>routes.validatedMarketRanges(JSON.stringify([{...range,toUtc:new Date(now+48*3600000).toISOString()}]),true));
 const app=express();app.use((req,res,next)=>{if(req.headers['x-auth'])req.dmaUser={userId:'metric-user',role:req.headers['x-role']||'admin',entitlements:{desks:req.headers['x-saudi']?['saudi']:['egypt']}};next();});app.use('/api/screens',routes.marketMetricsRouter);app.use((err,req,res,next)=>{res.status(err.status??500).json({error:err.message})});
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.on('listening',resolve));
 try{
  const base=`http://127.0.0.1:${server.address().port}/api/screens/market-metrics`,params=`kind=orders&ranges=${encodeURIComponent(JSON.stringify([range,{...range,marketId:14}]))}`;
  assert.equal((await fetch(`${base}?${params}`)).status,401);
  assert.equal((await fetch(`${base}?${params}`,{headers:{'x-auth':'yes','x-role':'guest'}})).status,403);assert.equal(calls.length,0);
  const one=await fetch(`${base}?${params}`,{headers:{'x-auth':'yes'}});assert.equal(one.status,200);assert.deepEqual((await one.json()).data.map(r=>r.marketId),[1]);
  await fetch(`${base}?${params}`,{headers:{'x-auth':'yes'}});assert.equal(calls.length,1);
  const both=await fetch(`${base}?${params}`,{headers:{'x-auth':'yes','x-saudi':'yes'}});assert.deepEqual((await both.json()).data.map(r=>r.marketId),[1,14]);assert.equal(calls.length,2);
  assert.equal((await fetch(`${base}?kind=invalid&ranges=[]`,{headers:{'x-auth':'yes'}})).status,400);
 }finally{await new Promise(resolve=>server.close(resolve));}
 const front=load('frontend/client/src/lib/marketMetrics.ts'),clock=load('frontend/client/src/lib/marketSchedules.ts');
 assert.equal(front.metricText(null,'amount'),'—');assert.equal(front.metricText(0,'orders'),'0');assert.equal(front.metricText(24,'latency'),'24 ms');assert.equal(front.normalizeMarketRefresh({latency:0,orders:5,amount:100}).latency,15);assert.equal(front.normalizeMarketRefresh({orders:5}).orders,5);
 const summer=clock.marketBusinessDay(Date.parse('2026-07-05T12:00:00Z'),'Africa/Cairo');assert.equal(summer.fromUtc,'2026-07-04T21:00:00.000Z');
 const dubai=clock.marketBusinessDay(Date.parse('2026-07-05T12:00:00Z'),'Asia/Dubai');assert.equal(dubai.fromUtc,'2026-07-04T20:00:00.000Z');
 const spring=clock.marketBusinessDay(Date.parse('2026-04-24T12:00:00Z'),'Africa/Cairo');assert.equal((Date.parse(spring.toUtc)-Date.parse(spring.fromUtc))/3600000,23);
 const autumn=clock.marketBusinessDay(Date.parse('2026-10-29T12:00:00Z'),'Africa/Cairo');assert.equal((Date.parse(autumn.toUtc)-Date.parse(autumn.fromUtc))/3600000,25);
 const preferences=load('backend/server/src/lib/userSettingsService.ts',{'./jsonFile':{JsonFileStore:class{constructor(file,defaults){this.state=defaults()}async update(fn){return fn(this.state)}flush(){}}}});
 const pref=await preferences.updateUserSettings('operator',{autoRefresh:{overview:{marketLatencyMinutes:15,marketOrdersMinutes:1,marketAmountMinutes:5}}});assert.equal(pref.autoRefresh.overview.marketAmountMinutes,5);assert.equal(pref.autoRefresh.overview.marketLatencyMinutes,15);
 console.log('Passed: executed USD totals, approved/stale FX, matched latency averages, partial-sample rejection, authenticated HTTP metrics, Saudi isolation/cache separation, range guards, refresh preference persistence and market-local business days.');
})().catch(error=>{console.error(error);process.exitCode=1});
