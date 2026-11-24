const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const repo=load('backend/server/src/db/atdlAnalysisRepository.ts');
 const filters=repo.atdlFilters({fromDate:'2026-10-21',toDate:'2026-10-22'});
 assert.throws(()=>repo.atdlFilters({fromDate:'2026-02-30'}));assert.throws(()=>repo.atdlFilters({mapping:'invalid'}));assert.throws(()=>repo.atdlFilters({broker:['ABC']}));assert.throws(()=>repo.atdlFilters({fromDate:'2025-01-01',toDate:'2026-10-21'}));assert.throws(()=>repo.atdlFilters({...filters,minUsd:'2',maxUsd:'1'}));
 const calls=[];
 const repository=load('backend/server/src/db/atdlAnalysisRepository.ts',{'./etBrokerGroups':{brokerCodesForGroup:async()=>[]},
  './sqlServer':{getSqlPool:async(database,host,port)=>{
   assert.equal(database,'PostTrade');assert.equal(host,'EFGHorizonDB-AG.uae.efg-Hermes.local');assert.equal(port,null);
   const params={};
   return {request:()=>({
    input(key,_type,value){params[key]=value;return this},
    async query(sql){calls.push({sql,params});return {recordset:[{orderDate:'2026-10-21',broker:'ABC',currency:'EGP',accessCode:'100123',tradingCode:'200456',market:'EG',isin:'EG0001',codeType:4,orderCount:1,executionCount:3,quantity:10,localAmount:500}]}}
   })};
  }}
 });
 const originalServer=process.env.SQL_ATDL_SERVER,originalDb=process.env.SQL_ATDL_DATABASE,originalPort=process.env.SQL_ATDL_PORT,originalMap=process.env.ATDL_MARKET_MAP;
 delete process.env.SQL_ATDL_SERVER;delete process.env.SQL_ATDL_DATABASE;delete process.env.SQL_ATDL_PORT;
 try {
 const base=(await repository.findAtdlRecords({...filters,broker:"ABC';DROP TABLE x--"}))[0];
 assert(calls[0].sql.includes('COUNT_BIG(DISTINCT o.OrderID)'));assert(calls[0].sql.includes('o.OrderDateTime >= CONVERT(date,@From,23)'));assert(calls[0].sql.includes('SUM(e.LastShares * e.Price)'));assert(!calls[0].sql.includes('DROP TABLE'));assert.equal(calls[0].params.broker,"ABC';DROP TABLE x--");assert.equal(calls[0].params.To,'2026-10-23');
 const refs={version:1,fetchedAtUtc:'2026-10-22T09:00:00Z',rateBasis:'latest',rates:[{currency:'EGP',dollarRate:50}],securities:[{securityId:'1',marketId:'1',isin:'EG0001',bloomberg:'COMI EY'},{securityId:'2',marketId:'3',isin:'DUAL',bloomberg:'A UH'},{securityId:'3',marketId:'4',isin:'DUAL',bloomberg:'A DU'}]};
 const user={userId:'admin',role:'admin',entitlements:{desks:['egypt','saudi'],canRevealNin:true}};
 const lib=load('backend/server/src/lib/atdlAnalysis.ts');
 const records=[base,{...base,isin:'DUAL',market:'UAE'},{...base,isin:'UNKNOWN',currency:'XXX',market:'UNKNOWN'}];
 const enriched=lib.enrichAtdlRecords(records,refs,false,user,false,{}).rows;
 assert.equal(enriched[0].bloomberg,'COMI EY');assert.equal(enriched[0].usdAmount,10);assert.equal(enriched[0].accessCode,'xxxxx123');assert.equal(enriched[1].mapping,'ambiguous');assert.equal(enriched[2].mapping,'missing');assert.equal(enriched[2].usdAmount,null);
 const totals=lib.atdlTotals(enriched);assert.equal(totals.usdAmount,null);assert.equal(totals.coveredUsd,20);assert.equal(totals.orderCount,3);assert.equal(totals.executionCount,9);assert.deepEqual({...totals.localTotals},{EGP:1000,XXX:500});
 assert.equal(lib.enrichAtdlRecords([base],refs,true,user,false,{}).rows[0].conversion,'stale-rate');assert.equal(lib.enrichAtdlRecords([base],refs,true,user,false,{}).rows[0].usdAmount,null);
 assert.equal(lib.enrichAtdlRecords([base],null,true,user,false,{}).rows[0].mapping,'missing');
 const restricted={...user,entitlements:{...user.entitlements,desks:['egypt']}};
 assert.equal(lib.enrichAtdlRecords(records,refs,false,restricted,false,{}).rows.length,0,'unknown PTI market codes fail closed');
 assert.equal(lib.enrichAtdlRecords(records,refs,false,restricted,false,{EG:1}).rows.length,1);
 assert.equal(lib.enrichAtdlRecords([{...base,market:'SA'}],refs,false,restricted,false,{SA:14}).rows.length,0);
 assert.equal(lib.filterAtdlRows(enriched,{...filters,bloomberg:'comi'}).length,1);
 assert.equal(lib.filterAtdlRows(enriched,{...filters,mapping:'ambiguous'}).length,1);
 assert.equal(lib.groupAtdlRows(enriched,'brokers').length,1);
 assert.equal(lib.groupAtdlRows(enriched,'brokers')[0].orderCount,3);
 process.env.ATDL_MARKET_MAP='{"EG":1,"SA":14}';
 const recordsForHttp=Array.from({length:63},(_,i)=>({...base,orderDate:'2026-10-21',broker:i<60?'ABC':'ZZZ',direction:['Buy','Sell','Short sell'][i%3],quantity:i+1,localAmount:500+i,accessCode:String(100123+i)}));
 let queries=0;
 const routes=load('backend/server/src/routes/atdlAnalysis.ts',{
  '../db/etClientNames':{loadAccountPairClientNames:async()=>new Map()},
  '../db/atdlAnalysisRepository':{atdlFilters:repo.atdlFilters,findAtdlRecords:async f=>{queries++;return recordsForHttp.filter(r=>!f.broker||r.broker===f.broker)}},
  '../lib/atdlReferenceScheduler':{getAtdlReferenceCache:()=>({read:async()=>({snapshot:refs,stale:false,error:null})})},
  '../lib/cache':{cache:{getOrSet:(_key,_ttl,fn)=>fn()}},
  '../mockData/accessControl':{roleMatrixState:{admin:{'atdl-analysis':true},et_member:{'atdl-analysis':false}}}
 });
 const app=express();app.use((req,_res,next)=>{if(req.headers.authorization)req.dmaUser={...user,role:req.headers['x-role']||'admin',entitlements:{desks:['egypt','saudi'],canRevealNin:req.headers['x-reveal']==='yes'}};next()});app.use('/api/screens',routes.atdlAnalysisRouter);app.use((err,_req,res,_next)=>res.status(err.status||500).json({error:err.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.on('listening',resolve));
 const url=`http://127.0.0.1:${server.address().port}/api/screens/atdl-analysis`;
 const get=(query='',headers={Authorization:'fixture'})=>fetch(url+query,{headers});
 try {
 assert.equal((await get('',{})).status,401);assert.equal((await get('',{Authorization:'fixture','x-role':'et_member'})).status,403);assert.equal(queries,0);
 const response=await get('?fromDate=2026-10-21&toDate=2026-10-21&sortKey=localAmount&sortDirection=desc');assert.equal(response.status,200);const first=await response.json();
 assert.equal(first.totalCount,63);assert.equal(first.data.length,50);assert.equal(first.data[0].localAmount,562);assert.equal(first.summary.orderCount,63);assert.equal(first.summary.executionCount,189);assert.equal(first.directionConfigured,true);assert.equal(first.summary.shortSellQuantity,693);assert.equal(first.summary.buyQuantity,651);assert.equal(first.summary.sellQuantity,672);assert.equal(first.summary.netQuantity,-714);assert.equal(first.summary.coveredUsd,recordsForHttp.reduce((sum,r)=>sum+r.localAmount/50,0));assert(!JSON.stringify(first).includes('100123'));
 const second=await(await get('?page=2&sortKey=localAmount&sortDirection=desc')).json();assert.equal(second.data.length,13);assert.equal(second.summary.orderCount,63);
 const exportRows=await(await get('/export?scope=details')).json();assert.equal(exportRows.data.length,63);assert(!JSON.stringify(exportRows).includes('100123'));assert(!('id' in exportRows.data[0]));assert(!('accountKey' in exportRows.data[0]));assert.equal(exportRows.data[0].rateBasis,'latest');assert.equal(exportRows.data[2].direction,'Short sell');assert.equal(exportRows.data[2].shortSellQuantity,3);assert.equal(exportRows.data[2].netQuantity,-3);assert.equal(exportRows.data[2].sellQuantity,0);assert.equal(exportRows.data[0].referenceFetchedAtUtc,refs.fetchedAtUtc);
 assert.equal((await get('/export?scope=selected&ids=forged')).status,400);
 const selected=await(await get('/export?scope=selected&sortKey=localAmount&sortDirection=desc&ids='+first.data[0].id)).json();assert.equal(selected.data.length,1);assert.equal(selected.data[0].localAmount,562);
 const reveal=await(await get('?sortKey=accessCode&sortDirection=asc',{Authorization:'fixture','x-reveal':'yes'})).json();assert.equal(reveal.data.find(r=>r.accessCode==='100123').tradingCode,'200456');
 const autoExport=await(await get('/export?scope=details',{Authorization:'fixture','x-reveal':'yes'})).json();assert(autoExport.data.some(row=>row.accessCode==='100123'));
 assert.equal((await get('?accessCode=100123')).status,403);assert.equal((await get('?sortKey=DROP')).status,400);
 const short=await(await get('?side=Short%20sell')).json();assert.equal(short.totalCount,21);assert.equal(short.summary.shortSellQuantity,693);assert(short.data.every(row=>row.direction==='Short sell'));
 const shortExport=await(await get('/export?scope=details&side=Short%20sell')).json();assert.equal(shortExport.data.length,21);assert(shortExport.data.every(row=>row.shortSellQuantity===row.quantity));
 const broker=await(await get('?broker=ZZZ')).json();assert.equal(broker.summary.orderCount,3);
 const empty=await(await get('?bloomberg=unfindable')).json();assert.equal(empty.data.length,0);assert.equal(empty.totalCount,0);
 }finally{await new Promise(resolve=>server.close(resolve));}
 }finally{for(const [key,value] of Object.entries({SQL_ATDL_SERVER:originalServer,SQL_ATDL_DATABASE:originalDb,SQL_ATDL_PORT:originalPort,ATDL_MARKET_MAP:originalMap}))if(value===undefined)delete process.env[key];else process.env[key]=value;}
 console.log('Passed: ATDL source SQL, bound filters, ISIN enrichment/ambiguity, latest/missing/stale FX, complete totals, scope and masking, HTTP paging/sorting, tabs and full/selected exports.');
})().catch(error=>{console.error(error);process.exitCode=1});
