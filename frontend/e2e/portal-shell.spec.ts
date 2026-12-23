import {expect,test,type Page} from '@playwright/test';

const operator={id:'smoke-admin',email:'smoke.admin@efg.local',role:'admin',desks:['DMA'],canRevealNin:true,isSuperAdmin:true,displayName:'Smoke Admin'};
const envelope={data:[],lastUpdatedUtc:'2026-11-06T07:00:00.000Z',nextCursor:null,hasMore:false,totalCount:0,appliedScope:{},warnings:[]};
const brokerScope=Array.from({length:10},(_,index)=>({b2bBrokerId:index===0?'908':String(909+index),code:index===0?'UX-908A4E7C':`UX-BROKER-${index}`}));
const rejectionRows=[{Time:'2026-11-12T08:02:00.000Z',B2BBroker:'UX-908A4E7C',Bloomberg:'COMI EY',Side:'Sell',RejectReason:'Latest rejection'},{Time:'2026-11-12T08:01:00.000Z',B2BBroker:'UX-908A4E7C',Bloomberg:'COMI EY',Side:'Buy',RejectReason:'Earlier rejection'}];
const monitoringCard={id:'tag58',title:'Tag 58 Rejections',threshold:1,statusId:1,visible:true,monitoringEnabled:true,refreshSeconds:5,maxRows:200,activeFromUtc:'00:00',activeToUtc:'23:59',severity:'critical',alertMode:'sound',backgroundSound:false,acknowledgementMode:'shared',whitelist:[],notificationRules:[],importedAtUtc:'2026-11-12T08:00:00.000Z',sourceFrequencySeconds:5,scheduleQuery:'SELECT schedule',detailedQuery:'SELECT details',columns:['Time','B2BBroker','Bloomberg','Side','RejectReason'],rows:rejectionRows,rowCount:2,effectiveRowCount:2,whitelistedRowCount:0,newRowCount:1,truncated:false,updatedAtUtc:'2026-11-12T08:02:01.000Z',error:null,initialized:true,muteNext:false,mutedUntilUtc:null,pendingAlertCount:1};
const monitoringEvent={id:'event-1',cardId:'tag58',cardTitle:'Tag 58 Rejections',severity:'critical',alertMode:'sound',backgroundSound:false,acknowledgementMode:'shared',newRowCount:1,createdAtUtc:'2026-11-12T08:02:01.000Z',acknowledgedAtUtc:null,muted:false,priority:'star',b2bBroker:'UX-908A4E7C',rejectionReason:'Latest rejection',rowPreview:rejectionRows[0],newRows:[rejectionRows[0]],acknowledgements:[]};
const apiRejections={configured:true,data:[{dmaServiceMessageID:2,orderID:102,b2BBrokerCode:'UX-908A4E7C',bloombergCode:'COMI EY',ricCode:'COMI.CA',isinCode:'EGS000000001',side:'2',rejectionReason:'Latest API rejection',accountCode:'ACC-2',clientName:'Test Client',quantity:200,price:10.6,orderDateTime:'2026-11-12T08:02:00.000Z',rejectionFIXMessage:null},{dmaServiceMessageID:1,orderID:101,b2BBrokerCode:'UX-908A4E7C',bloombergCode:'COMI EY',ricCode:'COMI.CA',isinCode:'EGS000000001',side:'1',rejectionReason:'Earlier API rejection',accountCode:'ACC-1',clientName:'Test Client',quantity:100,price:10.5,orderDateTime:'2026-11-12T08:01:00.000Z',rejectionFIXMessage:null}],totalCount:2,reportedCount:2,warnings:[],lastUpdatedUtc:'2026-11-12T08:02:01.000Z'};

async function mockOrdersWorkspace(page:Page,user=operator){
 await page.addInitScript(user=>{
  sessionStorage.setItem('dma-portal.token','local_smoke_token');
  localStorage.setItem('dma-portal.user',JSON.stringify(user));
 },user);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/auth/config')return route.fulfill({json:{mode:'demo'}});
  if(url.pathname==='/api/auth/me')return route.fulfill({json:{user}});
  if(url.pathname==='/api/screens/orders/scope')return route.fulfill({json:{...envelope,data:[{hubs:[{hubId:'1',hubName:'DMA Hub',b2bBrokers:brokerScope}],clientListGroups:[],markets:[],statuses:[],sides:[]}]}});
  if(url.pathname==='/api/screens/orders')return route.fulfill({json:{...envelope,summary:{matchingOrders:0,orderedQuantity:0,executedQuantity:0,executionCount:0,completedOrders:0}}});
  return route.fulfill({json:envelope});
 });
}

