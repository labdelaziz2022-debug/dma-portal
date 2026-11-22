const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const queries=[];const inputs=[];
 const pool={request(){return {input(name,type,value){inputs.push([name,value]);return this;},async query(query){queries.push(query);return query.includes('SELECT SecurityID, MAX(Value)')?{recordset:[{SecurityID:236,BloombergCode:'DEPA UH Equity'}]}:{recordset:[{SecurityID:236,RejectReason:'Rejected'},{SecurityID:999,RejectReason:'Rejected'}]};}};}};
 const sql={Int:{}};
 const mocks={'mssql/msnodesqlv8':sql,'./sqlServer':{getSqlPool:async()=>pool,ordersDatabase:()=> 'DMA'},'./enabledMarketsRepository':{getEnabledDmaMarkets:async()=>({}),filterRowsToEnabledDmaMarkets:rows=>rows}};
 const repo=load('backend/server/src/db/monitoringRepository.ts',mocks);
 const result=await repo.executeMonitoringQuery('SELECT SecurityID, RejectReason FROM dma.Orders',100);
 assert.equal(result.rows[0].BloombergCode,'DEPA UH Equity');assert.equal(result.rows[1].BloombergCode,null);assert.ok(result.columns.includes('BloombergCode'));
 assert.ok(inputs.some(([name,value])=>name==='Security0'&&value===236));assert.ok(queries[1].includes('SecurityCodeTypeID = 10'));
 const orders=load('backend/server/src/db/ordersRepository.ts',{'mssql/msnodesqlv8':sql,'./sqlServer':{}});
 assert.equal(orders.orderSortSql(undefined,undefined),'o.OrderID DESC');
 assert.equal(orders.orderSortSql('orderId','asc'),'o.OrderID ASC');
 assert.equal(orders.orderSortSql('market','asc'),'[marketId] ASC, o.OrderID DESC');
 assert.equal(orders.orderSortSql('quantity','asc'),'[quantity] ASC, o.OrderID DESC');
 assert.equal(orders.orderSortSql('quantity; DROP TABLE Orders','asc'),'o.OrderID ASC');
 assert.equal(orders.orderSortSql('security','invalid'),'[bloombergCode] DESC, o.OrderID DESC');
 console.log('Passed: safe SQL sorting and parameterized Bloomberg lookup; absent codes remain null.');
})().catch(error=>{console.error(error);process.exitCode=1;});
