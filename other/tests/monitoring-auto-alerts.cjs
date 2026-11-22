const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-auto-'));process.env.MONITORING_STATE_FILE=path.join(dir,'state.json');
 let rows=[{OrderID:1,B2B:'ABC',BloombergCode:'FAB UH',Side:1}],calls=0,release;
 const service=load('backend/server/src/lib/monitoringService.ts',{
 '../db/monitoringRepository':{MONITORING_ROW_CEILING:50000,findMonitoringCardDefinitions:async()=>[{id:'1',title:'Rejections',threshold:1,statusId:1,scheduleFrequencySeconds:5,frequentFromUtc:null,frequentToUtc:null,scheduleQuery:'test',detailedQuery:'test'}],executeMonitoringQuery:async()=>{calls++;return{rows,columns:Object.keys(rows[0]),truncated:false}}},
 '../db/enabledMarketsRepository':{getEnabledDmaMarkets:()=>new Promise(resolve=>release=()=>resolve({ids:new Set(),codes:new Set()})),filterRowsToEnabledDmaMarkets:rows=>rows}
 });
 await service.importMonitoringCards(['1']);service.updateImportedMonitoringCard('1',{activeFromUtc:'00:00',activeToUtc:'23:59',refreshSeconds:5});
 rows=[...rows,{OrderID:2,B2B:'ABC',BloombergCode:'FAB UH',Side:1}];
 // Make the saved baseline due without waiting for a real refresh interval.
 const realNow=Date.now;Date.now=()=>realNow()+10000;
 try{service.startMonitoringScheduler();await new Promise(resolve=>setTimeout(resolve,30));assert.ok(calls>=2,'SQL detection starts while market cleanup is unresolved');assert.equal(service.getMonitoringCard('1').newRowCount,1);assert.equal(service.getMonitoringCard('1').pendingAlertCount,1);}finally{Date.now=realNow;release();await service.stopMonitoringScheduler();fs.rmSync(dir,{recursive:true,force:true});}
 const orders=load('frontend/client/src/lib/rejectionOrders.ts');
 for(const side of ['Buy','B',1,'Sell','S',2]){const url=new URL(orders.rejectionOrdersPath({'B2B Broker Name':'ABC','BBG Code':'FAB UH',Side:side,MarketID:3},[]),'http://test');assert.equal(url.searchParams.get('orderSideId'),['Buy','B',1].includes(side)?'1':'2');assert.equal(url.searchParams.get('securitySearch'),'FAB UH');assert.equal(url.searchParams.has('marketId'),false);assert.equal(url.searchParams.has('rejectionReasonSearch'),false);}
 assert.equal(orders.rejectionOrdersPath({B2B:'ABC',Side:1},[]),null);
 console.log('Automatic detection survives blocked cleanup; new rejections alert without manual refresh; related orders retain broker/security/side and allow later successful orders.');
})().catch(e=>{console.error(e);process.exitCode=1});
