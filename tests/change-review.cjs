const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {describeChange,confirmChange}=load('client/src/lib/changeReview.ts');
 for(const [path,method,body] of [['/api/screens/tasks','GET'],['/api/auth/admin-login','POST',{password:'private'}],['/api/screens/monitoring/refresh','POST'],['/api/screens/access-control/database/connection','POST'],['/api/screens/user-settings','PUT',{monitoringView:{search:'test'}}]])assert.equal(describeChange(path,method,body),null);
 for(const [path,method] of [['/api/screens/tasks','POST'],['/api/screens/tasks/1','PUT'],['/api/screens/tasks/1','DELETE']])assert.equal(describeChange(path,method,{title:'Task'}),null);
 assert(describeChange('/api/screens/tasks-history','DELETE',{}),'task exemption does not match other screens');
 assert.equal(describeChange('/api/screens/local-brokers/manage/delete','POST',{}).action,'Delete');
 assert.equal(describeChange('/api/screens/access-control/client-list-groups','POST',{}).action,'Insert');
 for(const body of [{autoRefresh:{orders:{enabled:true}}},{savedViews:[{name:'My view'}]},{investigationItems:[]}])assert.equal(describeChange('/api/screens/user-settings','PUT',body),null);
 for(const action of ['acknowledge','mute'])assert.equal(describeChange(`/api/screens/monitoring/cards/1/${action}`,'POST',{}),null);
 for(const path of ['/api/screens/tasks/reminders/1/acknowledge','/api/screens/account-codes/search','/api/screens/account-codes/export','/api/screens/account-codes/coverage'])assert.equal(describeChange(path,'POST',{}),null);
 const diff=describeChange('/api/screens/router/configuration/rules','PUT',{before:{targetSystemId:3},after:{targetSystemId:2},expectedSource:{password:'hidden'}});
 assert.equal(diff.fields[0].value,'3 → 2');assert(!JSON.stringify(diff).includes('hidden'));
 const credentials=JSON.stringify(describeChange('/api/auth/admin-password','POST',{currentPassword:'PRIVATE-OLD',newPassword:'PRIVATE-NEW',nested:{secret:'PRIVATE-SECRET'}}));
 assert(!credentials.includes('PRIVATE-'));assert(credentials.includes('Hidden for privacy'));
 const mounted=[];
 class Node extends EventTarget {constructor(tag){super();this.tag=tag;this.children=[];this.textContent=''}setAttribute(){}append(...nodes){this.children.push(...nodes)}showModal(){mounted.push(this)}close(){this.dispatchEvent(new Event('close'))}remove(){const i=mounted.indexOf(this);if(i>=0)mounted.splice(i,1)}}
 global.document={createElement:tag=>new Node(tag),querySelector:()=>null,body:new Node('body')};global.window=new EventTarget();
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const buttons=node=>node.children.flatMap(c=>c.tag==='button'?[c]:buttons(c));
 const review=describeChange('/api/screens/router/configuration/rules','DELETE');
 const first=confirmChange(review),second=confirmChange(review);await tick();assert.equal(mounted.length,1);
 buttons(mounted[0]).find(b=>b.textContent==='Cancel').onclick();assert.equal(await first,false);await tick();assert.equal(mounted.length,1);
 buttons(mounted[0]).find(b=>b.textContent==='Confirm delete').onclick();assert.equal(await second,true);assert.equal(mounted.length,0);
 const controller=new AbortController(),aborted=confirmChange(review,controller.signal);await tick();controller.abort();assert.equal(await aborted,false);assert.equal(mounted.length,0);
 assert.equal(await confirmChange(review,undefined,()=>false),false);assert.equal(mounted.length,0);
 delete global.document;delete global.window;
 console.log('Passed: mutation classification, read/auth/filter exemptions, configuration review, before/after values, secret redaction, queued dialogs, cancel/confirm, abort and stale-session rejection.');
})().catch(error=>{console.error(error);process.exitCode=1});
