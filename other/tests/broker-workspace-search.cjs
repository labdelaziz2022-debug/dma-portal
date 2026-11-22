const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const identities=[{code:'CAPINV',internationalBrokerId:40,adviserId:8,internationalBrokerName:'Capital Investments',adviserName:'Growth Fund'},{code:'UBS01',internationalBrokerId:41,adviserId:9,internationalBrokerName:'Union Broker',adviserName:'Income Fund'}];
let identityFails=false;const calls=[];
const repository=load('backend/server/src/db/dmaReferenceRepository.ts',{'./etBrokerGroups':{loadEtBrokerIdentities:async()=>{if(identityFails)throw Error('private-source-error');return identities;}},'./sqlServer':{ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({input(name,type,value){calls.push({name,value});return this;},async query(sql){calls.push({sql});return {recordset:[{b2bBrokerId:1092,code:'CAPINV'}]};}})})}});
(async()=>{
 const rows=await repository.findB2Brokers({query:'40',brokerId:'1092,1093',brokerCode:'CA%_',internationalBrokerName:'Capital',internationalBrokerId:'40',fundManager:'Growth',status:'active'});
 assert(calls.some(c=>c.name==='Query0'&&c.value==='%40%'));
 assert.deepEqual(JSON.parse(calls.find(c=>c.name==='QueryCodes').value),['CAPINV']);
 assert.deepEqual(JSON.parse(calls.find(c=>c.name==='ParentCodes').value),['CAPINV']);
 assert.deepEqual(JSON.parse(calls.find(c=>c.name==='BrokerIds').value),['1092','1093']);
 assert.equal(calls.find(c=>c.name==='BrokerCode0').value,'%CA~%~_%');
 const sql=calls.find(c=>c.sql).sql;assert.match(sql,/OPENJSON\(@ParentCodes\)/);assert.match(sql,/COLLATE DATABASE_DEFAULT/);assert(!sql.includes('ETAccountsBrokers'));assert(!sql.includes('Capital'));assert(!sql.includes('Growth'));
 assert.equal(rows[0].internationalBrokerId,40);assert.equal(rows[0].adviserId,8);
 calls.length=0;await repository.findB2Brokers({internationalBrokerName:'Capital',fundManager:'Income'});assert.deepEqual(JSON.parse(calls.find(c=>c.name==='ParentCodes').value),[]);
 identityFails=true;const warnings=[];const fallback=await repository.findB2Brokers({brokerCode:'CAPINV'},warnings);assert.equal(fallback[0].code,'CAPINV');assert.equal(fallback[0].internationalBrokerId,null);assert(warnings.some(w=>w.includes('names are unavailable')));
 const before=calls.length;await assert.rejects(()=>repository.findB2Brokers({internationalBrokerName:'Capital'}),error=>error.status===503&&error.message.includes('IB / fund-manager'));assert.equal(calls.length,before);
 const helper=load('backend/server/src/lib/brokerWorkspaceSearch.ts');assert.equal(helper.brokerSearchTerms('A, B; C\nD').length,4);assert.throws(()=>helper.brokerSearchTerms(', ;'),error=>error.status===400);assert(helper.brokerIdentityMatches(identities[0],{internationalBrokerId:'040'}));assert.throws(()=>helper.brokerSearchTerms(Array(51).fill('A').join(',')),error=>error.status===400);
 console.log('Passed: multi-field AND / within-field OR search, numeric IDs, escaped parameter binding, identity enrichment and explicit safe degradation when parent data fails.');
})().catch(e=>{console.error(e);process.exitCode=1;});
