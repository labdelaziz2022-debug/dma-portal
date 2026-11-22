const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const requests=[];
 const pool={request(){const request={inputs:{},input(key,_type,value){this.inputs[key]=value;return this},async query(sql){this.sql=sql;return {recordset:[]}}};requests.push(request);return request;}};
 const databases=[];
 const sqlServer={getSqlPool:async database=>{databases.push(database);return pool},ordersDatabase:()=> 'DMA',orderHistoryDatabase:source=>source==='historical'?'Arch_dma':'DMA'};
 const repo=load('backend/server/src/db/ordersRepository.ts',{'./sqlServer':sqlServer});
 const filters={source:'historical',fromUtc:new Date('2026-11-12T00:00:00Z'),toUtc:new Date('2026-11-13T00:00:00Z'),fetchLimit:100,offset:0,excludeSaudiMarket:true};
 await repo.findOrders(filters);await repo.findOrderAccess(123,'historical');await repo.findOrderExecutions(123,'historical');await repo.loadOrderScope(filters);
 assert.equal(requests.length,7);assert(requests.every(request=>request.overrides.requestTimeout===180000));assert(databases.every(database=>database==='Arch_dma'));
 const query=requests[0].sql;assert(query.includes('[DMA].dma.Securities'));assert(query.includes('FROM dma.Executions e'));assert(query.includes('s.MarketID <> 14'));assert(query.includes('OPTION (RECOMPILE)'));
 assert(query.indexOf('WHERE o.OrderDateTime')<query.indexOf('OFFSET @Offset'));assert(query.includes('COUNT_BIG(*) OVER ()'));assert.equal(requests[0].inputs.FromUtc,filters.fromUtc.toISOString());
 await repo.findOrders({...filters,source:'today'});assert.equal(databases.at(-1),'DMA');assert.equal(requests.at(-1).overrides,undefined);
 console.log('Passed: historical Orders/list/scope/access/executions use archive budget and source, live references, full-result totals and bound dates; Today retains its timeout.');
})().catch(error=>{console.error(error);process.exitCode=1});
