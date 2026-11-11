import {expect,test,type Page} from '@playwright/test';

const operator={id:'smoke-admin',email:'smoke.admin@efg.local',role:'admin',desks:['DMA'],canRevealNin:true,isSuperAdmin:true,displayName:'Smoke Admin'};
const envelope={data:[],lastUpdatedUtc:'2026-11-06T07:00:00.000Z',nextCursor:null,hasMore:false,totalCount:0,appliedScope:{},warnings:[]};
const brokerScope=Array.from({length:10},(_,index)=>({b2bBrokerId:index===0?'908':String(909+index),code:index===0?'UX-908A4E7C':`UX-BROKER-${index}`}));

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

async function ensureOrdersFiltersOpen(page:Page){
 const toggle=page.getByRole('button',{name:/^(?:Search & filters|Hide filters)$/});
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
 const onboarding=page.getByRole('dialog',{name:/Welcome/});
 if(await onboarding.isVisible())await onboarding.getByRole('button',{name:'Skip'}).click();
 const filterBox=await page.locator('.orders-commandbar').boundingBox();
 const tableBox=await page.locator('.data-table-scroll').boundingBox();
 expect(filterBox).not.toBeNull();expect(tableBox).not.toBeNull();
 expect(tableBox!.height).toBeGreaterThan(filterBox!.height);

 await ensureOrdersFiltersOpen(page);
 const brokerFilter=page.getByLabel('B2B broker code',{exact:true});
 await brokerFilter.fill('UX-908A4E7C');
 const todayRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='today'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C';
 });
 await page.getByRole('button',{name:'Search orders'}).click();
 await todayRequest;

 await page.getByRole('tab',{name:/Historical/}).click();
 await ensureOrdersFiltersOpen(page);
 await brokerFilter.fill('UX-908A4E7C');
 const historicalRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='historical'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C'&&Boolean(url.searchParams.get('fromUtc'))&&Boolean(url.searchParams.get('toUtc'));
 });
 await page.getByRole('button',{name:'Search orders'}).click();
 await historicalRequest;
});

test('V2 Orders preview keeps the table first and sends broker filters through the real API adapter',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The V2 workflow needs one desktop contract run.');
 await mockOrdersWorkspace(page);
 await page.goto('/preview/orders');
 await expect(page.locator('[data-ui="v2"].v2-shell')).toBeVisible();
 await expect(page.getByRole('heading',{name:'DMA Orders'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Search & filters'})).toHaveAttribute('aria-expanded','false');
 await expect(page.getByRole('region',{name:'DMA orders'})).toBeVisible();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
 expect(overflow).toBeLessThanOrEqual(1);

 await ensureOrdersFiltersOpen(page);
 await page.getByLabel('B2B broker code',{exact:true}).fill('UX-908A4E7C');
 const request=page.waitForRequest(candidate=>{
  const url=new URL(candidate.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C';
 });
 await page.getByRole('button',{name:'Search orders'}).click();
 await request;
 await expect(page.getByRole('button',{name:/B2B broker: UX-908A4E7C/})).toBeVisible();

 await page.getByRole('button',{name:/More filters/}).click();
 const brokerSelect=page.locator('label').filter({hasText:'B2B broker'}).filter({has:page.locator('.portal-select')}).last();
 await expect(brokerSelect.locator('select')).toHaveCSS('padding-right','62px');
 const brokerPicker=brokerSelect.locator('.portal-select__find');
 await expect(brokerPicker).toHaveAccessibleName('Search B2B broker');
 await brokerPicker.focus();
 await page.keyboard.press('Enter');
 await expect(brokerPicker).toHaveAttribute('aria-expanded','true');
 await expect(page.locator('.v2-shell > .portal-option-picker')).toBeVisible();
});

test('V2 preview redirects users outside the controlled super-admin audience',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='chromium','The preview gate needs one desktop contract run.');
 await mockOrdersWorkspace(page,{...operator,id:'smoke-admin-standard',isSuperAdmin:false});
 await page.goto('/preview/orders');
 await expect(page).toHaveURL(/\/orders$/);
 await expect(page.locator('[data-ui="v2"].v2-shell')).toHaveCount(0);
});

test('V2 mobile navigation keeps focus out of the obscured workspace',async({page},testInfo)=>{
 test.skip(testInfo.project.name!=='mobile-chromium','The navigation drawer contract needs the narrow viewport.');
 await mockOrdersWorkspace(page);
 await page.goto('/preview/orders');
 const menu=page.getByRole('button',{name:'Open navigation'});
 await menu.click();
 await expect(page.locator('#v2-primary-navigation')).toBeVisible();
 await expect(page.locator('.v2-shell__workspace')).toHaveAttribute('inert','');
 await expect(page.locator('#v2-primary-navigation a').first()).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(page.locator('.v2-shell__workspace')).not.toHaveAttribute('inert','');
 await expect(menu).toBeFocused();
});
