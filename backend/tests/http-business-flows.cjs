const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'portal-http-tests-'));for(const [name,file] of [['TEAM_TASKS_FILE','tasks.json'],['USER_SETTINGS_FILE','settings.json'],['MONITORING_STATE_FILE','monitor.json']])process.env[name]=path.join(temp,file);
 const sqlType=()=>({});sqlType.MAX=-1;const sql={Int:sqlType,NVarChar:sqlType,VarChar:sqlType};
 const {createApp}=load('backend/server/src/app.ts',{'mssql/msnodesqlv8':sql,'../db/enabledMarketsRepository':{getEnabledDmaMarkets:async()=>({ids:new Set([1,2,3,4,5,6]),codes:new Set()})}});const app=createApp(),server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port;let token;const request=async(p,body,method='GET',useToken=true)=>fetch(base+p,{method,headers:{...(useToken&&token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body!==undefined?JSON.stringify(body):undefined});
 try{
 assert.equal((await request('/api/screens/tasks')).status,401);let res=await request('/api/auth/dev-login',{email:'admin@dma.local'},'POST');assert.equal(res.status,200);let login=await res.json();token=login.token;assert.equal(res.headers.get('x-powered-by'),null);assert.ok(res.headers.get('x-request-id'));assert.equal(res.headers.get('cache-control'),'no-store');
 const ordersPage = async page => (await (await request('/api/screens/orders?source=today&pageSize=5&page='+page+'&sortKey=quantity&sortDirection=asc')).json()).data;
 const sortedOrders = [...await ordersPage(1), ...await ordersPage(2)];
 assert.ok(sortedOrders.length > 5, 'sorting fixture must span pages');
 for (let index=1;index<sortedOrders.length;index++) assert.ok(sortedOrders[index-1].quantity<=sortedOrders[index].quantity, 'global quantity order across page boundary');
 const roleUrl='/api/screens/access-control/role-matrix';const original=(await (await request(roleUrl)).json()).data[0];res=await request(roleUrl,{et_member:{orders:false,'invalid-screen':true}},'PUT');assert.equal(res.status,400);assert.deepEqual((await (await request(roleUrl)).json()).data[0],original);
 const previousRoutingWrites=process.env.ROUTING_WRITES_ENABLED;process.env.ROUTING_WRITES_ENABLED='false';
 assert.equal((await request('/api/screens/router/configuration/rules',{router:'RorIn'},'PUT')).status,403,'Explicit disable blocks routing edits');
 assert.equal((await request('/api/screens/router/configuration/create',{brokerId:102472},'POST')).status,403,'Explicit disable blocks routing inserts');
 assert.equal((await request('/api/screens/local-brokers/manage/default',{isDefault:true},'POST')).status,403,'Explicit disable blocks local broker changes');
 if(previousRoutingWrites===undefined)delete process.env.ROUTING_WRITES_ENABLED;else process.env.ROUTING_WRITES_ENABLED=previousRoutingWrites;
 res=await request('/api/screens/tasks',{title:'Follow up rejection',description:'',assignee:'DMA Admin',priority:'normal',status:'todo',dueAtUtc:null,followUp:{mode:'after-hours',audience:'team',hours:5}},'POST');assert.equal(res.status,201);const task=(await res.json()).data[0];assert.equal(task.followUp.hours,5);
 res=await request('/api/screens/tasks/'+task.id,{...task,status:'done'},'PUT');assert.equal(res.status,200);assert.equal((await res.json()).data[0].nextFollowUpAtUtc,null);
 res=await request('/api/screens/user-settings',{savedViews:[{id:'x',name:'Orders',path:'/orders',screen:'orders',createdAtUtc:new Date().toISOString()},{id:'evil',name:'External',path:'//evil.example',screen:'orders',createdAtUtc:''}]},'PUT');assert.equal(res.status,200);assert.equal((await res.json()).data[0].savedViews.length,1);
 res=await request('/api/screens/overview');assert.equal(res.status,200);assert.ok((await res.json()).data[0].ordersToday>=0);
 res=await fetch(base+'/api/screens/tasks',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{broken'});assert.equal(res.status,400);
 const other=await (await request('/api/auth/dev-login',{email:'brokerage.support@dma.local'},'POST')).json();assert.ok(other.token);token=other.token;assert.equal((await request(roleUrl)).status,403);
 assert.equal((await request('/api/screens/router/configuration/rules',{router:'RorIn'},'PUT')).status,403,'Non-admin cannot edit routing rules');
 assert.equal((await request('/api/screens/router/configuration/create',{brokerId:102472},'POST')).status,403,'Non-admin cannot insert routing rules');
 for(const action of ['create','update','default','delete'])assert.equal((await request('/api/screens/local-brokers/manage/'+action,{},'POST')).status,403,'Non-admin cannot manage local brokers');
 assert.equal((await request('/api/screens/business-logic')).status,404);
 console.log('Passed: real HTTP auth, permission-update rollback, task create/complete, internal saved links, mock overview, malformed JSON and retired-route checks.');
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1});
