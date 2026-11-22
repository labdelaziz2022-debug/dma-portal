const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {analysisQueryTimeoutMs,analysisQueryError}=load('backend/server/src/db/analysisQueryPolicy.ts');
const previous=process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS;
try{
 delete process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS;assert.equal(analysisQueryTimeoutMs(),120000);
 process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS='240000';assert.equal(analysisQueryTimeoutMs(),240000);
 for(const value of ['NaN','0','-1','999','600001','Infinity']){process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS=value;assert.equal(analysisQueryTimeoutMs(),120000);}
 for(const error of [{code:'ETIMEOUT'},{number:-2},{originalError:{info:{number:-2}}}]){const result=analysisQueryError(error,'Report');assert.equal(result.status,504);assert.match(result.message,/shorter historical range/);}
 const error=analysisQueryError({code:'ELOGIN',message:'private server name'},'Report');assert.equal(error.status,503);assert(!error.message.includes('private server name'));
 assert.equal(analysisQueryError(error,'Report'),error);
}finally{if(previous===undefined)delete process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS;else process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS=previous;}
console.log('Passed: isolated configurable report timeout, bounded invalid settings, timeout classification and safe database errors.');
