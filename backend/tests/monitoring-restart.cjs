const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-restart-'));
 process.env.MONITORING_STATE_FILE=path.join(dir,'state.json');
 let rows=[{OrderID:1,RejectReason:'Rejected'}],calls=0;
 const mocks={
  '../db/monitoringRepository':{MONITORING_ROW_CEILING:50000,findMonitoringCardDefinitions:async()=>['1','2','3'].map(id=>({id,title:'Card '+id,threshold:1,statusId:1,scheduleFrequencySeconds:3600,frequentFromUtc:null,frequentToUtc:null,scheduleQuery:id,detailedQuery:id})),executeMonitoringQuery:async()=>{calls++;return {rows,columns:['OrderID','RejectReason'],truncated:false};}},
  '../db/enabledMarketsRepository':{getEnabledDmaMarkets:async()=>({ids:new Set(),codes:new Set()}),filterRowsToEnabledDmaMarkets:rows=>rows}
 };
 const original=load('backend/server/src/lib/monitoringService.ts',mocks);
 await original.importMonitoringCards(['1','2','3']);
 for(const id of ['1','2','3'])original.updateImportedMonitoringCard(id,{activeFromUtc:'00:00',activeToUtc:'23:59',refreshSeconds:3600});
 original.updateImportedMonitoringCard('2',{monitoringEnabled:false});
 const minute=(new Date().getUTCHours()*60+new Date().getUTCMinutes()+720)%1440;
 const outside=`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
 original.updateImportedMonitoringCard('3',{activeFromUtc:outside,activeToUtc:outside});
 await original.flushMonitoringState();
 const restarted=load('backend/server/src/lib/monitoringService.ts',mocks);
 assert.equal(restarted.getMonitoringCard('1').rows.length,0);
 const before=calls;
 rows=[...rows,{OrderID:2,RejectReason:'Rejected'}];
 try{
  restarted.startMonitoringScheduler();
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(calls,before+1,'Only the enabled in-window card reloads immediately despite a recent saved refresh');
  assert.equal(restarted.getMonitoringCard('1').rows.length,2);
  assert.equal(restarted.getMonitoringCard('1').newRowCount,1,'Restart retains the old baseline and detects only the new rejection');
  assert.equal(restarted.getMonitoringCard('1').pendingAlertCount,1);
 }finally{await restarted.stopMonitoringScheduler();fs.rmSync(dir,{recursive:true,force:true});}
 console.log('Passed: restart reloads card values and detects new alerts immediately, preserving baselines, disabled cards and active hours.');
})().catch(error=>{console.error(error);process.exitCode=1;});
