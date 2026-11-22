const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
(async()=>{
 const old={setTimeout,clearTimeout,setInterval,clearInterval,log:console.log,error:console.error,exit:process.exit};
 const messages=[],cleared=[];let tick,timeout,finish,exitCode;
 const timer={unref(){}};
 try{
  global.setInterval=(callback,ms)=>{assert.equal(ms,10000);tick=callback;return timer;};
  global.setTimeout=(callback,ms)=>{assert.equal(ms,60000);timeout=callback;return timer;};
  global.clearInterval=global.clearTimeout=value=>cleared.push(value);
  console.log=console.error=value=>messages.push(value);
  process.exit=code=>{exitCode=code;};
  load('backend/server/src/other/scripts/checkSqlConnection.ts',{
   'dotenv/config':{},'../lib/logging':{logOperationalError(){}},
   '../db/sqlServer':{ordersDatabase:()=> 'DMA',describeSqlConnection:()=>new Promise(resolve=>{finish=()=>{resolve();};}),closeSqlPools:async()=>{}}
  });
  tick();timeout();assert.equal(exitCode,1);
  assert(messages.some(line=>line.includes('still waiting')));
  assert(messages.some(line=>line.includes('Startup stopped')));
  finish();await new Promise(resolve=>old.setTimeout(resolve,0));
  assert.equal(cleared.length,2);
 }finally{
  global.setTimeout=old.setTimeout;global.clearTimeout=old.clearTimeout;global.setInterval=old.setInterval;global.clearInterval=old.clearInterval;
  console.log=old.log;console.error=old.error;process.exit=old.exit;
 }
 console.log('Passed: SQL diagnostic progress, bounded native-driver wait, failure exit and timer cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
