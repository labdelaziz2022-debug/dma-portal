const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {archiveQueryTimeoutMs,archiveRequest}=load('backend/server/src/db/archiveQueryPolicy.ts');
const {requestTimeoutMs}=load('frontend/client/src/lib/requestTimeout.ts');
const saved=process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS;
try{
 delete process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS;assert.equal(archiveQueryTimeoutMs(),180000);
 const today={overrides:{requestTimeout:15000}};assert.equal(archiveRequest(today,'today'),today);assert.equal(today.overrides.requestTimeout,15000);
 const archive={};assert.equal(archiveRequest(archive,'historical'),archive);assert.equal(archive.overrides.requestTimeout,180000);
 process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS='240000';assert.equal(archiveQueryTimeoutMs(),240000);
 for(const value of ['0','-1','100.5','invalid','600001']){process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS=value;assert.equal(archiveQueryTimeoutMs(),180000);}
 for(const path of ['/api/screens/orders','/api/screens/orders/scope','/api/screens/orders/1/executions','/api/screens/orders/export.csv','/api/screens/performance/raw','/api/screens/performance/messages/export.csv'])assert.equal(requestTimeoutMs(path,{source:'historical'},15000),300000);
 assert.equal(requestTimeoutMs('/api/screens/orders',{source:'today'},15000),15000);
 assert.equal(requestTimeoutMs('/api/screens/atdl-analysis',{},15000),300000);
 assert.equal(requestTimeoutMs('/api/screens/performance/reference',undefined,15000),300000);
 assert.equal(requestTimeoutMs('/api/screens/orders',{source:'historical'},450000),450000);
 assert.equal(requestTimeoutMs('/api/screens/orders',{source:'historical'},15000,5000),5000);
}finally{if(saved===undefined)delete process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS;else process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS=saved;}
console.log('Passed: archive SQL budgets, today isolation, invalid configuration and JSON/CSV/detail/scope browser deadlines.');
