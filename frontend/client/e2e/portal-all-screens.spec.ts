import {test,expect,type Page} from '@playwright/test';
import {fork,type ChildProcess} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {referenceFixture} from './referenceFixtures';

// Share one isolated API process per project instead of forking one for every URL.
test.describe.configure({mode:'default'});

let fixture:ChildProcess;
let apiBase:string;
let session:{token:string;user:{id:string;[key:string]:unknown}};
const pendingRequests=new WeakMap<Page,{count:number}>();
test.beforeAll(async()=>{
 fixture=fork(fileURLToPath(new URL('../../../other/tests/helpers/browser-demo-server.cjs',import.meta.url)),[],{stdio:['ignore','ignore','inherit','ipc']});
 apiBase=await new Promise<string>((resolve,reject)=>{
  fixture.once('message',(message:unknown)=>resolve((message as {url:string}).url));
  fixture.once('exit',code=>reject(Error(`Browser API fixture exited ${code}`)));
 });
 const response=await fetch(`${apiBase}/api/auth/dev-login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@dma.local'})});
 session=await response.json();
});
test.afterAll(()=>fixture?.kill());
test.beforeEach(async({page})=>{
 const pending={count:0};pendingRequests.set(page,pending);
 await page.addInitScript(value=>{
  sessionStorage.setItem('dma-portal.token',value.token);
  localStorage.setItem('dma-portal.user',JSON.stringify({...value.user,isSuperAdmin:true}));
  localStorage.setItem(`dma.ux.onboarding:${value.user.id}`,'done');
 },session);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/auth/config')return route.fulfill({json:{mode:'demo'}});
  if(url.pathname==='/api/auth/me')return route.fulfill({json:{user:{...session.user,isSuperAdmin:true}}});
  const reference=referenceFixture(url);
  if(reference!==undefined)return route.fulfill({json:reference});
  pending.count+=1;
  try{
   const response=await route.fetch({url:`${apiBase}${url.pathname}${url.search}`,headers:{...route.request().headers(),authorization:`Bearer ${session.token}`}});
   await route.fulfill({response});
  }finally{pending.count-=1;}
 });
});

const screens=[
 ['Home','/'],['DMA Orders','/orders'],['Force-cancel preparation','/force-cancel'],
 ['Card Monitor','/monitoring'],['Team Tasks','/tasks'],['Investigation','/investigation'],
 ['DMA Trade Analysis','/analysis'],['Broker & Client Analysis','/broker-client-analysis'],
 ['Broker & Client History','/broker-client-analysis/historical'],['ATDL Trade Analysis','/atdl-analysis'],
 ['DMA Performance','/performance'],['Inbound Router','/router'],['Routing Rules','/router/rules'],
 ['B2B Brokers','/router/brokers'],['FIX Parser','/fix-parser'],['Service Monitoring','/service-monitoring'],
 ['B2Broker Workspace','/b2broker'],['Local Brokers','/local-brokers'],['DMA Securities','/securities'],
 ['Clients & Account Codes','/codes'],['Manage Services','/service-management'],
 ['Screen permissions','/access-control?section=permissions'],['Broker groups','/access-control?section=groups'],
 ['Cards & alerts','/access-control?section=monitoring'],['Refresh schedules','/access-control?section=refresh'],
 ['APIs & integrations','/access-control?section=apis'],['Users & sign-in','/access-control?section=users'],
 ['Database','/access-control?section=database'],['Order journey','/orders/7000001/journey?source=today'],
] as const;

for(const [name,path] of screens)test(`V2 full portal: ${name}`,async({page},testInfo)=>{
 const failures:string[]=[];page.on('pageerror',error=>failures.push(error.message));
 await page.goto(path);
 await expect(page.locator('.v2-shell')).toBeVisible();
 await expect(page.locator('.v2-page')).toHaveAttribute('data-route',new URL(path,'http://portal.local').pathname);
 await expect(page.locator('.v2-page h1').first()).toBeVisible();
 await expect.poll(()=>pendingRequests.get(page)?.count,{timeout:15000}).toBe(0);
 await expect(page.locator('.v2-page .skeleton')).toHaveCount(0,{timeout:15000});
 await expect(page.locator('.v2-page')).not.toContainText(/Something went wrong|Cannot read properties|An unexpected error occurred/);
 expect(failures).toEqual([]);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow,`${name} must keep scrolling inside its data containers`).toBeLessThanOrEqual(1);
 if(path.startsWith('/access-control')){
  const navigation=await page.getByRole('navigation',{name:'Access Control sections'}).boundingBox();
  expect(navigation?.height,'Administration navigation must leave room for the selected section').toBeLessThan(360);
 }
 if(process.env.CAPTURE_V2_SCREENSHOTS==='1'&&['DMA Trade Analysis','B2Broker Workspace','FIX Parser','Screen permissions','Home'].includes(name)){
  await page.screenshot({path:`../../../other/docs/screenshots/v2-all-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${testInfo.project.name}.png`,fullPage:true,scale:'css'});
 }
});

for(const path of ['/analysis','/atdl-analysis','/broker-client-analysis'])test(`V2 analysis tabs remain usable: ${path}`,async({page})=>{
 const failures:string[]=[];page.on('pageerror',error=>failures.push(error.message));
 await page.goto(path);
 await expect(page.getByRole('tab').first()).toBeVisible();
 const tabs=page.getByRole('tab');
 const names=await tabs.allTextContents();
 for(let index=0;index<names.length;index++){
  await tabs.nth(index).click();
  await expect(tabs.nth(index)).toHaveAttribute('aria-selected','true');
  await expect.poll(()=>pendingRequests.get(page)?.count,{timeout:15000}).toBe(0);
  await expect(page.locator('.v2-page .skeleton')).toHaveCount(0);
  await expect(page.locator('.portal-screen-error')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),names[index]).toBeLessThanOrEqual(1);
 }
 expect(failures).toEqual([]);
});

test('V2 navigation retains workspace tools and uses one shell across screens',async({page})=>{
 test.skip(test.info().project.name!=='chromium','Desktop navigation contract; mobile routes are covered separately.');
 await page.goto('/analysis');
 await expect(page.getByRole('heading',{name:'DMA Trade Analysis',exact:true})).toBeVisible();
 await page.getByLabel('Workspace tools',{exact:true}).click();
 await expect(page.getByRole('button',{name:'Compact table density'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Views',exact:true})).toBeVisible();
 await page.getByLabel('Workspace tools',{exact:true}).click();
 await page.getByRole('link',{name:'DMA Securities',exact:true}).click();
 await expect(page).toHaveURL(/\/securities$/);
 await expect(page.locator('.v2-shell')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'DMA Securities',exact:true})).toBeVisible();
});

test('V2 reference failure offers recovery instead of an endless loading state',async({page})=>{
 let unavailable=true;
 await page.route('**/api/screens/securities/reference',route=>unavailable?route.fulfill({status:503,json:{error:'Fixture reference unavailable'}}):route.fulfill({json:referenceFixture(new URL(route.request().url()))}));
 await page.goto('/securities');
 const error=page.getByRole('alert').filter({hasText:'Security reference data is unavailable'});
 await expect(error).toBeVisible();
 await expect(page.locator('.v2-page .skeleton')).toHaveCount(0);
 unavailable=false;
 await error.getByRole('button',{name:'Retry',exact:true}).click();
 await expect(error).toHaveCount(0);
 await expect(page.getByRole('cell',{name:'DEMO0 EY Security ID 800001',exact:true})).toBeVisible();
});

test('V2 broker detail tabs retain the selected connection',async({page})=>{
 await page.goto('/b2broker?b2bBrokerId=102000');
 await expect(page.locator('.broker-hero h2')).toHaveText('DEMO-BROKER-1');
 const tabs=page.locator('.broker-detail').getByRole('tab');
 const count=await tabs.count();
 expect(count).toBeGreaterThan(3);
 for(let index=0;index<count;index++){
  await tabs.nth(index).click();
  await expect(tabs.nth(index)).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.portal-screen-error')).toHaveCount(0);
 }
 await expect(page.locator('.broker-hero h2')).toHaveText('DEMO-BROKER-1');
});

test('V2 FIX Parser supports its message, latency and journey views',async({page})=>{
 const failures:string[]=[];page.on('pageerror',error=>failures.push(error.message));
 await page.goto('/fix-parser');
 await page.getByRole('button',{name:'Load synthetic two-log sample'}).click();
 const tabs=page.getByRole('tablist',{name:'FIX parser view'}).getByRole('tab');
 for(let index=0;index<3;index++){
  await tabs.nth(index).click();
  await expect(tabs.nth(index)).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.portal-screen-error')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 }
 expect(failures).toEqual([]);
});


test('compact Local Brokers keeps filters visible and navigation scroll vertical',async({page})=>{
 await page.setViewportSize({width:1280,height:720});
 await page.goto('/local-brokers');
 const filters=page.locator('.local-brokers-page .operations-filters');
 await expect(filters).toHaveAttribute('open','');
 await expect(page.getByRole('searchbox',{name:'Search brokers or markets'})).toBeVisible();
 await expect(page.locator('.local-brokers-summary')).toHaveCount(0);
 await expect(page.getByText('Read only',{exact:true})).toBeVisible();
 const navigation=page.locator('.v2-sidebar__groups');
 expect(await navigation.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);
 await navigation.evaluate(element=>element.scrollTop=element.scrollHeight);
 expect(await navigation.evaluate(element=>element.scrollTop)).toBeGreaterThan(0);
});

test('B2B connections share verified broker and fund-manager groups',async({page})=>{
 await page.route('**/api/screens/broker-identities',route=>route.fulfill({json:{data:[1,2,3].map(index=>({code:`DEMO-BROKER-${index}`,internationalBrokerId:1,adviserId:index===3?3:2,internationalBrokerName:'Verified broker',adviserName:index===3?'Other fund':'Shared fund'}))}}));
 await page.goto('/b2broker');
 const shared=page.locator('.broker-connection-group').filter({has:page.getByText('Shared fund',{exact:true})});
 await expect(shared.locator('.broker-directory__item')).toHaveCount(2);
 await expect(shared).toContainText('DEMO-BROKER-1');
 await expect(shared).toContainText('DEMO-BROKER-2');
 await expect(page.locator('.broker-connection-group').filter({has:page.getByText('Other fund',{exact:true})}).locator('.broker-directory__item')).toHaveCount(1);
});


test('shared table toolbar searches loaded rows and fullscreen preserves column settings',async({page})=>{
 await page.route('**/api/screens/tasks',route=>route.fulfill({json:{data:['Alpha','Beta'].map((name,index)=>({id:`fixture-${index}`,title:`Toolbar ${name}`,description:'Synthetic task',assignee:'Fixture operator',priority:'normal',status:'todo',dueAtUtc:null,createdById:session.user.id,createdByName:'Fixture operator',createdByEmail:'fixture@invalid.test',createdAtUtc:'2026-11-15T08:00:00Z',updatedAtUtc:'2026-11-15T08:00:00Z',completedAtUtc:null})),warnings:[]}}));
 await page.goto('/tasks');
 const panel=page.locator('.workspace-table-panel').first();
 await expect(panel.getByRole('button',{name:'Fullscreen',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'Fullscreen',exact:true}).click();
 await expect(panel).toHaveAttribute('data-table-fullscreen','true');
 expect(await page.evaluate(()=>Boolean(document.fullscreenElement))).toBe(true);
 await expect(panel.locator('th.portal-cell-pinned-left').first()).toBeVisible();
 await expect(panel.locator('th.portal-cell-pinned-right').first()).toBeVisible();
 const search=panel.getByRole('searchbox',{name:/Find in .* loaded rows/});
 await search.fill('Toolbar Alpha');
 await expect(panel.locator('tbody tr').filter({hasText:'Toolbar Alpha'})).toHaveCount(1);
 await expect(panel.locator('tbody tr').filter({hasText:'Toolbar Beta'})).toHaveCount(0);
 await search.fill('nonexistent-unique-task-xyz');
 await expect(panel.getByText('No matching rows',{exact:true})).toBeVisible();
 await search.fill('');
 await panel.getByRole('button',{name:'Columns',exact:true}).click();
 const columnDialog=page.getByRole('dialog',{name:'Arrange table columns'});
 await expect(columnDialog.getByRole('searchbox',{name:'Find a column'})).toBeVisible();
 await expect(columnDialog.getByRole('button',{name:'Pin first column'})).toBeVisible();
 await columnDialog.getByRole('button',{name:'Done',exact:true}).click();
 await panel.locator('.portal-table-export>summary').click();
 await expect(panel.getByRole('button',{name:'Loaded rows · visible columns'})).toBeVisible();
 await panel.locator('.portal-table-export>summary').click();
 await panel.getByRole('button',{name:'Exit fullscreen'}).click();
 await expect(panel).not.toHaveAttribute('data-table-fullscreen','true');
 await expect(panel.getByRole('button',{name:'Fullscreen',exact:true})).toBeFocused();
 await panel.getByRole('button',{name:'Fullscreen',exact:true}).click();
 await panel.getByRole('button',{name:'Edit',exact:true}).first().click();
 await expect(panel).not.toHaveAttribute('data-table-fullscreen','true');
 await expect(page.getByRole('button',{name:'Save changes',exact:true})).toBeVisible();
});


test('Manage Services supports unauthenticated session JSON endpoints',async({page})=>{
 let tested=false;
 await page.route('**/api/screens/service-management/test',async route=>{
  const payload=route.request().postDataJSON();expect(payload.sourceType).toBe('session-json');expect(payload.tokenEnv).toBe('');expect(payload.metric).toBe('');tested=true;
  await route.fulfill({json:{value:null,status:'inactive'}});
 });
 await page.goto('/service-management');
 await page.getByRole('button',{name:'+ Add service',exact:true}).click();
 await page.getByRole('combobox',{name:'Endpoint format'}).selectOption('session-json');
 await page.getByRole('textbox',{name:'Service name',exact:true}).fill('ADX session');
 await page.getByRole('textbox',{name:'Endpoint URL',exact:true}).fill('https://session.internal/status');
 await expect(page.getByRole('textbox',{name:'Metric name',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Test endpoint',exact:true}).click();
 await expect(page.getByText('Outside session · no alert',{exact:true})).toBeVisible();
 expect(tested).toBe(true);
});


test('super administrator manages desks and user assignments use the live catalog',async({page})=>{
 let desks=[{id:'egypt',name:'Egypt',scopes:['egypt'],revision:'one'}];
 await page.route('**/api/admin/users',route=>route.fulfill({json:{users:[{id:'fixture-user',username:'fixture@invalid.test',displayName:'Fixture user',role:'et_member',desks:['egypt'],canRevealNin:false,enabled:true,subject:null,revision:'one'}]}}));
 await page.route('**/api/admin/desks**',async route=>{
  const request=route.request(),method=request.method();
  if(method==='GET')return route.fulfill({json:{desks}});
  if(method==='DELETE'){desks=desks.filter(desk=>desk.id==='egypt');return route.fulfill({status:204});}
  const body=request.postDataJSON();const next={id:method==='POST'?'custom':request.url().split('/').at(-1)!,...body,revision:'two'};
  desks=[...desks.filter(desk=>desk.id!==next.id),next];await route.fulfill({json:next});
 });
 await page.goto('/access-control?section=users');
 await expect(page.getByRole('button',{name:'Delete desk Egypt',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Add desk',exact:true}).click();
 const editor=page.getByRole('form',{name:'Desk editor'});
 await editor.getByRole('textbox',{name:'Desk name',exact:true}).fill('Regional operations');
 await editor.getByRole('checkbox',{name:'GCC',exact:true}).check();
 await editor.getByRole('button',{name:'Save desk',exact:true}).click();
 await page.getByRole('button',{name:'Edit desk Regional operations',exact:true}).click();
 await editor.getByRole('textbox',{name:'Desk name',exact:true}).fill('Execution desk');
 await editor.getByRole('button',{name:'Save desk',exact:true}).click();
 await page.getByRole('button',{name:'Add AD user',exact:true}).click();
 await expect(page.getByRole('checkbox',{name:'Execution desk',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('button',{name:'Delete desk Execution desk',exact:true}).click();
 await expect(page.getByRole('button',{name:'Edit desk Execution desk',exact:true})).toHaveCount(0);
});

test('super administrator approves and tests an API directly in Manage Services',async({page})=>{
 const url='https://session.internal/status';let approvals:{url:string;actorId:string;atUtc:string;revision:string}[]=[];let tested=false,saved=false;
 await page.route('**/api/screens/service-management**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(request.method()==='GET')return route.fulfill({json:{services:[],events:[],categories:[],approvedEndpoints:approvals,lastUpdatedUtc:'2026-11-15T10:00:00Z'}});
  const body=request.postDataJSON();
  if(path.endsWith('/endpoints/approve')){expect(body.url).toBe(url);approvals=[{url,actorId:'local-superadmin',atUtc:'2026-11-15T10:00:00Z',revision:'fixture'}];return route.fulfill({json:approvals[0]});}
  if(path.endsWith('/test')){expect(approvals).toHaveLength(1);expect(body.url).toBe(url);expect(body.tokenEnv).toBe('');tested=true;return route.fulfill({json:{value:.5,status:'reconnecting'}});}
  saved=true;return route.fulfill({json:{...body,id:'fixture',revision:1}});
 });
 await page.goto('/service-management');
 await page.getByRole('button',{name:'+ Add service',exact:true}).click();
 await page.getByRole('textbox',{name:'Service name',exact:true}).fill('ADX sessions');
 await page.getByRole('textbox',{name:'Endpoint URL',exact:true}).fill(url);
 await page.getByRole('button',{name:'Approve this endpoint',exact:true}).click();
 await expect(page.getByText('This exact endpoint is approved. You can test and save it now.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Test endpoint',exact:true}).click();
 await expect(page.getByText('Endpoint checked · value 0.5 · Reconnecting',{exact:true})).toBeVisible();
 expect(tested).toBe(true);
 await page.getByRole('button',{name:'Save service',exact:true}).click();
 await expect.poll(()=>saved).toBe(true);
});


test('session state/type translations are editable only in Manage Services without confirmation popups',async({page})=>{
 const raw=[['Client','EFGEXE','ATRLON',1],['2','InBoundRouterDMAROR','DMAROR',2],['1','InBoundRouterBrokergeROR','BrokerageROR',2],['4','InBoundRouterSSnCROR','SSnCROR',2],['3','InBoundRouterCareROR','CareROR',2]];
 let saved=false;
 await page.route('**/api/screens/service-management**',async route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{services:[],events:[],categories:[],approvedEndpoints:[],lastUpdatedUtc:'2026-11-15T10:00:00Z'}});
  const body=route.request().postDataJSON();
  if(new URL(route.request().url()).pathname.endsWith('/test')){
   const mapped=body.stateMappings?.['4'];const status=mapped?.status??'unavailable';
   return route.fulfill({json:{value:status==='connected'?1:null,status,sessions:raw.map(([key,sender,target,type])=>({key,sender,target,type,state:4,name:`${sender} → ${target}`,stateLabel:mapped?.label??'State 4 (unmapped)',typeLabel:body.typeMappings?.[String(type)]??`Type ${type}`,isSessionTime:true,isUsingSchedule:true,inSeqNum:2416,outSeqNum:8594,status,error:null}))}});
  }
  expect(body.stateMappings['4']).toEqual({label:'Logged on',status:'connected'});expect(body.typeMappings['1']).toBe('Client connection');expect(body.typeMappings['2']).toBe('Router connection');saved=true;
  return route.fulfill({json:{...body,id:'fixture',revision:1}});
 });
 await page.goto('/service-management');
 await page.getByRole('button',{name:'+ Add service',exact:true}).click();
 await page.getByRole('combobox',{name:'Endpoint format'}).selectOption('session-json');
 await page.getByRole('textbox',{name:'Service name',exact:true}).fill('ROR sessions');
 await page.getByRole('textbox',{name:'Endpoint URL',exact:true}).fill('https://session.internal/status');
 await page.getByRole('button',{name:'Test endpoint',exact:true}).click();
 await expect(page.getByText('5 sessions · Monitoring unavailable',{exact:true})).toBeVisible();
 await page.getByText('State & type names and alerts',{exact:true}).click();
 await page.getByRole('button',{name:'Import observed codes',exact:true}).click();
 await page.getByRole('textbox',{name:'State 4 name',exact:true}).fill('Logged on');
 await page.getByRole('combobox',{name:'State 4 behavior',exact:true}).selectOption('connected');
 await page.getByRole('textbox',{name:'Type 1 name',exact:true}).fill('Client connection');
 await page.getByRole('textbox',{name:'Type 2 name',exact:true}).fill('Router connection');
 await page.getByRole('button',{name:'Test endpoint',exact:true}).click();
 await expect(page.getByText('5 sessions · Connected',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

 await page.getByRole('button',{name:'Save service',exact:true}).click();
 await expect.poll(()=>saved).toBe(true);
 await expect(page.locator('.portal-change-review')).toHaveCount(0);
});

test('Service Monitoring shows every sender-target session and is read only',async({page})=>{
 const sessions=[['Client','EFGEXE','ATRLON',1],['2','InBoundRouterDMAROR','DMAROR',2],['1','InBoundRouterBrokergeROR','BrokerageROR',2],['4','InBoundRouterSSnCROR','SSnCROR',2],['3','InBoundRouterCareROR','CareROR',2]].map(([key,sender,target,type],index)=>({id:`session-${index}`,parentServiceId:'ROR',apiName:'ROR API',key,sender,target,type,state:4,stateLabel:'Logged on',typeLabel:type===1?'Client connection':'Router connection',name:`${sender} → ${target}`,isSessionTime:index!==4,isUsingSchedule:true,inSeqNum:2416,outSeqNum:8594,category:'Routers',status:index===4?'inactive':'connected',value:4,intervalSeconds:5,reminderSeconds:60,allDay:true,timeZone:'UTC',sound:false,notifications:false,sinceUtc:'2026-11-15T10:00:00Z',checkedAtUtc:'2026-11-15T10:00:00Z',history:[],error:null,incidentId:null,ack:null}));
 await page.route('**/api/screens/service-monitoring',route=>route.fulfill({json:{services:sessions,events:[],categories:['Routers'],lastUpdatedUtc:'2026-11-15T10:00:00Z'}}));
 await page.goto('/service-monitoring');
 await expect(page.locator('.service-tile')).toHaveCount(5);
 await expect(page.getByRole('heading',{name:'EFGEXE → ATRLON',exact:true})).toBeVisible();
 await expect(page.locator('.service-tile').last()).toContainText('No');
 await expect(page.locator('.service-tile').first()).toContainText('Client connection');
 await expect(page.locator('.service-tile').first()).toContainText('2416 / 8594');
 await expect(page.locator('.service-page').getByRole('button',{name:/^(Acknowledge|Add service|Save service)$/})).toHaveCount(0);
 await expect(page.locator('.service-page').getByRole('link',{name:'Manage services',exact:true})).toHaveCount(0);
});

test('B2Broker groups expand connections and preserve readable identity text',async({page})=>{
 const connections=[{b2bBrokerId:'1092',code:'CAPINV\n==============Closed=============',internationalBrokerId:40,adviserId:8,internationalBrokerName:'Capital Investments',adviserName:'Capital Fund',hubId:'1',hub:'DMA',hubCode:'DMA',marketCodeType:'Bloomberg',fixProtocolVersion:'FIX 4.2',replyWithCurrencyIsoCode:true,suspended:false},{b2bBrokerId:'1093',code:'CAPINV2',internationalBrokerId:40,adviserId:8,internationalBrokerName:'Capital Investments',adviserName:'Capital Fund',hubId:'1',hub:'DMA',hubCode:'DMA',marketCodeType:'Bloomberg',fixProtocolVersion:'FIX 4.2',replyWithCurrencyIsoCode:true,suspended:false}];
 await page.route('**/api/screens/b2broker/**',route=>{
  const url=new URL(route.request().url());
  const data=url.pathname.endsWith('/reference')?[{hubs:[],marketCodeTypes:[],total:2,active:2,suspended:0}]:url.pathname.endsWith('/search')?connections:[{profile:connections[0],configKeys:[],marketBehaviors:[],matchingCriteria:[],routingMappings:[],marketLimits:[],marketConfig:[],fixTemplates:[]}];
  return route.fulfill({json:{data,lastUpdatedUtc:new Date().toISOString()}});
 });
 await page.goto('/b2broker');
 const group=page.locator('.broker-connection-group');
 await expect(group).toHaveCount(1);
 await expect(group.locator('summary')).toContainText('Capital Investments');
 await expect(group.locator('summary')).toContainText('Capital Fund');
 await expect(group.getByRole('button').first()).not.toBeVisible();
 await group.locator('summary').focus();await page.keyboard.press('Enter');
 await expect(group.getByRole('button')).toHaveCount(2);
 await group.getByRole('button').first().click();
 await expect(page.locator('.broker-hero h2')).toHaveText(connections[0].code);
 await expect(page.locator('.broker-hero h2')).toHaveCSS('color','rgb(17, 17, 17)');
 await expect(page.locator('.broker-hero')).toContainText('B2Broker ID 1092');
 await expect(page.locator('.operations-filters')).toHaveAttribute('open','');
 const search=page.getByRole('searchbox',{name:'Connection search'});
 for(const term of ['1092','CAPINV','Capital Investments','40']){
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/screens/b2broker/search'&&new URL(r.url()).searchParams.get('query')===term);
  await search.fill(term);await response;
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('Securities filters stay visible and search the server without Apply',async({page})=>{
 await page.goto('/securities');
 await expect(page.locator('.operations-filters')).toHaveAttribute('open','');
 await expect(page.getByLabel('Table market filter',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Table currency filter',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Table state filter',{exact:true})).toBeVisible();
 await expect(page.getByLabel('Table trading control filter',{exact:true})).toBeVisible();
 const request=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/screens/securities'&&new URL(r.url()).searchParams.get('query')==='DEMO7');
 await page.getByRole('searchbox',{name:'Identifier search',exact:true}).fill('DEMO7');await request;
 const filtered=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/screens/securities'&&new URL(r.url()).searchParams.get('status')==='suspended');
 await page.getByLabel('Table state filter',{exact:true}).selectOption('suspended');await filtered;
 await page.getByRole('button',{name:'Search Table currency filter',exact:true}).click();
 await expect(page.getByRole('searchbox',{name:'Find Table currency filter',exact:true})).toBeVisible();
});

test('Local Broker defaults are highlighted and market is immediately available',async({page})=>{
 await page.route('**/api/screens/local-brokers',route=>route.fulfill({json:{data:[{localBrokerMarketId:'1',marketId:1,market:'EGX',marketName:'Egypt',localBrokerId:'7',localBrokerCode:'EFG',b2bBrokerId:null,b2bBroker:null,isDefault:true,localBrokerSuspended:false}],warnings:[],lastUpdatedUtc:new Date().toISOString()}}));
 await page.goto('/local-brokers');
 await expect(page.getByRole('combobox',{name:'Market',exact:true})).toBeVisible();
 await expect(page.locator('tr.local-broker-row--default')).toHaveCount(1);
 await expect(page.locator('tr.local-broker-row--default > td').first()).toHaveCSS('background-color','rgb(232, 246, 237)');
});

for(const [path,label,endpoint,param] of [
 ['/analysis','Broker / client list','/api/screens/analysis','ibOrClientList'],
 ['/broker-client-analysis','Broker','/api/screens/broker-client-analysis','broker'],
 ['/atdl-analysis','Search ATDL results','/api/screens/atdl-analysis','search'],
 ['/router','Search rules','/api/screens/router/mappings','query'],
] as const)test(`Automatic screen search: ${path}`,async({page})=>{
 await page.goto(path);
 const request=page.waitForRequest(r=>new URL(r.url()).pathname===endpoint&&new URL(r.url()).searchParams.get(param)==='INSTANT-TEST');
 await page.getByLabel(label,{exact:true}).fill('INSTANT-TEST');await request;
});

test('Client code search submits nonempty input automatically',async({page})=>{
 await page.goto('/codes');
 const request=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/screens/account-codes/search'&&r.method()==='POST'&&r.postDataJSON()?.codes?.includes('INSTANT-CODE'));
 await page.getByPlaceholder('One code per line, or paste from Excel',{exact:true}).fill('INSTANT-CODE');await request;
});

test('Performance raw-message search submits without Apply',async({page})=>{
 await page.goto('/performance');
 await page.getByRole('tab',{name:'Raw messages',exact:true}).click();
 const request=page.waitForRequest(r=>new URL(r.url()).pathname==='/api/screens/performance/messages'&&new URL(r.url()).searchParams.get('search')==='INSTANT-PERF');
 await page.getByLabel('Search (ClOrdID / order ID)',{exact:true}).fill('INSTANT-PERF');await request;
});

test('Table headers wrap safely and column positions are easy to change',async({page},testInfo)=>{
 await page.goto('/access-control?section=permissions');
 const panel=page.locator('.workspace-table-panel').filter({has:page.getByRole('region',{name:'Screen permissions',exact:true})});
 const brokerage=panel.locator('th[data-column-key="brokerage_support"]');
 await expect(brokerage).toBeVisible();
 if(process.env.CAPTURE_TABLE_SCREENSHOTS==='1'&&testInfo.project.name==='chromium')await panel.screenshot({path:'/tmp/efg-table-headers.png'});
 await brokerage.getByRole('button',{name:'Resize Brokerage support column'}).focus();await page.keyboard.press('Home');
 const label=brokerage.locator('.data-table__header-label');
 await expect(label).toHaveCSS('text-transform','none');
 const headerBox=(await brokerage.boundingBox())!,labelBox=(await label.boundingBox())!;
 expect(labelBox.x).toBeGreaterThanOrEqual(headerBox.x);expect(labelBox.x+labelBox.width).toBeLessThanOrEqual(headerBox.x+headerBox.width-12);
 expect(await label.evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(1);
 await panel.getByRole('button',{name:'Columns',exact:true}).click();
 const manager=page.getByRole('dialog',{name:'Arrange table columns'});
 if(process.env.CAPTURE_TABLE_SCREENSHOTS==='1'&&testInfo.project.name==='chromium')await manager.screenshot({path:'/tmp/efg-table-columns.png'});
 await manager.getByRole('searchbox',{name:'Find a column'}).fill('Brokerage');
 await expect(manager.getByRole('listitem')).toHaveCount(1);
 await manager.getByRole('combobox',{name:'Position of Brokerage support'}).selectOption('0');
 await manager.getByRole('spinbutton',{name:'Brokerage support width',exact:true}).fill('200');
 await manager.getByRole('spinbutton',{name:'Brokerage support width',exact:true}).press('Enter');
 await manager.getByRole('button',{name:'Done',exact:true}).click();
 await expect(panel.locator('thead tr').first().locator('th').first()).toHaveAttribute('data-column-key','brokerage_support');
 await page.reload();
 await expect(panel.locator('thead tr').first().locator('th').first()).toHaveAttribute('data-column-key','brokerage_support');
 await expect.poll(()=>brokerage.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBe(200);
 if(testInfo.project.name==='chromium'){
  await panel.getByRole('button',{name:'Columns',exact:true}).click();
  const source=manager.locator('[data-column-key="admin"] .table-column-manager__drag');
  const target=manager.locator('[data-column-key="brokerage_support"]');
  await source.dragTo(target);
  await manager.getByRole('button',{name:'Done',exact:true}).click();
  await expect(panel.locator('thead tr').first().locator('th').first()).toHaveAttribute('data-column-key','admin');
  await panel.locator('th[data-column-key="screen"]').dragTo(panel.locator('th[data-column-key="brokerage_support"]'));
  await expect(panel.locator('thead tr').first().locator('th').nth(1)).toHaveAttribute('data-column-key','screen');
 }
 const scroll=panel.locator('.data-table-scroll');
 const headerTop=(await panel.locator('thead').boundingBox())!.y;
 await scroll.evaluate(element=>{element.scrollTop=200;});
 await expect.poll(async()=>Math.abs((await panel.locator('thead').boundingBox())!.y-headerTop)).toBeLessThanOrEqual(1);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);expect(overflow).toBeLessThanOrEqual(1);
});

test('Compact and expanded table layouts have different readable row spacing',async({page})=>{
 await page.goto('/securities');
 const panel=page.locator('.workspace-table-panel').first(),layout=panel.getByRole('group',{name:'Table layout',exact:true});
 await layout.getByRole('button',{name:'Expanded',exact:true}).click();
 const row=panel.locator('tbody tr').first();
 const expanded=(await row.boundingBox())!.height;
 await layout.getByRole('button',{name:'Compact',exact:true}).click();
 await expect(panel).toHaveClass(/workspace-table-panel--compact/);
 const compact=(await row.boundingBox())!.height;
 expect(expanded).toBeGreaterThan(compact+10);
 await page.reload();
 await expect(panel).toHaveClass(/workspace-table-panel--compact/);
 await expect(layout.getByRole('button',{name:'Compact',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByLabel('Workspace tools',{exact:true}).click();
 const globalDensity=page.getByRole('button',{name:'Compact table density',exact:true});
 await globalDensity.click();await expect(panel).toHaveClass(/workspace-table-panel--compact/);
 await globalDensity.click();await expect(panel).toHaveClass(/workspace-table-panel--comfortable/);
});

test('Large expanded tables keep variable-height rows reachable',async({page})=>{
 await page.route('**/api/screens/tasks',route=>route.fulfill({json:{data:Array.from({length:240},(_,index)=>({id:`virtual-${index}`,title:`Virtual task ${index} · ${'Operational detail with a long identifier '.repeat(index%3+1)}`,description:'Trading operations',assignee:'Fixture operator',priority:'normal',status:'todo',dueAtUtc:null,createdById:session.user.id,createdByName:'Fixture operator',createdByEmail:'fixture@invalid.test',createdAtUtc:'2026-11-15T08:00:00Z',updatedAtUtc:'2026-11-15T08:00:00Z',completedAtUtc:null})),warnings:[]}}));
 await page.goto('/tasks');
 const panel=page.locator('.workspace-table-panel').first(),scroll=panel.locator('.data-table-scroll');
 await expect(scroll).toHaveAttribute('data-virtualized','true');
 await panel.getByRole('group',{name:'Table layout',exact:true}).getByRole('button',{name:'Expanded',exact:true}).click();
 await expect.poll(async()=>{await scroll.evaluate(element=>{element.scrollTop=element.scrollHeight;});return panel.locator('tr[data-index="239"]').count();}).toBe(1);
 await expect(panel.locator('tr[data-index="239"]')).toContainText('Virtual task 239');
 await panel.getByRole('group',{name:'Table layout',exact:true}).getByRole('button',{name:'Compact',exact:true}).click();
 await expect.poll(async()=>{await scroll.evaluate(element=>{element.scrollTop=element.scrollHeight;});return panel.locator('tr[data-index="239"]').count();}).toBe(1);
});

test('Broker reference search combines visible fields and uses the full results width',async({page})=>{
 const connections=[{b2bBrokerId:'1092',code:'CAPINV',internationalBrokerId:40,adviserId:8,internationalBrokerName:'Capital Investments',adviserName:'Growth Fund',hubId:'1',hub:'DMA',hubCode:'DMA',marketCodeType:'Bloomberg',fixProtocolVersion:'FIX 4.2',replyWithCurrencyIsoCode:true,suspended:false}];
 await page.route('**/api/screens/b2broker/**',route=>{const url=new URL(route.request().url());const data=url.pathname.endsWith('/reference')?[{hubs:[],marketCodeTypes:[],total:1,active:1,suspended:0}]:url.pathname.endsWith('/search')?connections:[{profile:connections[0],configKeys:[],marketBehaviors:[],matchingCriteria:[],routingMappings:[],marketLimits:[],marketConfig:[],fixTemplates:[]}];return route.fulfill({json:{data,warnings:[],lastUpdatedUtc:new Date().toISOString()}});});
 await page.goto('/b2broker');
 for(const label of ['B2Broker ID','Connection code','IB name','IB number','Fund manager'])await expect(page.getByRole('searchbox',{name:label,exact:true})).toBeVisible();
 const request=page.waitForRequest(r=>{const url=new URL(r.url());return url.pathname.endsWith('/b2broker/search')&&url.searchParams.get('brokerId')==='1092,1093'&&url.searchParams.get('internationalBrokerName')==='Capital'&&url.searchParams.get('fundManager')==='Growth';});
 await page.getByRole('searchbox',{name:'B2Broker ID',exact:true}).fill('1092,1093');await page.getByRole('searchbox',{name:'IB name',exact:true}).fill('Capital');await page.getByRole('searchbox',{name:'Fund manager',exact:true}).fill('Growth');await request;
 const directory=page.getByRole('complementary',{name:'B2Broker results'}),workspace=page.locator('.broker-workspace');
 expect((await directory.boundingBox())!.width).toBeGreaterThan((await workspace.boundingBox())!.width*.95);
 await page.locator('.broker-connection-group > summary').click();
 if(process.env.CAPTURE_BROKER_REFERENCE==='1'&&test.info().project.name==='chromium')await page.screenshot({path:'/tmp/efg-broker-reference.png',fullPage:true});
 await directory.getByRole('button').first().click();
 await expect(page.locator('.broker-hero')).toContainText('CAPINV');await expect(directory).not.toBeVisible();
 await page.getByRole('button',{name:'← Back to connections',exact:true}).click();await expect(directory).toBeVisible();
});

test('Broker query failure is not shown as an empty successful search',async({page})=>{
 await page.route('**/api/screens/b2broker/search**',route=>route.fulfill({status:503,json:{error:'Fixture reporting source unavailable'}}));
 await page.goto('/b2broker');
 await expect(page.getByRole('alert').filter({hasText:'Fixture reporting source unavailable'})).toBeVisible();
 await expect(page.getByText('Connections could not be loaded.',{exact:false})).toBeVisible();
 await expect(page.getByText('No B2Broker connections match these filters.',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('searchbox',{name:'Connection code',exact:true})).toBeVisible();
});
