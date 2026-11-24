const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
let download;
const {exportWorkspaceRows}=load('frontend/client/src/lib/workspaceExport.ts',{'./format':{downloadCsv:(name,csv)=>download={name,csv}}});
exportWorkspaceRows('mapped.csv',[{broker:' =HYPERLINK("unsafe")',text:'Reason, with full\ntext',value:123},{broker:'Normal',additional:'new column'}]);
assert.equal(download.name,'mapped.csv');assert(download.csv.includes("' =HYPERLINK"));assert(download.csv.includes('"Reason, with full\ntext"'));assert(download.csv.includes('additional'));assert(download.csv.includes('123'));assert(!download.csv.includes('undefined'));
exportWorkspaceRows('chosen.csv',[{broker:'A',value:123,secret:'omit'}],['value','broker']);assert.equal(download.csv,'"value","broker"\r\n"123","A"');
const ui=load('frontend/client/src/components/OperationsWorkspace.tsx',{'./OperationsWorkspace.css':{},'../lib/workspaceExport':{exportWorkspaceRows(){}}});
const filters=render(React.createElement(ui.OperationsFilters,{count:3},React.createElement('input',{defaultValue:'Broker A',name:'broker'})));
assert(filters.includes('<details'));assert(!filters.includes(' open=""'));assert(filters.includes('Broker A'));assert(filters.includes('3 shown'));
const record=render(React.createElement(ui.OperationsRecord,{row:{accountRule:'Account begins with ABC; preserve full long explanation',missing:null,enabled:false}}));assert(record.includes('Account begins with ABC; preserve full long explanation'));assert(record.includes('Not supplied'));assert(record.includes('No'));assert(!record.includes('undefined'));
const header=render(React.createElement(ui.OperationsHeader,{title:'Routing',lastUpdatedUtc:null,isRefreshing:true,onRefresh(){}}));assert(header.includes('aria-busy="true"'));assert(header.includes('disabled'));assert(header.includes('Loading'));
// An unavailable execution query must not be rendered as an empty successful fill list.
const order={orderId:123,orderTime:'2026-10-15T09:00:00Z',quantity:100,executedQuantity:50,price:10,market:'ADX',marketId:3,securityId:'101',bloombergCode:'TEST UH',b2bBroker:'Broker A',account:'ABC',orderStatus:'Partial',fixStatus:'Partial',orderType:'Buy',orderExpiryTerm:'Day'};
let n=0;
const {OrderJourneyPage}=load('frontend/client/src/pages/OrderJourneyPage.tsx',{
 '../components/OperationsWorkspace.css':{},'./OperationsSuite.css':{},
 '@tanstack/react-query':{useQuery:()=>++n===1?{data:{data:[order]},refetch(){}}:{isError:true,isPending:false,data:undefined,refetch(){}}},
 'react-router-dom':{useParams:()=>({orderId:'123'}),useSearchParams:()=>[new URLSearchParams()],Link:({to,children,...props})=>React.createElement('a',{href:to,...props},children)},
 '../api/screens/orders':{fetchOrders(){},fetchOrderExecutions(){}},'../api/client':{ApiError:class extends Error{}},
 '../api/screens/portalApis':{fetchOrderApiFixMessages(){}},
 '../context/AuthContext':{useAuth:()=>({user:{id:'fixture-user'}})},
 '../context/WorkspaceContext':{useWorkspace:()=>({investigationItems:[],pinItem(){}})},
 '../components/OperationsWorkspace':{OperationsExport:()=>null}
});
const journey=render(React.createElement(OrderJourneyPage));assert(journey.includes('Execution history is unavailable'));assert(!journey.includes('Awaiting execution'));assert(journey.includes('Remaining quantity: 50'));assert(journey.includes('timestamps are not supplied'));
console.log('Passed: safe visible-row CSV export, retained filter controls, complete metadata, honest refresh states, and failed execution history distinguished from no fills.');
