const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {forceCancelOptions,forceCancelScopeMatches}=load('frontend/client/src/lib/forceCancelFilters.ts');
const rows=[
 {hubId:1,hub:'H',brokerId:12,broker:'B',marketId:7,securityId:'101',bloomberg:'COMI EY',orderCount:2},
 {hubId:1,hub:'H',brokerId:12,broker:'B',marketId:7,securityId:'102',bloomberg:'EFIH EY',orderCount:3},
 {hubId:2,hub:'Other',brokerId:15,broker:'C',marketId:8,securityId:'103',bloomberg:'OTHER',orderCount:1},
 {hubId:1,hub:'H',brokerId:40333,broker:'Protected',marketId:7,securityId:'104',bloomberg:'HIDDEN',orderCount:9},
];
const scope={hubId:'1',brokerId:'12',marketId:'7',securityId:'101'};
const options=forceCancelOptions(rows,scope);
assert.deepEqual(options.securities.map(s=>s.bloomberg),['COMI EY','EFIH EY']);assert(options.valid);assert.equal(options.orderCount,2);
assert.equal(forceCancelOptions(rows,{...scope,securityId:'all'}).orderCount,5);
assert(!forceCancelOptions(rows,{...scope,securityId:'103'}).valid);
assert(!forceCancelScopeMatches(scope,{...scope,securityId:'102'}));
assert(forceCancelScopeMatches({...scope,securityId:undefined},{...scope,securityId:'all'}));
let parameters={},query='';
const repo=load('backend/server/src/db/forceCancelRepository.ts',{'./sqlServer':{ordersUseSqlServer:()=>true,ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({input(k,_t,v){parameters[k]=v;return this},query:async q=>{query=q;return {recordset:[]}}})})}});
(async()=>{
 await repo.findForceCancelOrders(12,7,false,1,null,101);
 assert.equal(parameters.Security,101);assert(query.includes('(@Security IS NULL OR s.SecurityID=@Security)'));assert.equal(parameters.ExcludedBroker,40333);
 await repo.forceCancelReference(false);assert(query.includes('s.SecurityID,codes.bloomberg'));assert(query.includes('codes.bloomberg,COUNT_BIG(*)'));
 await repo.forceCancelReference(false,false);assert(!query.includes("os.NameE=N'Active'"));assert(!query.includes('ISNULL(ex.executedQuantity,0)<>o.Quantity'));
 console.log('Passed: available Bloomberg securities cascade by scope, exact security counts, protected broker exclusion, stale preview invalidation and parameterized SQL filtering.');
})().catch(e=>{console.error(e);process.exitCode=1});