async function mockIncidentWorkspace(page:Page){
 const calls={apiRejections:0};
 await page.addInitScript(user=>{
  sessionStorage.setItem('dma-portal.token','local_smoke_token');
  localStorage.setItem('dma-portal.user',JSON.stringify(user));
 },operator);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),method=route.request().method();
  if(url.pathname==='/api/auth/config')return route.fulfill({json:{mode:'demo'}});
  if(url.pathname==='/api/auth/me')return route.fulfill({json:{user:operator}});
  if(url.pathname==='/api/screens/force-cancel/reference')return route.fulfill({json:{data:[{availability:[{hubId:1,hub:'DMA Hub',brokerId:123,broker:'UX-908A4E7C',marketId:7,securityId:'1001',bloomberg:'COMI EY',orderCount:2}],hubs:[{id:1,name:'DMA Hub'}],brokers:[{id:123,code:'UX-908A4E7C'}],markets:[{id:7,name:'EGX'}]}]}});
  if(url.pathname==='/api/screens/force-cancel/orders')return route.fulfill({json:{data:[{clientName:'Test Client',orderID:101,marketId:7,securityId:'1001',price:'10.50',quantity:'100',executedQuantity:'0',orderStatus:'New',fixStatus:'Sent',side:'Buy',account:'ACC-1',orderDateTime:'2026-11-12T08:00:00.000Z',broker:'UX-908A4E7C',rejectReason:null,sedol:'SEDOL1',isin:'EGS000000001',exchangeSymbol:'COMI',bloomberg:'COMI EY',newOrderFIXMessage:'8=FIX.4.2|35=D|37=101|'}],totalCount:1,lastUpdatedUtc:'2026-11-12T08:01:00.000Z',rawFixAvailable:true}});
  if(url.pathname==='/api/screens/force-cancel/delivery-status')return route.fulfill({json:{configured:false,revision:0,postEnabled:false}});
  if(url.pathname==='/api/screens/monitoring/cards')return route.fulfill({json:{...envelope,data:[monitoringCard],totalCount:1}});
  if(url.pathname==='/api/screens/monitoring/events')return route.fulfill({json:{...envelope,data:[monitoringEvent],totalCount:1}});
  if(url.pathname==='/api/screens/monitoring/api-rejected-orders'){calls.apiRejections+=1;return route.fulfill({json:apiRejections});}
  if(url.pathname==='/api/screens/monitoring/api-cards')return route.fulfill({json:{data:[]}});
  if(url.pathname==='/api/screens/monitoring/cards/tag58/details')return route.fulfill({json:{...envelope,data:[{columns:monitoringCard.columns,rows:rejectionRows,truncated:false}],totalCount:1}});
  if(url.pathname==='/api/screens/monitoring/cards/tag58')return route.fulfill({json:{...envelope,data:[monitoringCard],totalCount:1}});
  if(url.pathname==='/api/screens/user-settings')return route.fulfill({json:{data:[{autoRefresh:{},monitoringView:{search:'',severity:'all',state:'all',resultFilters:[]},savedViews:[],investigationItems:[],updatedAtUtc:null}]}});
  if(url.pathname==='/api/screens/orders/scope')return route.fulfill({json:{...envelope,data:[{hubs:[{hubId:'1',hubName:'DMA Hub',b2bBrokers:brokerScope}],clientListGroups:[],markets:[],statuses:[],sides:[{orderSideId:1,name:'Buy'},{orderSideId:2,name:'Sell'}]}]}});
  if(url.pathname==='/api/screens/orders')return route.fulfill({json:{...envelope,summary:{matchingOrders:0,orderedQuantity:0,executedQuantity:0,executionCount:0,completedOrders:0}}});
  if(method==='POST'||method==='PUT')return route.fulfill({json:envelope});
  return route.fulfill({json:envelope});
 });
 return calls;
}

async function ensureOrdersFiltersOpen(page:Page){
 const toggle=page.getByRole('button',{name:'Advanced filters',exact:true});
 if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
}

test('portal shell loads without page-level failures',async({page})=>{
 const failures:string[]=[];
 page.on('pageerror',error=>failures.push(error.message));
 await page.goto('/');
 await expect(page).toHaveTitle(/EFG ET Portal/);
 await expect(page.locator('#root')).toBeVisible();
 await expect.poll(()=>failures).toEqual([]);
});

test('portal entry remains usable at narrow widths',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#root')).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(1);
});

test('B2BBrokerCode filters reach Today and Historical DMA Orders queries',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The filter contract needs one desktop smoke run.');
 await mockOrdersWorkspace(page);
 await page.goto('/orders');
 await expect(page.getByRole('heading',{name:'DMA Orders'})).toBeVisible();
 const filterBox=await page.locator('.orders-workspace-header').boundingBox();
 const tableBox=await page.locator('.data-table-scroll').boundingBox();
 expect(filterBox).not.toBeNull();expect(tableBox).not.toBeNull();
 expect(tableBox!.height).toBeGreaterThan(filterBox!.height);

 const brokerLookup=page.getByRole('button',{name:'Choose B2B broker values'});
 await brokerLookup.click();
 await page.getByRole('group',{name:'B2B broker column filter'}).getByText('Search all orders',{exact:true}).click();
 const brokerFilter=page.getByLabel('Filter by B2B broker',{exact:true});
 await brokerFilter.fill('UX-908A4E7C');
 const todayRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='today'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C';
 });
 await todayRequest;
 await page.getByRole('button',{name:'Done',exact:true}).click();

 const historicalRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='historical'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C'&&Boolean(url.searchParams.get('fromUtc'))&&Boolean(url.searchParams.get('toUtc'));
 });
 await page.getByRole('tab',{name:/Historical/}).click();
 await brokerLookup.click();
 const brokerPanel=page.getByRole('group',{name:'B2B broker column filter'});
 if(!await brokerFilter.isVisible())await brokerPanel.getByText('Search all orders',{exact:true}).click();
 await brokerFilter.fill('UX-908A4E7C');
 await historicalRequest;
});

