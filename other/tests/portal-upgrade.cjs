const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createRequire}=require('node:module');
const ts=require('../../frontend/client/node_modules/typescript');
function loadTS(relative,mocks={},cache=new Map()) {
 const filename=path.resolve(relative);if(cache.has(filename))return cache.get(filename);
 const module={exports:{}};cache.set(filename,module.exports);
 const localRequire=createRequire(filename);
 const requireFn=name=>Object.hasOwn(mocks,name)?mocks[name]:name.startsWith('.')?loadTS(path.resolve(path.dirname(filename),name)+(fs.existsSync(path.resolve(path.dirname(filename),name)+'.ts')?'.ts':'.tsx'),mocks,cache):localRequire(name);
 const output=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,esModuleInterop:true,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 new Function('require','module','exports',output)(requireFn,module,module.exports);cache.set(filename,module.exports);return module.exports;
}
(async()=>{
 const fix=loadTS('frontend/client/src/lib/fixParser.ts');const soh='\x01';
 const messages=[
 '8=FIXT.1.1|9=183|35=D|49=DFM_OMS|56=FixOutBoundRouter|34=646|50=EFGHT14|52=20260806-08:53:57.324|1128=8|11=152777970000|1=66655590|55=DEPA|762=210|54=1|60=20260806-08:53:57|38=1|40=2|44=0.330000|59=3|10=155|',
 '8=FIXT.1.1|9=336|35=8|49=FixOutBoundRouter|56=DFM_OMS|34=775|57=EFGHT14|52=20260806-08:53:57.417|1128=8|37=202608060397604735|198=202608060397604735|11=152777970000|453=2|448=HSBC|447=C|452=4|448=0070637150|447=C|452=38|17=2832|150=0|39=0|1=0066655590|55=DEPA|48=236|22=M|762=210|54=1|38=1|40=2|44=0.330|59=3|18=q|151=1|14=0|60=20260806-08:53:57.742150|10=139|',
 '8=FIXT.1.1|9=404|35=8|49=FixOutBoundRouter|56=DFM_OMS|34=776|57=EFGHT14|52=20260806-08:53:57.419|1128=8|37=202608060397604735|198=202608060397604735|11=152777970000|453=2|448=HSBC|447=C|452=4|448=0070637150|447=C|452=38|17=2833|150=F|39=2|1=0066655590|64=20260810|55=DEPA|48=236|22=M|762=210|54=1|38=1|40=2|44=0.330|59=3|18=q|32=1|31=0.330|151=0|14=1|75=20260806|60=20260806-08:53:57.742150|1057=Y|880=202608060036680882|10=109|'];
 const pasted=messages.map((message,index)=>`| ${message.replaceAll('|',soh)} ${index===2?'<br><br>':' ' } |`).join('\n| --- |\n');
 const parsed=fix.parseFixText('pasted',pasted);assert.equal(parsed.messages.length,3);assert.deepEqual(parsed.messages.map(item=>item.messageType),['D','8','8']);assert.equal(fix.getFixTagValue(parsed.messages[2].raw,'10'),'109');assert.equal(parsed.messages[2].orderStatus,'2');assert.equal(parsed.messages[2].clOrdId,'152777970000');assert.equal(fix.parseFixText('pipes',messages.join('')).messages.length,3);
 assert.equal(fix.parseFixText('log',`OUT 20260806-08:53:57.324 ${messages[0]}`).messages[0].direction,'OUT');
 const rules=loadTS('backend/server/src/lib/monitoringRules.ts');
 const conditions=[{column:'b2broker',value:'instanet',match:'contains',groupId:'star',priority:'star'},{column:'Reject Reason',value:'no',match:'contains',groupId:'star',priority:'star'}];
 assert.equal(rules.notificationPriority({B2Broker:'Instanet2',RejectReason:'No permission'},conditions),'star');assert.equal(rules.notificationPriority({B2Broker:'Other',RejectReason:'No permission'},conditions),'none');assert.equal(rules.notificationPriority({B2Broker:'Instanet2',RejectReason:'Accepted'},conditions),'none');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dma-upgrade-tests-'));process.env.TEAM_TASKS_FILE=path.join(temp,'tasks.json');process.env.MONITORING_STATE_FILE=path.join(temp,'monitoring.json');
 const tasks=require('../../backend/server/dist/lib/taskService');
 const base={title:'Investigate reject',description:'',assignee:'Admin',priority:'normal',status:'todo',dueAtUtc:null};
 const teamFollowUp={mode:'hourly',audience:'team',userId:null,hours:1,atUtc:null};
 const task=await tasks.createTeamTask({...base,followUp:teamFollowUp},{userId:'a',displayName:'A',email:'a@local'});
 const due=Date.parse(task.nextFollowUpAtUtc);await tasks.processTaskFollowUps(due+1);
 assert.equal(tasks.listTaskReminders('a').length,1);assert.equal(tasks.listTaskReminders('b').length,1);
 const reminder=tasks.listTaskReminders('a')[0];await tasks.acknowledgeTaskReminder(reminder.id,'a');assert.equal(tasks.listTaskReminders('a').length,0);assert.equal(tasks.listTaskReminders('b').length,1);
 await tasks.processTaskFollowUps(due+3*3600000+1);assert.equal(tasks.listTaskReminders('a').length,1);assert.ok(Date.parse(tasks.listTeamTasks()[0].nextFollowUpAtUtc)>due+3*3600000+1);
 const personal=await tasks.createTeamTask({...base,followUp:{mode:'after-hours',audience:'user',userId:'a',hours:5,atUtc:null}},{userId:'a',displayName:'A',email:'a@local'});await tasks.processTaskFollowUps(Date.parse(personal.nextFollowUpAtUtc));const personalReminder=tasks.listTaskReminders('a').find(item=>item.taskId===personal.id);assert.ok(personalReminder);assert.equal(tasks.listTaskReminders('b').some(item=>item.taskId===personal.id),false);assert.equal(await tasks.acknowledgeTaskReminder(personalReminder.id,'b'),false);
 await tasks.updateTeamTask(personal.id,{...base,status:'done',followUp:personal.followUp});assert.equal(tasks.listTaskReminders('a').some(item=>item.taskId===personal.id),false);assert.equal(tasks.listTeamTasks().find(item=>item.id===personal.id).nextFollowUpAtUtc,null);
 assert.equal(tasks.nextRecurringFollowUp({mode:'date'},due,due+1),null);
 let resultRows=[{B2Broker:'Normal',Security:'FAB',RejectReason:'No permission',OrderID:1,Interval:2}];
 const definition={id:'1',title:'Rejected orders',threshold:1,statusId:1,isFrequentlyScheduled:true,scheduleFrequencySeconds:5,frequentFromUtc:null,frequentToUtc:null,scheduleDateTimeUtc:null,scheduleQuery:'SELECT',detailedQuery:'SELECT'};
 const monitor=loadTS('backend/server/src/lib/monitoringService.ts',{'../db/monitoringRepository':{MONITORING_ROW_CEILING:50000,findMonitoringCardDefinitions:async()=>[definition],listMonitoringCardDefinitions:async()=>[definition],executeMonitoringQuery:async()=>({columns:Object.keys(resultRows[0]),rows:resultRows,truncated:false})},'../db/enabledMarketsRepository':{getEnabledDmaMarkets:async()=>[],filterRowsToEnabledDmaMarkets:rows=>rows}});
 await monitor.importMonitoringCards(['1']);assert.equal(monitor.getMonitoringEvents().length,0);
 monitor.muteMonitoringCard('1','today');resultRows=[...resultRows,{...resultRows[0],OrderID:2}];await monitor.refreshMonitoringCard('1',true);
 const muted=monitor.getMonitoringEvents()[0];assert.equal(muted.muted,true);assert.equal(muted.acknowledgedAtUtc,null);monitor.acknowledgeMonitoringCard('1',{userId:'a',displayName:'A'},muted.id);assert.ok(monitor.getMonitoringEvents().find(item=>item.id===muted.id).acknowledgedAtUtc);
 monitor.updateImportedMonitoringCard('1',{notificationRules:conditions,acknowledgementMode:'individual'});await monitor.refreshMonitoringCard('1',true);resultRows=[...resultRows,{B2Broker:'Instanet2',Security:'DEPA',RejectReason:'No permission',OrderID:3,Interval:0}];await monitor.refreshMonitoringCard('1',true);const star=monitor.getMonitoringEvents().find(item=>item.priority==='star');assert.ok(star);assert.equal(star.muted,false);assert.equal(star.alertMode,'sound');monitor.acknowledgeMonitoringCard('1',{userId:'a',displayName:'A'},star.id);const ack=loadTS('backend/server/src/lib/monitoringAcknowledgement.ts');assert.ok(ack.acknowledgedFor(monitor.getMonitoringEvents().find(item=>item.id===star.id),'a'));assert.equal(ack.acknowledgedFor(monitor.getMonitoringEvents().find(item=>item.id===star.id),'b'),null);
 const before=monitor.getMonitoringEvents().length;resultRows=resultRows.map(row=>({...row,Interval:row.Interval+1}));await monitor.refreshMonitoringCard('1',true);assert.equal(monitor.getMonitoringEvents().length,before);assert.equal(monitor.getMonitoringCard('1').rowFirstSeenAtUtc.length,resultRows.length);
 console.log('Passed: FIX sample + pasted formats; grouped Star rules; task schedule, audience and acknowledgements; muted new rows; Star override; per-user acknowledgement; interval refresh stability.');
})().catch(error=>{console.error(error);process.exitCode=1;});
