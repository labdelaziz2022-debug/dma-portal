const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const user={userId:'insights',role:'admin',entitlements:{desks:['saudi'],canRevealNin:false}},bca=load('server/src/lib/brokerClientAnalysis.ts');
 const base={orderDate:'2026-10-21',broker:'A',bloomberg:'AAA',direction:'Buy',nin:'100123',market:'EGX',currency:'USD',dollarRate:1,system:'DMA',localAmount:100,usdAmount:100,quantity:10};
 const raw=[base,{...base,orderDate:'2026-10-20',direction:'Sell',usdAmount:40,quantity:4},{...base,broker:'B',nin:'200123',bloomberg:'BBB',usdAmount:200,quantity:20}],safe=bca.protectAnalysisRecords(raw,user,false);
 const totals=bca.analysisTotals(safe);assert.equal(totals.buyQuantity,30);assert.equal(totals.sellQuantity,4);assert.equal(totals.netQuantity,26);assert.equal(totals.quantity,34);
 const groups=bca.groupClientAnalysis(safe,'clients');assert.equal(groups.find(r=>r.broker==='A').buyQuantity,10);assert.equal(bca.analysisProfile(safe,safe[0].clientKey).sellQuantity,4);
 const insights=bca.clientAnalysisInsights(safe);assert.equal(insights.activeDays,2);assert.equal(insights.averageDailyUsd,170);assert.equal(insights.topBrokerShare,200/340*100);assert.equal(insights.topClients.length,2);assert.equal(insights.topClients[0].nin,insights.topClients[1].nin);assert.notEqual(insights.topClients[0].clientKey,insights.topClients[1].clientKey);assert(!JSON.stringify(insights).includes('100123'));
 assert.equal(bca.clientAnalysisInsights([{...safe[0],usdAmount:null}]).topBrokerShare,null);assert.equal(bca.analysisTotals([]).buyQuantity,0);
 const exported=bca.analysisExportRows(groups);assert.equal(exported[0].buyQuantity+exported[0].sellQuantity,exported[0].quantity);
 const atdl=load('server/src/lib/atdlAnalysis.ts'),record={orderDate:'2026-10-20',broker:'A',currency:'USD',accessCode:'100123',tradingCode:'T1',market:'US',isin:'US1',codeType:'4',orderCount:2,executionCount:5,quantity:10,localAmount:100,direction:'Buy'};
 const rows=atdl.enrichAtdlRecords([record,{...record,broker:'B',orderDate:'2026-10-21',direction:'Sell',accessCode:'200123',quantity:4,localAmount:50}],null,false,user,false,{}).rows;
 const summary=atdl.atdlTotals(rows);assert.equal(summary.buyQuantity,10);assert.equal(summary.sellQuantity,4);assert.equal(summary.netQuantity,6);assert.equal(summary.unknownDirectionGroups,0);
 const derived=atdl.atdlInsights(rows);assert.equal(derived.averageCoveredOrderUsd,37.5);assert.equal(derived.executionRowsPerOrder,2.5);assert.equal(derived.conversionCoverage,100);assert.equal(derived.mappingCoverage,0);assert.equal(derived.topBrokerShare,100/150*100);
 assert.equal(atdl.atdlTotals([{...rows[0],direction:null}]).buyQuantity,null);assert.equal(atdl.atdlTotals([{...rows[0],direction:null}]).unknownDirectionQuantity,10);
 assert.equal(atdl.groupAtdlRows(rows,'details')[0].sellQuantity,0);assert.equal(atdl.groupAtdlRows(rows,'brokers').find(row=>row.broker==='B').sellQuantity,4);
 const filters={search:'',side:'Buy',account:''};assert.equal(atdl.filterAtdlRows(rows,filters).length,1);assert.equal(atdl.filterAtdlRows(rows,{...filters,side:'',account:rows[1].accountKey})[0].broker,'B');
 const old=Object.fromEntries(['SQL_CLIENT_ANALYSIS_VIEW','SQL_CLIENT_ANALYSIS_DATABASE','SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW','SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE','SQL_ATDL_DIRECTION_COLUMN','ATDL_BUY_SIDE_VALUE','ATDL_SELL_SIDE_VALUE'].map(key=>[key,process.env[key]]));
 try{
  let database,query;
  process.env.SQL_CLIENT_ANALYSIS_VIEW='dbo.TodayReport';process.env.SQL_CLIENT_ANALYSIS_DATABASE='DMA';process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW='dbo.ArchiveReport';process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_DATABASE='ArchiveReporting';
  const repo=load('server/src/db/brokerClientAnalysisRepository.ts',{'./sqlServer':{tradeAnalysisUseSqlServer:()=>true,ordersDatabase:()=> 'DMA',getSqlPool:async db=>{database=db;return{request:()=>({input(){return this},query:async sql=>{query=sql;return{recordset:[]}}})}}}});
  assert.equal(repo.clientAnalysisView('historical'),'[dbo].[ArchiveReport]');await repo.findClientAnalysisRecords({...repo.clientAnalysisFilters({fromDate:'2026-10-01',toDate:'2026-10-20'}),source:'historical'},false);assert.equal(database,'ArchiveReporting');assert(query.includes('[dbo].[ArchiveReport]'));await repo.findClientAnalysisRecords(repo.clientAnalysisFilters({source:'today'}),true);assert.equal(database,'DMA');assert(query.includes('[dbo].[TodayReport]'));
  process.env.SQL_ATDL_DIRECTION_COLUMN='OrderSide';process.env.ATDL_BUY_SIDE_VALUE='1';process.env.ATDL_SELL_SIDE_VALUE='2';let atdlSql;
  const source=load('server/src/db/atdlAnalysisRepository.ts',{'./sqlServer':{getSqlPool:async()=>({request:()=>({input(){return this},query:async sql=>{atdlSql=sql;return{recordset:[{...record,direction:'2'}]}}})})}});
  const extracted=await source.findAtdlRecords(source.atdlFilters({fromDate:'2026-10-20',toDate:'2026-10-21'}));assert.equal(extracted[0].direction,'Sell');assert(atdlSql.includes('o.[OrderSide]'));assert(!atdlSql.includes('DROP'));
  process.env.SQL_ATDL_DIRECTION_COLUMN='Side];DROP';assert.throws(()=>source.atdlDirectionSource());delete process.env.SQL_ATDL_DIRECTION_COLUMN;const unknown=await source.findAtdlRecords(source.atdlFilters({fromDate:'2026-10-20',toDate:'2026-10-21'}));assert.equal(unknown[0].direction,null);
 }finally{for(const[key,value]of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
 console.log('Analysis insights: full-dataset directional quantities, concentration, masked-client isolation, averages/coverage, safe account drilldown, separate history source and verified-only ATDL direction mapping passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
