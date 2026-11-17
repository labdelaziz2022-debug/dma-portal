const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {brokerNameSearch}=load('server/src/db/etIdentitySql.ts');
assert.match(brokerNameSearch('b.Code','@Query',true),/CONVERT\(varchar\(20\),eb.AccountsBrokerID\) LIKE @Query/);
assert.doesNotMatch(brokerNameSearch('b.Code','@Query'),/CONVERT/);
const calls=[];
const repository=load('server/src/db/dmaReferenceRepository.ts',{'./sqlServer':{ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({input(name,type,value){calls.push({name,value});return this;},async query(sql){calls.push({sql});return {recordset:[{b2bBrokerId:1092,code:'CAPINV',internationalBrokerId:40,adviserId:8,internationalBrokerName:'Capital',adviserName:'Fund'}]};}})})}});
(async()=>{
 const rows=await repository.findB2Brokers({query:'40',status:'active'});
 assert(calls.some(c=>c.name==='Query'&&c.value==='%40%'));
 const sql=calls.find(c=>c.sql).sql;
 assert.match(sql,/b.Code LIKE @Query/);assert.match(sql,/b.B2BBrokerID\) LIKE @Query/);assert.match(sql,/ib.NameE LIKE @Query/);assert.match(sql,/eb.AccountsBrokerID\) LIKE @Query/);
 assert.equal(rows[0].internationalBrokerId,40);assert.equal(rows[0].adviserId,8);
 console.log('Passed: parameterized workspace search by B2B ID/code, IB name/number, and result-owned parent IDs.');
})().catch(e=>{console.error(e);process.exitCode=1;});