test('V2 Orders keeps production filters visible and sends broker filters through the API adapter',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The V2 workflow needs one desktop contract run.');
 await mockOrdersWorkspace(page);
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:new Date(Date.now()-120_000).toISOString(),bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 await page.route(/\/api\/screens\/orders\?/,route=>route.fulfill({json:{...envelope,data:[order,{...order,orderId:'202'},{...order,orderId:'303'}],totalCount:3}}));
 await page.goto('/orders');
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
 await expect(page.getByRole('heading',{name:'DMA Orders'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Advanced filters',exact:true})).toHaveAttribute('aria-expanded','false');
 await expect(page.getByRole('region',{name:'DMA orders'})).toBeVisible();
 await expect(page.locator('.order-time-cell time').first()).toHaveAttribute('datetime',order.orderTime);
 await expect(page.locator('.order-time-cell').first()).toContainText('2m ago');
 const tableArea=page.locator('.orders-ledger');
 const exportOptions=tableArea.locator('.orders-export-menu');
 await exportOptions.locator('summary').click();
 await expect(exportOptions.getByRole('button')).toHaveCount(3);
 await expect(exportOptions.getByRole('button',{name:'Selected Orders (0)'})).toBeDisabled();
 await exportOptions.locator('summary').click();
 await tableArea.locator('tbody .data-table__select-col').first().click({position:{x:3,y:3}});
 await expect(page.getByRole('link',{name:/Force cancel selected/})).toBeVisible();
 await exportOptions.locator('summary').click();
 await expect(exportOptions.getByRole('button',{name:'Selected Orders (1)'})).toBeEnabled();
 await exportOptions.locator('summary').click();

 const orderHeaders=page.getByRole('region',{name:'DMA orders'}).locator('thead > tr');
 await expect(orderHeaders).toHaveCount(2);
 await expect(orderHeaders.last().getByRole('button',{name:'Choose Order values',exact:true})).toBeVisible();
 await expect(orderHeaders.first().locator('[data-column-key=orderId]')).toBeVisible();
 await page.getByRole('button',{name:'Choose Order values',exact:true}).click();
 const orderLookup=page.getByRole('group',{name:'Order column filter'});
 const lookupSearch=orderLookup.getByRole('searchbox');
 await lookupSearch.fill('101');
 await orderLookup.getByRole('checkbox',{name:'101',exact:true}).check();
 await lookupSearch.fill('202');
 await orderLookup.getByRole('checkbox',{name:'202',exact:true}).check();
 await expect(page.locator('.orders-page-filter-status')).toContainText('2 of 3');
 await lookupSearch.clear();
 await expect(orderLookup.getByRole('checkbox',{name:'101',exact:true})).toBeChecked();
 await orderLookup.getByRole('button',{name:'Done'}).click();


 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(1);

 const brokerLookup=page.getByRole('button',{name:'Choose B2B broker values'});
 await brokerLookup.click();
 await page.getByRole('group',{name:'B2B broker column filter'}).getByText('Search all orders',{exact:true}).click();
 await page.getByLabel('Filter by B2B broker',{exact:true}).fill('UX-908A4E7C');
 const request=page.waitForRequest(candidate=>{
  const url=new URL(candidate.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C';
 });
 await request;
 const columnFilter=page.getByLabel('Filter by B2B broker',{exact:true});
 await expect(columnFilter).toHaveValue('UX-908A4E7C');
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await ensureOrdersFiltersOpen(page);
 await page.getByRole('form',{name:'Advanced filters'}).getByRole('button',{name:'Reset advanced filters'}).click();
 await expect(columnFilter).toHaveValue('UX-908A4E7C');
 await page.getByRole('button',{name:'Advanced filters',exact:true}).click();
 await expect(brokerLookup).toBeVisible();
 await expect(page.getByText('Active view',{exact:true})).toBeVisible();
 await ensureOrdersFiltersOpen(page);
 const advancedSearch=page.getByLabel('Global order search',{exact:true});
 await advancedSearch.fill('COMI');
 await expect(page).toHaveURL(/search=COMI/);
 await page.getByRole('button',{name:'Clear Filters',exact:true}).click();
 await expect(columnFilter).toHaveValue('');
 await expect(advancedSearch).toHaveValue('COMI');
 await ensureOrdersFiltersOpen(page);

 const brokerSelect=page.locator('label').filter({hasText:'B2B broker'}).filter({has:page.locator('.portal-select')}).last();
 await expect(brokerSelect.locator('select')).toHaveCSS('padding-right','62px');
 const brokerPicker=brokerSelect.locator('.portal-select__find');
 await expect(brokerPicker).toHaveAccessibleName('Search B2B broker');
 await brokerPicker.focus();
 await page.keyboard.press('Enter');
 await expect(brokerPicker).toHaveAttribute('aria-expanded','true');
 await expect(page.locator('.v2-shell > .portal-option-picker')).toBeVisible();
});

test('Old preview bookmarks redirect with their filters intact',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','One desktop redirect contract run.');
 await mockOrdersWorkspace(page,{...operator,id:'smoke-admin-standard',isSuperAdmin:false});
 await page.goto('/preview/orders?b2bBrokerSearch=UX-908A4E7C');
 await expect(page).toHaveURL(/\/orders\?b2bBrokerSearch=UX-908A4E7C$/);
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
});

test('V2 is the only shell even with an old runtime config',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','One desktop route contract run.');
 await mockOrdersWorkspace(page,{...operator,id:'standard-operator',isSuperAdmin:false});
 await page.route("**/app.config.json", (route) => route.fulfill({json:{frontendV2Default:false,enableFrontendV2:false}}));
 await page.goto('/orders?b2bBrokerSearch=UX-908A4E7C');
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
 await expect(page.getByRole('heading',{name:'DMA Orders'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Card Monitor'})).toHaveAttribute('href','/monitoring');
 await expect(page.getByRole('link',{name:'Force-cancel preparation'})).toHaveAttribute('href','/force-cancel');
 await expect(page).toHaveURL(/\/orders\?b2bBrokerSearch=UX-908A4E7C/);
});

test('V2 mobile navigation keeps focus out of the obscured workspace',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='mobile-chromium','The navigation drawer contract needs the narrow viewport.');
 await mockOrdersWorkspace(page);
 await page.goto('/orders');
 const menu=page.getByRole('button',{name:'Open navigation'});
 await menu.click();
 await expect(page.locator('#v2-primary-navigation')).toBeVisible();
 await expect(page.locator('.v2-shell__workspace')).toHaveAttribute('inert','');
 await expect(page.locator('#v2-primary-navigation a').first()).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(page.locator('.v2-shell__workspace')).not.toHaveAttribute('inert','');
 await expect(menu).toBeFocused();
});

test('V2 Force Cancel preserves exact selected-order requests without posting',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The controlled-action workflow needs one desktop contract run.');
 const failures:string[]=[];page.on('pageerror',error=>failures.push(error.message));
 await mockIncidentWorkspace(page);
 let sendCalls=0;
 await page.route('**/api/screens/force-cancel/send',route=>{sendCalls+=1;return route.fulfill({status:500,json:{message:'Unexpected send'}});});
 await page.goto('/force-cancel?orderIds=101,102');
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Cancellation workspace'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Selected orders',exact:true})).toHaveAttribute('aria-pressed','true');
 const request=page.waitForRequest(candidate=>{
  const url=new URL(candidate.url());
  return url.pathname==='/api/screens/force-cancel/orders'&&url.searchParams.get('selectionMode')==='selected'&&url.searchParams.get('orderIds')==='101,102';
 });
 await page.getByRole('button',{name:'Validate selected orders'}).click();
 await request;
 await expect(page.getByText('1 of 2 selected orders are currently eligible.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Review and POST to API'})).toBeDisabled();
 await page.getByRole('button',{name:'Order ID',exact:true}).click();
 await page.getByRole('button',{name:'Copy JSON'}).click();
 await page.getByRole('button',{name:'Download JSON'}).click();
 if(process.env.CAPTURE_V2_SCREENSHOTS==='1')await page.screenshot({path:'test-results/screenshots/force-cancel-v2-desktop.png',fullPage:true});
 expect(sendCalls).toBe(0);
 expect(failures).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('V2 Force Cancel keeps Active and All batch scopes explicit',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The batch scope contract needs one desktop run.');
 await mockIncidentWorkspace(page);
 await page.goto('/force-cancel');
 await page.getByLabel('B2B broker',{exact:true}).selectOption('123');
 await page.getByLabel('Market',{exact:true}).selectOption('7');
 const activeRequest=page.waitForRequest(candidate=>{const url=new URL(candidate.url());return url.pathname==='/api/screens/force-cancel/orders'&&url.searchParams.get('selectionMode')==='batch'&&url.searchParams.get('orderScope')==='active'&&url.searchParams.get('brokerId')==='123'&&url.searchParams.get('marketId')==='7';});
 await page.getByRole('button',{name:'Find eligible orders'}).click();
 await activeRequest;
 await page.getByLabel('All orders').check();
 await page.getByLabel('B2B broker',{exact:true}).selectOption('123');
 await page.getByLabel('Market',{exact:true}).selectOption('7');
 const allRequest=page.waitForRequest(candidate=>{const url=new URL(candidate.url());return url.pathname==='/api/screens/force-cancel/orders'&&url.searchParams.get('selectionMode')==='batch'&&url.searchParams.get('orderScope')==='all'&&url.searchParams.get('brokerId')==='123'&&url.searchParams.get('marketId')==='7';});
 await page.getByRole('button',{name:'Find eligible orders'}).click();
 await allRequest;
});

