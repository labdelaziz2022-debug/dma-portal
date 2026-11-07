import {expect,test,type Page} from '@playwright/test';

const operator={id:'smoke-admin',email:'smoke.admin@efg.local',role:'admin',desks:['DMA'],canRevealNin:true,isSuperAdmin:true,displayName:'Smoke Admin'};
const envelope={data:[],lastUpdatedUtc:'2026-11-06T07:00:00.000Z',nextCursor:null,hasMore:false,totalCount:0,appliedScope:{},warnings:[]};

async function mockOrdersWorkspace(page:Page){
 await page.addInitScript(user=>{
  sessionStorage.setItem('dma-portal.token','local_smoke_token');
  localStorage.setItem('dma-portal.user',JSON.stringify(user));
 },operator);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/api/auth/config')return route.fulfill({json:{mode:'demo'}});
  if(url.pathname==='/api/auth/me')return route.fulfill({json:{user:operator}});
  if(url.pathname==='/api/screens/orders/scope')return route.fulfill({json:{...envelope,data:[{hubs:[{hubId:'1',hubName:'DMA Hub',b2bBrokers:[{b2bBrokerId:'908',code:'UX-908A4E7C'}]}],clientListGroups:[],markets:[],statuses:[],sides:[]}]}});
  if(url.pathname==='/api/screens/orders')return route.fulfill({json:{...envelope,summary:{matchingOrders:0,orderedQuantity:0,executedQuantity:0,executionCount:0,completedOrders:0}}});
  return route.fulfill({json:envelope});
 });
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

 await page.getByRole('button',{name:'Search & filters'}).click();
 const brokerFilter=page.getByLabel('B2B broker code',{exact:true});
 await brokerFilter.fill('UX-908A4E7C');
 const todayRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='today'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C';
 });
 await page.getByRole('button',{name:'Search orders'}).click();
 await todayRequest;

 await page.getByRole('tab',{name:/Historical/}).click();
 await page.getByRole('button',{name:'Search & filters'}).click();
 await brokerFilter.fill('UX-908A4E7C');
 const historicalRequest=page.waitForRequest(request=>{
  const url=new URL(request.url());
  return url.pathname==='/api/screens/orders'&&url.searchParams.get('source')==='historical'&&url.searchParams.get('b2bBrokerSearch')==='UX-908A4E7C'&&Boolean(url.searchParams.get('fromUtc'))&&Boolean(url.searchParams.get('toUtc'));
 });
 await page.getByRole('button',{name:'Search orders'}).click();
 await historicalRequest;
});
