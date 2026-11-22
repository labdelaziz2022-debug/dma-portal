const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const keys=['SQL_ATDL_DIRECTION_COLUMN','ATDL_BUY_SIDE_VALUE','ATDL_SELL_SIDE_VALUE'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 for(const k of keys)delete process.env[k];
 try{
  let query,bindings;
  const base={orderDate:'2026-10-31',broker:'ABC',currency:'USD',accessCode:'client',tradingCode:'account',market:'US',isin:'US123',codeType:4,orderCount:1,executionCount:2,quantity:10,localAmount:100};
  const repo=load('backend/server/src/db/atdlAnalysisRepository.ts',{'./sqlServer':{getSqlPool:async()=>({request:()=>{bindings={};return{input(k,_t,v){bindings[k]=v;return this},async query(text){query=text;return{recordset:['Buy','Sell','Short sell'].map((direction,i)=>({...base,direction,quantity:[10,4,2][i]}))}}}}})}});
  assert.equal(repo.atdlDirectionSource().column,'OrderSideID');assert.equal(repo.atdlDirectionSource().native,true);
  const filters=repo.atdlFilters({fromDate:'2026-10-31',toDate:'2026-10-31'}),rows=await repo.findAtdlRecords({...filters,side:'Short sell'});
  assert.deepEqual(rows.map(r=>r.direction),['Buy','Sell','Short sell']);
  const expression="CASE WHEN o.OrderSideID = 1 THEN 'Buy' WHEN o.OrderSideID = 2 THEN 'Sell' ELSE 'Short sell' END";
  assert.equal(query.split(expression).length-1,3,'identical side expression in SELECT, WHERE and GROUP BY');
  assert.equal(bindings.DirectionValue,'Short sell');assert.equal(bindings.From,'2026-10-31');assert.equal(bindings.To,'2026-11-01');
  assert(query.includes('SUM(e.LastShares) AS quantity'));assert(query.includes('SUM(e.LastShares * e.Price)'));assert(!query.includes('CAST(o.OrderDateTime AS date) ='));
  assert.equal(repo.atdlReportingDay(new Date('2026-10-31T22:30:00Z')),'2026-11-01');assert.equal(repo.atdlReportingDay(new Date('2026-10-31T21:30:00Z')),'2026-10-31');
  const defaults=repo.atdlFilters({});assert.equal(defaults.fromDate,repo.atdlReportingDay());assert.equal(defaults.toDate,defaults.fromDate);
  assert.throws(()=>repo.atdlFilters({...filters,side:'DELETE'}));
  const lib=load('backend/server/src/lib/atdlAnalysis.ts'),user={userId:'admin',role:'admin',entitlements:{desks:['saudi'],canRevealNin:true}};
  const safe=lib.enrichAtdlRecords(rows,null,false,user,false,{}).rows,totals=lib.atdlTotals(safe);
  assert.equal(totals.quantity,16);assert.equal(totals.buyQuantity,10);assert.equal(totals.sellQuantity,4);assert.equal(totals.shortSellQuantity,2);assert.equal(totals.netQuantity,4);assert.equal(totals.unknownDirectionGroups,0);
  assert.equal(lib.groupAtdlRows(safe,'details')[2].shortSellQuantity,2);assert.equal(lib.groupAtdlRows(safe,'details')[2].sellQuantity,0);assert.equal(lib.groupAtdlRows(safe,'details')[2].netQuantity,-2);
  for(const tab of ['brokers','securities','markets','accounts','daily']){const grouped=lib.groupAtdlRows(safe,tab);assert.equal(grouped[0].shortSellQuantity,2);assert.equal(grouped[0].netQuantity,4);}
  assert.equal(lib.filterAtdlRows(safe,{...filters,side:'Short sell'}).length,1);assert.equal(lib.filterAtdlRows(safe,{...filters,search:'short sell'}).length,1);
  assert.equal(lib.atdlTotals([{...safe[0],direction:null}]).shortSellQuantity,null);
  process.env.SQL_ATDL_DIRECTION_COLUMN='CustomSide';process.env.ATDL_BUY_SIDE_VALUE='B';process.env.ATDL_SELL_SIDE_VALUE='S';assert.equal(repo.atdlDirectionSource().native,false);await assert.rejects(()=>repo.findAtdlRecords({...filters,side:'Short sell'}),/verified OrderSideID/);
 }finally{for(const[k,v]of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
 console.log('Passed: verified ATDL side CASE/grouping and bound filters, quantity reconciliation including short sells, all grouping views, direction search, custom-source compatibility and Cairo Today defaults.');
})().catch(e=>{console.error(e);process.exitCode=1});
