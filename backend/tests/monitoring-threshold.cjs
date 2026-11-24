const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 process.env.MONITORING_STATE_FILE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'threshold-')),'state.json');
 let rows=[];const row=id=>({OrderID:id,B2Broker:'Instanet',RejectReason:'No permission'});
 const definition={id:'1',title:'Rejects',threshold:3,statusId:1,isFrequentlyScheduled:true,scheduleFrequencySeconds:30,frequentFromUtc:null,frequentToUtc:null,scheduleDateTimeUtc:null,scheduleQuery:'SELECT',detailedQuery:'SELECT'};
 const monitor=load('backend/server/src/lib/monitoringService.ts',{'../db/enabledMarketsRepository':{getEnabledDmaMarkets:async()=>({ids:new Set(),codes:new Set()}),filterRowsToEnabledDmaMarkets:rows=>rows},'../db/monitoringRepository':{MONITORING_ROW_CEILING:50000,findMonitoringCardDefinitions:async()=>[definition],executeMonitoringQuery:async()=>({rows,columns:['OrderID','B2Broker','RejectReason'],truncated:false})}});
 await monitor.importMonitoringCards(['1']);
 rows=[row(1),row(2)];await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringEvents().length,0);assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,0);
 rows.push(row(3));await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringEvents().length,1);assert.equal(monitor.getMonitoringEvents()[0].muted,false);assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,1);
 monitor.updateImportedMonitoringCard('1',{threshold:4});assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,0);assert.equal(monitor.getMonitoringEvents()[0].thresholdSuppressed,true);assert.equal(monitor.getMonitoringEvents()[0].muted,true);
 monitor.updateImportedMonitoringCard('1',{threshold:3});assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,1);assert.equal(monitor.getMonitoringEvents()[0].muted,false);
 monitor.acknowledgeMonitoringCard('1');rows=[row(4)];await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringEvents().length,1);assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,0);
 monitor.updateImportedMonitoringCard('1',{notificationRules:[{column:'B2Broker',value:'Instanet',match:'equals',priority:'star'}]});await monitor.refreshMonitoringCard('1',true);rows.push(row(5));await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringEvents().length,1);
 monitor.muteMonitoringCard('1','today');rows.push(row(6));await monitor.refreshMonitoringCard('1',true);const star=monitor.getMonitoringEvents().find(e=>e.priority==='star');assert.ok(star);assert.equal(star.muted,false);assert.equal(star.thresholdSuppressed,false);
 monitor.acknowledgeMonitoringCard('1');monitor.updateImportedMonitoringCard('1',{threshold:0,notificationRules:[]});rows=[];await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,0);rows=[row(7)];await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringCard('1').pendingAlertCount,1);
 const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup}=require('../../frontend/client/node_modules/react-dom/server');
 global.window={};let suppressed=true,calls=0,captured;
 const {MonitoringAlertsProvider,useMonitoringAlerts}=load('frontend/client/src/context/MonitoringAlertsContext.tsx',{
  'react-router-dom':{useNavigate:()=>()=>{}},
  '@tanstack/react-query':{useQueryClient:()=>({}),useQuery:options=>options.queryKey[0]==='api-rejected-orders'?({isPending:false,data:{configured:true,data:[],totalCount:0,reportedCount:0,warnings:[],lastUpdatedUtc:null}}):({isPending:false,data:{data:calls++%2===0?[{id:'1'}]:[{id:'event',cardId:'1',acknowledgedAtUtc:null,thresholdSuppressed:suppressed}]}})},
  '../api/screens/monitoring':{},'../api/screens/portalApis':{},'../lib/alerts':{inQuietHours:()=>false},'../lib/permissions':{canAccessScreen:()=>true},'../lib/monitoringEvent':{},'./AuthContext':{useAuth:()=>({user:{id:'admin',role:'admin'}})},'./AlertsContext':{useAlertsStore:()=>({notifyPrefs:{sound:false,quietFrom:'22:00',quietTo:'07:00'}})}
 });
 function Read(){captured=useMonitoringAlerts();return null;}
 renderToStaticMarkup(React.createElement(MonitoringAlertsProvider,null,React.createElement(Read)));assert.equal(captured.pendingEvents.length,0);assert.equal(captured.cards[0].pendingAlertCount,0);
 suppressed=false;renderToStaticMarkup(React.createElement(MonitoringAlertsProvider,null,React.createElement(Read)));assert.equal(captured.pendingEvents.length,1);assert.equal(captured.cards[0].pendingAlertCount,1);delete global.window;
 await monitor.flushMonitoringState();console.log('Passed: below/equal thresholds, live threshold edits, falling counts, Star threshold enforcement/mute override and zero threshold with nonempty results.');
})().catch(e=>{console.error(e);process.exitCode=1});