test('V2 Monitoring links rejections and cards to their main routes',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The monitoring drilldown needs one desktop contract run.');
 const failures:string[]=[];page.on('pageerror',error=>failures.push(error.message));
 const calls=await mockIncidentWorkspace(page);
 await page.goto('/monitoring');
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Monitoring cards'})).toBeVisible();
 await expect(page.getByRole('article',{name:'Rejected Orders API monitoring card'})).toContainText('refreshes every 3 seconds');
 const apiCard=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
 const latest=apiCard.getByRole('cell',{name:/^Latest API rejection\.?$/}).first(),earlier=apiCard.getByRole('cell',{name:/^Earlier API rejection\.?$/}).first();
 await expect(latest).toBeVisible();await expect(earlier).toBeVisible();
 expect((await latest.boundingBox())!.y).toBeLessThan((await earlier.boundingBox())!.y);
 const firstPollCount=calls.apiRejections;
 await expect.poll(()=>calls.apiRejections,{timeout:3750,intervals:[250]}).toBe(firstPollCount+1);
 await page.waitForTimeout(500);
 expect(calls.apiRejections).toBe(firstPollCount+1);
 if(process.env.CAPTURE_V2_SCREENSHOTS==='1')await page.screenshot({path:'test-results/screenshots/monitoring-v2-desktop.png',fullPage:true});
 await apiCard.getByRole('link',{name:/UX-908A4E7C/}).first().click();
 await expect(page).toHaveURL(url=>url.pathname==='/orders'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C'&&url.searchParams.get('securitySearch')==='COMI EY'&&url.searchParams.get('orderSideId')==='2');
 const requestsBeforeReturn=calls.apiRejections;
 await page.getByRole('link',{name:'Card Monitor'}).click();
 await expect(page).toHaveURL(/\/monitoring$/);
 await page.waitForTimeout(400);
 expect(calls.apiRejections).toBe(requestsBeforeReturn);
 await page.getByRole('link',{name:'Open Tag 58 Rejections details'}).click();
 await expect(page).toHaveURL(/\/monitoring\/tag58\?event=event-1/);
 await expect(page.getByRole('heading',{name:'Complete alert data'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'Latest rejection',exact:true}).first()).toBeVisible();
 await expect(page.getByRole('link',{name:/Open DMA Orders filtered by this row/}).first()).toHaveAttribute('href',/\/orders\?.*b2bBrokerSearch=UX-908A4E7C.*securitySearch=COMI\+EY/);
 await page.getByRole('button',{name:'← Alert inbox'}).click();
 await expect(page).toHaveURL(/\/monitoring$/);
 expect(failures).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('V2 incident workspaces avoid document overflow on mobile',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='mobile-chromium','This contract targets the narrow viewport.');
 await mockIncidentWorkspace(page);
 for(const path of ['/force-cancel?orderIds=101,102','/monitoring']){
  await page.goto(path);
  await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
  if(path.includes('force-cancel'))await expect(page.getByRole('heading',{name:'Cancellation workspace'})).toBeVisible();
  else await expect(page.getByRole('article',{name:'Rejected Orders API monitoring card'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if(process.env.CAPTURE_V2_SCREENSHOTS==='1')await page.screenshot({path:`test-results/screenshots/${path.includes('force-cancel')?'force-cancel':'monitoring'}-v2-mobile.png`,fullPage:true});
 }
});

test('V2 incident workspaces keep data contained at laptop width',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','This contract targets the laptop viewport.');
 await page.setViewportSize({width:1024,height:768});
 await mockIncidentWorkspace(page);
 for(const path of ['/force-cancel?orderIds=101,102','/monitoring']){
  await page.goto(path);
  if(path.includes('force-cancel'))await expect(page.getByRole('heading',{name:'Cancellation workspace'})).toBeVisible();
  else await expect(page.getByRole('article',{name:'Rejected Orders API monitoring card'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 }
});


test('API rejection card shows pre-order rejections, age, red alerts and saved refresh rates',async({page})=>{
 await mockIncidentWorkspace(page);
 await page.route('**/api/screens/monitoring/api-rejected-orders',route=>route.fulfill({json:{...apiRejections,data:[{...apiRejections.data[0],dmaServiceMessageID:1488,orderID:null,b2BBrokerCode:'UBSB2B04',bloombergCode:'EMAARDEV UH',side:'1',rejectionReason:'Failed to pick Account. AccountCode [INTERNAL], AccountCodeTypeID [3], MarketID [4].',orderDateTime:new Date(Date.now()-10000).toISOString()}],totalCount:1,reportedCount:1}}));
 await page.goto('/monitoring');
 const card=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
 await expect(card.locator('.api-rejection-card__table').getByText('Pre-order rejection · #1488')).toBeVisible();
 const row=card.locator('.api-rejection-card__table tr.api-rejection-row--new');
 await expect(row).toHaveCount(1);await expect(row).toContainText(/\ds ago/);
 await expect(row.locator('td').first()).toHaveCSS('background-color','rgb(255, 241, 242)');
 await expect(card.getByRole('link',{name:/UBSB2B04/})).toHaveAttribute('href',/b2bBrokerSearch=UBSB2B04/);
 await card.getByLabel('Rejection API refresh rate').selectOption('10');
 await page.reload();await expect(card.getByLabel('Rejection API refresh rate')).toHaveValue('10');
 await card.getByRole('button',{name:'Acknowledge',exact:true}).click();
 await expect(card.locator('.api-rejection-card__table tr.api-rejection-row--new')).toHaveCount(0);
 await expect(card.locator('.api-rejection-card__table').getByText('Pre-order rejection · #1488')).toBeVisible();
});

test('Order lifecycle combines FIX and fills, recovers zero results and preserves archive dates',async({page},testInfo)=>{
 await mockIncidentWorkspace(page);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:`${day}T09:00:00Z`,bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 const calls:URL[]=[];let observedDay=day,observedFixRequests=0;
 page.on('request',request=>{if(new URL(request.url()).pathname.endsWith('/fix-messages'))observedFixRequests++;});
 await page.route('**/api/screens/orders**',async route=>{
  const url=new URL(route.request().url());calls.push(url);
  if(url.pathname==='/api/screens/orders'){observedDay=url.searchParams.get('fromUtc')?.slice(0,10)??day;return route.fulfill({json:{...envelope,data:[{...order,orderTime:`${observedDay}T09:00:00Z`}]}});}
  if(url.pathname.endsWith('/executions'))return route.fulfill({json:{...envelope,data:[{executionId:'e1',operationNumber:'OP-1',operationTime:`${observedDay}T09:00:02Z`,lastShares:25,price:10,cumulativeQuantity:25,fillNumber:1}]}});
  if(url.pathname.endsWith('/fix-messages'))return route.fulfill({json:{data:[{id:'accepted',messageType:'8',timestamp:`${day}T09:00:01Z`,direction:'Out',b2BBrokerCode:'TEST-BROKER',clOrdID:'CL-101',fixMessage:'35=8\u0001150=0\u000137=101\u000111=CL-101\u0001'},{id:'cancel',messageType:'F',timestamp:`${day}T09:00:03Z`,direction:'In',b2BBrokerCode:'TEST-BROKER',clOrdID:'CL-102',fixMessage:'35=F\u000137=101\u000111=CL-102\u0001'}],rawFixAvailable:true,lastUpdatedUtc:new Date().toISOString()}});
  return route.fallback();
 });
 await page.goto(`/orders/101/journey?source=today&date=${day}`);
 const timeline=page.getByRole('region',{name:'Order lifecycle timeline'});
 await expect(timeline.getByRole('button',{name:/New order accepted/})).toBeVisible();
 await expect(timeline.getByRole('button',{name:/Fill 1/})).toBeVisible();
 const eventTitles=await timeline.locator('.order-lifecycle__event-title strong').allTextContents();
 expect(eventTitles).toEqual(['Order recorded','New order accepted','Fill 1','Cancel request']);
 await timeline.getByRole('button',{name:'Cancellations',exact:true}).click();
 await timeline.getByRole('button',{name:/Cancel request/}).click();
 await expect(page.getByRole('complementary',{name:'Selected lifecycle event'})).toContainText('CL-102');
 await timeline.getByLabel('Search timeline').fill('no-such-event');
 await expect(timeline.getByText('No events match these filters.')).toBeVisible();
 await timeline.getByRole('button',{name:'Clear timeline filters'}).click();
 await expect(timeline.getByRole('button',{name:/Fill 1/})).toBeVisible();
 const download=page.waitForEvent('download');
 await timeline.getByRole('button',{name:'Export timeline',exact:true}).click();
 expect((await download).suggestedFilename()).toBe('dma-order-101-timeline.csv');
 await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0);});
 if(process.env.CAPTURE_V2_SCREENSHOTS==='1')await page.screenshot({path:`test-results/screenshots/order-lifecycle-${testInfo.project.name}.png`,fullPage:true,scale:'css'});
 await page.route('**/api/screens/orders/101/fix-messages**',route=>route.fulfill({status:503,json:{error:'FIX unavailable'}}));
 await page.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(timeline.getByRole('button',{name:'Retry FIX'})).toBeVisible();
 await expect(timeline.getByRole('button',{name:/Fill 1/})).toBeVisible();
 await page.getByLabel('Order date (UTC)').fill('2026-10-15');
 await expect.poll(()=>calls.filter(url=>url.pathname==='/api/screens/orders').at(-1)?.searchParams.get('fromUtc')).toBe('2026-10-15T00:00:00.000Z');
 const before=observedFixRequests;
 await page.goto('/orders/101/journey?source=historical&date=2020-01-01');
 await expect(page.getByLabel('Order date (UTC)')).toHaveValue('2020-01-01');
 await expect(timeline).toContainText('FIX history is supplied only for current-day orders');
 expect(observedFixRequests).toBe(before);
 const request=calls.filter(url=>url.pathname==='/api/screens/orders').at(-1)!;
 expect(request.searchParams.get('source')).toBe('historical');expect(request.searchParams.get('fromUtc')).toBe('2020-01-01T00:00:00.000Z');expect(request.searchParams.get('toUtc')).toBe('2020-01-02T00:00:00.000Z');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 if(process.env.CAPTURE_V2_SCREENSHOTS==='1')await page.screenshot({path:`test-results/screenshots/order-lifecycle-archive-${testInfo.project.name}.png`,fullPage:true,scale:'css'});
 if(testInfo.project.name==='mobile-chromium')expect(await page.locator('.journey-context dl').evaluate(element=>getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(2);
});


test('table columns resize directly and preserve widths after reload',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','Desktop pointer and keyboard sizing.');
 await mockOrdersWorkspace(page);
 await page.goto('/orders');
 const handle=page.getByRole('button',{name:/^Resize .+ column$/}).first();
 await expect(handle).toBeVisible();
 const header=handle.locator('..');
 await handle.focus();await page.keyboard.press('Home');
 await expect.poll(()=>header.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBe(100);
 await page.keyboard.press('Shift+ArrowRight');
 await expect.poll(()=>header.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBe(150);
 const box=(await handle.boundingBox())!;
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 await page.mouse.down();await page.mouse.move(box.x+box.width/2+70,box.y+box.height/2,{steps:5});await page.mouse.up();
 await expect.poll(()=>header.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBe(220);
 await page.reload();
 await expect.poll(()=>header.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBe(220);
 await handle.dblclick();
 await expect.poll(()=>header.evaluate(element=>Math.round(element.getBoundingClientRect().width))).toBeLessThan(220);
});

for(const zone of ['Etc/GMT-2','Etc/GMT-3'])test.describe(`UTC rejection display in ${zone}`,()=>{
 test.use({timezoneId:zone});
 test('Rejection details fit viewport, show Tag 50 and expand in bounded steps',async({page})=>{
  await mockIncidentWorkspace(page);
  let requests=0;
  const data=Array.from({length:80},(_,index)=>({...apiRejections.data[0],dmaServiceMessageID:1000+index,orderID:null,senderSubId:'TRADER50',securityId:1001,marketId:7,rejectionReason:`Reason ${index}`,orderDateTime:'2026-11-13T06:01:19Z'}));
  await page.route('**/api/screens/monitoring/api-rejected-orders',route=>{requests++;return route.fulfill({json:{...apiRejections,data,totalCount:data.length,reportedCount:data.length}});});
  await page.goto('/monitoring');
  const card=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
  await expect(card.locator('tbody tr')).toHaveCount(25);
  await expect(card).not.toContainText('Check subsequent orders');
  const firstTime=card.locator('time').first();
  await expect(firstTime).toHaveText(zone==='Etc/GMT-2'?'13 Nov 2026, 08:01:19 GMT+2':'13 Nov 2026, 09:01:19 GMT+3');
  await card.getByRole('button',{name:/Show 25 more/}).click();
  await expect(card.locator('tbody tr')).toHaveCount(50);
  await expect(card.getByRole('button',{name:/Show 25 more/})).toBeVisible();
  await card.getByRole('button',{name:'Show fewer rejections'}).click();
  await expect(card.locator('tbody tr')).toHaveCount(25);
  await card.getByRole('button',{name:'Filters and full details'}).click();
  const dialog=page.getByRole('dialog',{name:'API rejected-order details'});
  await expect(dialog).toBeVisible();
  const box=await dialog.boundingBox(),viewport=page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(viewport.width+1);expect(box!.y+box!.height).toBeLessThanOrEqual(viewport.height+1);
  await expect(dialog.getByRole('columnheader',{name:/Tag 50/})).toBeVisible();
  await dialog.getByRole('searchbox',{name:'Search',exact:true}).fill('TRADER50');
  await expect(dialog.locator('nav')).toContainText('80 matching details');
  await dialog.getByRole('button',{name:'Close details'}).click();
  await expect(dialog).not.toBeVisible();
  expect(requests).toBeGreaterThan(0);
 });
});

test('Monitoring compact layout is a concise preview without layout switching',async({page})=>{
 await mockIncidentWorkspace(page);
 const data=Array.from({length:40},(_,index)=>({...apiRejections.data[0],dmaServiceMessageID:2000+index,senderSubId:'TRADER50'}));
 await page.route('**/api/screens/monitoring/api-rejected-orders',route=>route.fulfill({json:{...apiRejections,data,totalCount:data.length,reportedCount:data.length}}));
 await page.goto('/monitoring');
 const card=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
 await expect(card.locator('tbody tr')).toHaveCount(8);
 await expect(page.getByRole("button",{name:"Expanded",exact:true})).toHaveCount(0);
});

test('account code batches retry failures without repeating successful requests', async ({page}, testInfo) => {
 test.skip(testInfo.project.name!=='chromium','One desktop batch contract run.');
 await mockOrdersWorkspace(page);
 const lengths:number[]=[];
 await page.route('**/api/screens/account-codes/search',async route=>{
  const {codes}=route.request().postDataJSON() as {codes:string[]};
  lengths.push(codes.length);
  if(lengths.length===2)return route.fulfill({status:503,json:{error:'Batch unavailable'}});
  return route.fulfill({json:{...envelope,summary:{inputCount:codes.length,foundInputCount:0,missingInputCount:codes.length},data:[]}});
 });
 await page.goto('/codes');
 await page.getByRole('textbox',{name:/Account codes/}).fill(Array.from({length:115},(_,index)=>`ACC-${index}`).join('\n'));
 await expect(page.getByRole('status').filter({hasText:'65 of 115 checked'})).toContainText('50 failed');
 await page.getByRole('button',{name:'Retry failed batches'}).click();
 await expect(page.getByRole('status').filter({hasText:'115 of 115 checked'})).toBeVisible();
 expect(lengths).toEqual([50,50,15,50]);
});

test('Rejected Orders API combination mute suppresses only matching alerts', async ({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','One desktop mute contract run.');
 await mockIncidentWorkspace(page);
 await page.goto('/monitoring');
 const card=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
 await expect(card).toContainText('2 new');
 await card.getByRole('button',{name:'Mute combination'}).first().click();
 const mute=page.getByRole('dialog',{name:'Mute rejection combination'});
 await mute.getByRole('checkbox',{name:/Rejection reason: Latest API rejection/}).check();
 await mute.getByRole('button',{name:'Save mute'}).click();
 await expect(card).toContainText('1 new');
 await card.getByText('Active mutes (1)',{exact:true}).click();
 await card.getByRole('button',{name:'Unmute',exact:true}).click();
 await expect(card).toContainText('2 new');
});

test('workspace dark mode themes the Orders table and survives reload', async ({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','One desktop appearance contract run.');
 await mockOrdersWorkspace(page);
 await page.addInitScript(()=>{if(!localStorage.getItem("dma.ui.theme"))localStorage.setItem("dma.ui.theme","light")});
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:new Date(Date.now()-120_000).toISOString(),bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 await page.route(/\/api\/screens\/orders\?/,route=>route.fulfill({json:{...envelope,data:[order,{...order,orderId:'202',orderType:'Sell',orderStatus:'Rejected'},{...order,orderId:'303'}],totalCount:3}}));
 await page.goto('/orders');
 await page.getByLabel('Workspace tools',{exact:true}).click();
 const toggle=page.getByRole('button',{name:'Dark mode',exact:true});
 await toggle.click();
 await expect(toggle).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await expect(page.locator('.data-table thead th').first()).toHaveCSS('background-color','rgb(44, 64, 85)');
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await expect(page.locator('.orders-id-button')).toHaveCount(3);
 const table=page.locator('.data-table').first();
 const lowContrast=await table.locator('th, th *, td, td *').evaluateAll(nodes=>{
   function luminance(rgb:string){
     const [r,g,b]=rgb.match(/\d+/g)!.slice(0,3).map(value=>{
       const c=Number(value)/255;
       return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
     });
     return 0.2126*r+0.7152*g+0.0722*b;
   }
   return nodes.flatMap(node=>{
     if(!node.getClientRects().length || !Array.from(node.childNodes).some(n=>n.nodeType===3&&n.textContent?.trim()))return [];
     let surface=node;
     while(surface.parentElement && getComputedStyle(surface).backgroundColor==='rgba(0, 0, 0, 0)')surface=surface.parentElement;
     const bg=luminance(getComputedStyle(surface).backgroundColor);
     const fg=luminance(getComputedStyle(node).color);
     const ratio=(Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05);
     return ratio<4.5?[{label:node.textContent,ratio}]:[];
   });
 });
 expect(lowContrast).toEqual([]);
 await page.getByLabel('Workspace tools',{exact:true}).click();
 await toggle.click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});

test('All Cards acknowledges ringing events and keeps silent alerts pending',async({page})=>{
 await mockIncidentWorkspace(page);
 const ids:string[]=[];
 await page.route('**/api/screens/monitoring/events',route=>route.fulfill({json:{...envelope,data:[monitoringEvent,{...monitoringEvent,id:'silent',muted:true}].filter(event=>!ids.includes(event.id))}}));
 await page.route('**/api/screens/monitoring/cards/tag58/acknowledge',route=>{
  ids.push(route.request().postDataJSON().eventId);
  return route.fulfill({json:envelope});
 });
 await page.goto('/all-cards');
 await expect(page.locator('.card-wall')).toContainText('Tag 58 Rejections');
 await expect(page.locator('.card-wall')).toContainText('Rejected Orders API');
 const ack=page.getByRole('button',{name:/Acknowledge all ringing/});
 await ack.click();
 await expect(ack).toHaveCount(0);
 expect(ids).toEqual(['event-1']);
 await expect(page.locator('.card-wall')).toContainText('1 pending');
});

test('Home pairs bright numbers with dark surfaces by default',async({page})=>{
 await mockOrdersWorkspace(page);
 await page.goto('/');
 await expect(page.locator('.home-summary a').first()).toHaveCSS('background-color','rgb(25, 40, 57)');
 await expect(page.locator('.home-summary strong').first()).toHaveCSS('color','rgb(255, 255, 255)');
 await expect(page.locator('.home-shortcuts article a').first()).toHaveCSS('background-color','rgb(33, 53, 72)');
});

test('Outside click dismisses filters and column dialog',async({page})=>{
 await mockOrdersWorkspace(page);
 await page.goto('/orders');
 await page.locator('[aria-controls="orders-search-panel"]').click();
 await expect(page.locator('#orders-search-panel')).toBeVisible();
 await page.locator('.orders-active-scope').click();
 await expect(page.locator('#orders-search-panel')).toBeHidden();
 await page.getByRole('button',{name:'Columns',exact:true}).first().click();
 const dialog=page.locator('dialog.table-column-manager');
 await expect(dialog).toBeVisible();
 await page.mouse.click(2,2);
 await expect(dialog).toBeHidden();
});

test('ATDL stacks filters in one column',async({page})=>{
 await mockOrdersWorkspace(page);
 await page.route('**/api/screens/atdl-analysis**',route=>route.abort());
 await page.goto('/atdl-analysis');
 await expect(page.locator('.atdl-filter-main')).toHaveCSS('flex-direction','column');
});

test('Fullscreen orders page, clear and force cancel controls',async({page})=>{
 await mockOrdersWorkspace(page);
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:new Date(Date.now()-120_000).toISOString(),bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 await page.route(/\/api\/screens\/orders\?/,r=>r.fulfill({json:{...envelope,data:[{...order,orderId:new URL(r.request().url()).searchParams.get('page')==='2'?'202':'101'}],totalCount:101}}));
 await page.goto('/orders');
 await page.getByRole('button',{name:'Fullscreen',exact:true}).click();
 const panel=page.locator('[data-table-fullscreen]');
 const selection=await panel.locator(".orders-id-button").first().evaluate(element=>{const style=getComputedStyle(element,"::selection");return [style.color,style.backgroundColor];});
 expect(selection).toEqual(["rgb(16, 24, 32)","rgb(255, 220, 101)"]);
 await panel.locator('tbody .data-table__select-col').first().click({position:{x:3,y:3}});
 await panel.getByText('Show more orders').click();
 await expect(panel.locator('.orders-id-button')).toHaveText('#202');
 await panel.getByText('Clear selection',{exact:true}).first().click();
 await panel.getByText('Clear Filters',{exact:true}).click();
 await expect(panel.locator('.orders-id-button')).toHaveText('#101');
 await panel.locator('tbody .data-table__select-col').first().click({position:{x:3,y:3}});
 await panel.getByRole('link',{name:/Force cancel selected/}).click();
 await expect(page).toHaveURL(/force-cancel\?orderIds=101/);
});
test('Portal account creation requires matching password and shows sign-in name',async({page})=>{
 await mockOrdersWorkspace(page);
 await page.route('**/api/admin/desks',route=>route.fulfill({json:{desks:[{id:'egypt',name:'Egypt',scopes:['egypt'],revision:'1'}]}}));
 let submitted=false;
 await page.route('**/api/admin/users',route=>{
  if(route.request().method()==='POST'){
   const body=route.request().postDataJSON();
   submitted=body.username==='portal:alex'&&body.portalPassword==='Example-long-passphrase';
  }
  return route.fulfill({json:{users:[]}});
 });
 await page.goto('/access-control?section=users');
 await page.getByText('Add portal user',{exact:true}).click();
 await page.getByLabel('Full name',{exact:true}).fill('Alex');
 await page.getByLabel('Portal username').fill('alex');
 await expect(page.getByText('alex',{exact:true})).toBeVisible();
 await page.locator('[name=portalPassword]').fill('Example-long-passphrase');
 await page.locator('[name=confirmPassword]').fill('Different-long-passphrase');
 await page.getByText('Save user',{exact:true}).click();
 await expect(page.getByText('Passwords do not match.')).toBeVisible();
 expect(submitted).toBe(false);
 await page.locator('[name=confirmPassword]').fill('Example-long-passphrase');
 await page.getByText('Save user',{exact:true}).click();
 await expect.poll(()=>submitted).toBe(true);
});

test('Pending wall and Work inbox acknowledge all including silent events',async({page})=>{
 await mockIncidentWorkspace(page);
 const ids:string[]=[];
 await page.route('**/api/screens/monitoring/events',route=>route.fulfill({json:{...envelope,data:[monitoringEvent,{...monitoringEvent,id:'silent',muted:true}].filter(event=>!ids.includes(event.id))}}));
 await page.route('**/api/screens/monitoring/cards/tag58/acknowledge',route=>{
  ids.push(route.request().postDataJSON().eventId);
  return route.fulfill({json:envelope});
 });
 await page.goto('/all-cards');
 const wall=page.locator('.card-wall');
 await expect(wall.locator('a')).toHaveCount(2);
 await expect(wall).toContainText('Latest API rejection');
 await expect(wall).toContainText('Latest rejection');
 await expect(wall.locator('a').first()).toHaveCSS('animation-name','pendingCardPulse');
 await page.locator('.alert-bell__btn').click();
 await page.locator('.notification-inbox-header').getByText('Acknowledge all',{exact:true}).click();
 await expect(wall.locator('a')).toHaveCount(0);
 expect(ids.sort()).toEqual(['event-1','silent']);
});
test('Auto copy respects text selection and excludes password fields',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await mockOrdersWorkspace(page);
 await page.goto('/orders');
 const search=page.locator('.portal-table-search').first();
 await search.fill('COPY-123');
 await search.press('Control+a');
 await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('COPY-123');
 await page.evaluate(()=>{const p=document.createElement('input');p.type='password';p.id='sample-secret';document.body.prepend(p);});
 const secret=page.locator('#sample-secret');
 await secret.fill('test-secret');
 await secret.press('Control+a');
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('COPY-123');
 await page.locator('.orders-active-scope__label').dblclick();
 await expect.poll(()=>page.evaluate(async()=>(await navigator.clipboard.readText()).trim().toLowerCase())).toMatch(/^(active|view)$/);
});
test('Orders quick search finds an order beyond page one and updates filtered export',async({page})=>{
 await mockOrdersWorkspace(page);
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:new Date(Date.now()-120_000).toISOString(),bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 await page.route(/\/api\/screens\/orders\?/,route=>{
  const second=new URL(route.request().url()).searchParams.get('page')==='2';
  return route.fulfill({json:{...envelope,data:second?[{...order,orderId:'904321'}]:[order],totalCount:101}});
 });
 await page.goto('/orders');
 await expect(page.locator('.orders-id-button')).toHaveText('#101');
 await page.locator('.orders-ledger .portal-table-search').fill('904321');
 await expect(page.locator('.orders-id-button')).toHaveText('#904321');
 await page.locator('.orders-export-menu summary').click();
 await expect(page.getByText('Filtered Orders (1)',{exact:true})).toBeVisible();
});
test('Rejections search reaches rows after the compact preview',async({page})=>{
 await mockIncidentWorkspace(page);
 const data=Array.from({length:60},(_,i)=>({...apiRejections.data[0],dmaServiceMessageID:100+i,rejectionReason:i===0?'Unseen reject':'Other reject',orderDateTime:new Date(1760000000000+i*1000).toISOString()}));
 await page.route('**/api/screens/monitoring/api-rejected-orders',route=>route.fulfill({json:{...apiRejections,data,totalCount:data.length}}));
 await page.goto('/monitoring');
 const card=page.getByRole('article',{name:'Rejected Orders API monitoring card'});
 await expect(card.locator('tbody tr')).toHaveCount(8);
 await card.locator('.portal-table-search').fill('Unseen reject');
 await expect(card.locator('tbody')).toContainText('Unseen reject');
});

test('Market EGX uses scoped market ID and stays searchable during slow pagination',async({page})=>{
 await mockOrdersWorkspace(page);
 const order={orderId:'101',marketId:1,securityId:1001,orderType:'Buy',hubName:'DMA',b2bBroker:'TEST-BROKER',localBrokerCode:'LOCAL',account:'MASKED',clientName:'',market:'EGX',stock:'TEST',quantity:100,price:10,executedQuantity:25,executionCount:1,orderStatus:'Partial',fixStatus:'Sent',orderExpiryTerm:'Day',expiryDate:null,executionTerm:'Regular',ib:'',orderTime:new Date(Date.now()-120_000).toISOString(),bloombergCode:'TEST EY',reutersId:null,sedol:null,isin:'EG0001',exchangeSymbol:'TEST',rejectReason:null};
 await page.route('**/api/screens/orders/scope*',route=>route.fulfill({json:{...envelope,data:[{hubs:[],clientListGroups:[],markets:[{marketId:1,code:'EGX'},{marketId:2,code:'DFM'}],statuses:[],sides:[]}]}}));
 let release!:()=>void;
 const pause=new Promise<void>(resolve=>{release=resolve});
 await page.route(/\/api\/screens\/orders\?/,async route=>{
   const p=new URL(route.request().url()).searchParams;
   const scoped=p.get('marketId')==='1';
   if(scoped)await pause;
   const egypt=scoped||p.get('page')==='2';
   await route.fulfill({json:{...envelope,data:[egypt?order:{...order,orderId:'202',market:'DFM',marketId:2}],totalCount:scoped?1:101}});
 });
 await page.goto('/orders');
 const orders=page.locator('.orders-id-button');
 await expect(orders).toHaveText('#202');
 await page.getByRole('button',{name:'Choose Market values',exact:true}).click();
 const menu=page.getByRole('group',{name:'Market column filter',exact:true});
 await menu.getByRole('checkbox',{name:'EGX'}).check();
 await expect(page.getByText('Loading orders…',{exact:true})).toBeVisible();
 await expect(page.getByText('No matching rows',{exact:true})).toHaveCount(0);
 release();
 await expect(orders).toHaveText('#101');
 await menu.getByRole('checkbox',{name:'DFM'}).check();
 await expect(orders).toHaveCount(2);
});
