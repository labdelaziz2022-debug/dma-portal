const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
const {OrderIdentity}=load('frontend/client/src/components/OrderIdentity.tsx');
const html=render(React.createElement(OrderIdentity,{id:1234,name:'Client <Example>',kind:'Client'}));
assert(html.indexOf('1234')<html.indexOf('Client &lt;Example&gt;'));
assert(!render(React.createElement(OrderIdentity,{name:'Unresolved',kind:'IB'})).includes('undefined'));
let report={data:[{id:'msg1',fixMessage:'8=FIX.4.2\x0135=D\x011=ACCOUNT\x01',b2BBrokerCode:'BROKER',clOrdID:'C1',direction:'In',messageType:'D',timestamp:'2026-11-02T09:00:00'}],rawFixAvailable:true};
const {OrderApiFixMessages}=load('frontend/client/src/components/OrderApiFixMessages.tsx',{
 '../api/screens/portalApis':{fetchOrderApiFixMessages(){throw Error('SSR must not fetch');}},
 '../context/AuthContext':{useAuth:()=>({user:{id:'u'}})},
 '../context/WorkspaceContext':{useWorkspace:()=>({investigationItems:[],pinItem:async()=>{}})},
 '../lib/brokerAnalysisPeriod':{brokerReportingDay:()=> '2026-11-02'},
 '@tanstack/react-query':{useQuery:()=>({data:report,isPending:false})}
});
const props={orderId:'1',source:'today',orderTime:'2026-11-02T09:00:00'};
let fix=render(React.createElement(OrderApiFixMessages,props));
assert(fix.includes('aria-pressed="true"'));assert(fix.includes('Select FIX message'));assert(fix.includes('Decoded fields'));assert(fix.includes('Raw FIX'));assert(fix.includes('Message health'));assert(fix.includes('Differences'));
report={data:[{...report.data[0],fixMessage:null,clOrdID:null}],rawFixAvailable:false};
fix=render(React.createElement(OrderApiFixMessages,props));assert(!fix.includes('ACCOUNT'));assert(/restricted/i.test(fix));assert(!fix.includes('order-fix-raw'));
fix=render(React.createElement(OrderApiFixMessages,{...props,source:'historical'}));assert(fix.includes('current-day orders'));assert(!fix.includes('Select FIX message'));
console.log('Passed: ID above name, escaped labels, FIX journey timeline/health/differences, permission restrictions and historical empty state.');
const fs=require('node:fs');
const ordersPage=fs.readFileSync('frontend/client/src/pages/OrdersPage.tsx','utf8'),portalCss=fs.readFileSync('frontend/client/src/PortalPremium.css','utf8');
assert(ordersPage.includes('portal-order-workspace'));assert(ordersPage.includes('Complete order details, executions and FIX message journey'));
assert(portalCss.includes('.portal-order-drawer{position:fixed;inset:0;margin:0;width:100vw;height:100dvh'));
assert(portalCss.includes('grid-template-columns:minmax(330px,.62fr) minmax(700px,1.8fr)'));
const compatibility=fs.readFileSync('backend/server/src/routes/orders.ts','utf8');
assert(compatibility.includes('clientId:user.entitlements.canRevealNin?row.clientId:null'));
const nativeSql=fs.readFileSync('backend/DmaPortal.Api/Sql/Orders.sql','utf8');
assert(nativeSql.includes('CASE WHEN @ShowClientNames=1 THEN etClientKey.clientId END AS clientId'));
(async()=>{
 let query;
 const {findOrders}=load('backend/server/src/db/ordersRepository.ts',{'./sqlServer':{ordersDatabase:()=> 'DMA',orderHistoryDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({input(){return this;},query:async sql=>{query=sql;return{recordset:[{orderId:1,clientId:1234,internationalBrokerId:12,clientName:'Actual client',internationalBrokerName:'Actual IB'}]};}})})}});
 const result=await findOrders({source:'today',fromUtc:new Date('2026-11-02'),toUtc:new Date('2026-11-03'),offset:0,fetchLimit:25});
 assert.equal(result.rows[0].clientId,1234);assert.equal(result.rows[0].internationalBrokerId,12);
 assert(query.includes('etClientKey.clientId,etBroker.internationalBrokerId'));
 console.log('Passed: SQL identifier mapping and compatibility/native account-reveal guards.');
})().catch(error=>{console.error(error);process.exitCode=1});
