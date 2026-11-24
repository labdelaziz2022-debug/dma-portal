const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {aggregateFlow,flowQuality,matchingOrdersPath,ordersRangeSupported}=load('frontend/client/src/lib/tradeAnalysisLenses.ts');
const base={broker:'Shared label',rawB2BrokerCode:'BROKER1',b2bBrokerId:1,accountsBrokerId:12,accountsAdviserId:40,internationalBrokerName:'IB',adviserName:'Same adviser',clientName:'Same client name',accountCode:'ACCOUNT',bloomberg:'COMI EY',securityId:1,marketName:'EGX',marketId:1,currencyCode:'EGP',direction:'Buy',quantity:10,totalAmountUSD:100,totalAmountLocalCurrency:5000};
const data=[base,{...base,quantity:20,totalAmountUSD:200,totalAmountLocalCurrency:10000,direction:'Sell'}, {...base,marketId:3,marketName:'ADX',currencyCode:'AED',b2bBrokerId:2,accountsBrokerId:13,accountsAdviserId:40,quantity:5,totalAmountUSD:30,totalAmountLocalCurrency:110}];
for(const lens of ['brokers','advisers','clients','securities','markets','currencies']){
 const groups=aggregateFlow(data,lens,true);
 assert.equal(groups.reduce((sum,r)=>sum+r.grossUsd,0),330,lens+' preserves USD');
 assert.equal(groups.reduce((sum,r)=>sum+r.quantity,0),35,lens+' preserves quantity');
 assert.equal(groups.reduce((sum,r)=>sum+r.sourceGroups,0),3,lens+' counts source groups, not orders');
}
const clients=aggregateFlow(data,'clients',true);assert.equal(clients.length,2,'same account string in different markets is not presumed one client');
assert.equal(aggregateFlow(data,'advisers',true).length,2,'same adviser name across IBs stays separate');
const broker=aggregateFlow(data,'brokers',true)[0];assert.deepEqual(broker.localTotals,{EGP:15000,AED:110});assert.equal(broker.brokers,2);assert.equal(broker.netUsd,-70);assert.equal(broker.buyQuantity,15);assert.equal(broker.sellQuantity,20);
const hidden=aggregateFlow(data,'brokers',false)[0];assert.equal(hidden.grossUsd,null);assert.equal(hidden.buyUsd,null);assert.deepEqual(hidden.localTotals,broker.localTotals);
assert.equal(aggregateFlow([{...base,totalAmountUSD:NaN}],'brokers',true)[0].grossUsd,null,'unknown USD never becomes zero');
assert.equal(aggregateFlow([{...base,accountCode:null,clientName:null}],'clients',true)[0].resolved,false);
const many=Array.from({length:120},(_,i)=>({...base,b2bBrokerId:i,broker:'B'+i,totalAmountUSD:i+1}));const ranked=aggregateFlow(many,'brokers',true);assert.equal(ranked[0].grossUsd,120);assert.equal(ranked.reduce((s,r)=>s+r.grossUsd,0),7260);
assert.equal(ordersRangeSupported('historical','2026-10-01','2026-10-31'),true);assert.equal(ordersRangeSupported('historical','2026-09-01','2026-10-31'),false);
const path=matchingOrdersPath(base,'historical','2026-10-01','2026-10-31'),q=new URL(path,'https://test.local').searchParams;
assert.equal(q.get('account'),'ACCOUNT');assert.equal(q.get('accountMode'),'in');assert.equal(q.get('fromUtc'),'2026-10-01T00:00:00Z');assert.equal(q.get('toUtc'),'2026-11-01T00:00:00.000Z');assert.equal(q.get('securityId'),'1');assert.equal(q.get('b2bBrokerId'),'1');
const {filterDraftChanged}=load('frontend/client/src/lib/filterDraft.ts');assert.equal(filterDraftChanged({a:1,b:2},{b:2,a:1}),false);assert.equal(filterDraftChanged({a:'private-account'},{a:''}),true);
const {NAV_GROUPS,ROUTE_DEFS,navigationCategory}=load('frontend/client/src/routeConfig.ts');const paths=NAV_GROUPS.flatMap(g=>g.paths);assert.equal(new Set(paths).size,paths.length);assert.deepEqual([...paths].sort(),ROUTE_DEFS.map(r=>r.path).sort());assert.equal(navigationCategory('/orders/1/journey'),'Operations');assert.equal(navigationCategory('/router/rules'),'Connectivity & routing');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
function nav(role,collapsed=false){const {V2Sidebar}=load('frontend/client/src/v2/components/V2Sidebar.tsx',{'../../context/AuthContext':{useAuth:()=>({user:{role,email:'test@example.local'}})},'react-router-dom':{NavLink:({to,children})=>React.createElement('a',{href:to},children)}});return render(React.createElement(V2Sidebar,{mobileOpen:false,onNavigate(){},collapsed}));}
const admin=nav('admin');for(const g of NAV_GROUPS)assert(admin.includes(g.label.replace(/&/g,'&amp;')));assert(admin.includes('EFG ET Portal'));assert(!nav('et_member').includes('href="/access-control"'));assert(!nav('brokerage_support').includes('href="/force-cancel"'));assert(nav('admin',true).includes('href="/orders"'));
assert.equal(flowQuality(data).sourceGroups,3);
console.log('Passed: complete-dataset analytic aggregation, identity disambiguation, currency/unknown-USD safeguards, matching-order scope, filter drafts and role-aware navigation preservation.');
const {ProtectedRoute}=load('frontend/client/src/components/ProtectedRoute.tsx',{
 '../context/AuthContext':{useAuth:()=>({user:{role:'admin'},authMode:'loading'})},
 'react-router-dom':{useLocation:()=>({pathname:'/analysis'}),Navigate:()=>null},
 './LdapLogin':{LdapLogin:()=>null},'./AdminLogin':{AdminLogin:()=>null}
});
const pending=render(React.createElement(ProtectedRoute,{screen:'analysis'},React.createElement('p',null,'Sensitive screen query child')));
assert(pending.includes('Restoring your workspace'));assert(!pending.includes('Sensitive screen query child'));
