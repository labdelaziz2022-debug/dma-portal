const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),load=require('./helpers/load-ts.cjs');
let calls=[];
const {b2brokerRouter}=load('backend/server/src/routes/b2broker.ts',{'../db/dmaReferenceRepository':{findB2Brokers:async(filters,warnings)=>{calls.push(filters);warnings.push('Fixture identity warning');return[{code:'CAPINV',b2bBrokerId:'1092'}];},asDmaReferenceDatabaseError:error=>error}});
(async()=>{
 const app=express();app.use((req,_res,next)=>{req.dmaUser={userId:'fixture',role:'admin',entitlements:{desks:['egypt'],canRevealNin:false}};next();});app.use('/api/screens',b2brokerRouter);app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base=`http://127.0.0.1:${server.address().port}/api/screens/b2broker/search`;
 try{
  const response=await fetch(base+'?brokerId=1092,1093&brokerCode=CAP&internationalBrokerName=Capital&internationalBrokerId=40&fundManager=Growth');assert.equal(response.status,200);const report=await response.json();assert.equal(report.warnings[0],'Fixture identity warning');assert.equal(calls[0].internationalBrokerId,'40');assert.equal(calls[0].brokerId,'1092,1093');
  const before=calls.length;for(const query of ['brokerId=abc','internationalBrokerId=-1','brokerId=2147483648','hubId=bad','brokerCode='+ 'x'.repeat(201),'brokerCode=A&brokerCode=B'])assert.equal((await fetch(base+'?'+query)).status,400,query);assert.equal(calls.length,before);
 }finally{await new Promise(resolve=>server.close(resolve));}
 console.log('Passed: independent broker search fields and warnings cross the HTTP contract; invalid numeric IDs, oversized input and repeated parameters fail before querying.');
})().catch(error=>{console.error(error);process.exitCode=1;});
