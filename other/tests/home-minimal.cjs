const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
function page(failed){
 const {CommandCenterPage}=load('frontend/client/src/pages/CommandCenterPage.tsx',{
  '../components/MarketSchedulePanel':{MarketSchedulePanel:()=>React.createElement('section',null,'Market phases')},
  'react-router-dom':{Link:({to,children,...props})=>React.createElement('a',{href:to,...props},children)},
  '../api/screens/overview':{fetchOverview:()=>{}},'../api/queryKeys':{queryKeys:{overview:()=>['overview']}},
  '../lib/useScreenQuery':{STALE_TIME:{reporting:0},useScreenQuery:()=>({isError:failed,isPending:false,isRefreshing:false,refresh:()=>{},data:{data:[{ordersToday:1248,rejectedOrders:12,systemHealth:[{status:'healthy'}]}]}})},
  '../context/MonitoringAlertsContext':{useMonitoringAlerts:()=>({pendingEvents:[],isLoading:false})},
  '../context/AuthContext':{useAuth:()=>({user:{id:'fixture',role:'administrator'}})},
  '../lib/permissions':{canAccessScreen:()=>true},
  '../routeConfig':{ROUTE_DEFS:[{path:'/orders',label:'Orders',icon:'O',screen:'orders'},{path:'/monitoring',label:'Monitoring',icon:'M',screen:'monitoring'},{path:'/tasks',label:'Tasks',icon:'T',screen:'tasks'},{path:'/investigation',label:'Investigation',icon:'I',screen:'investigation'}]},
  '../components/PortalSelect':{PortalSelect:({children,...props})=>React.createElement('select',props,children)},
  '../components/ErrorBanner':{ErrorBanner:({message})=>React.createElement('p',{role:'alert'},message)},
  './OperationsSuite.css':{}
 });
 return render(React.createElement(CommandCenterPage));
}
const healthy=page(false);assert(healthy.includes('1,248'));assert(healthy.includes('Market phases'));assert(healthy.includes('Needs attention'));assert(!healthy.includes('Operator observations'));assert(!healthy.includes('Latest DMA orders'));
const failed=page(true);assert(!failed.includes('1,248'));assert(failed.includes('Order totals are unavailable'));assert(failed.includes('Market phases'));
const {MarketCountryIcon}=load('frontend/client/src/components/MarketCountryIcon.tsx');
for(const [id,country] of [[1,'Egypt'],[3,'United Arab Emirates'],[9,'United Arab Emirates'],[14,'Saudi Arabia'],[7,'Kuwait'],[11,'Qatar'],[10,'Oman']])assert(render(React.createElement(MarketCountryIcon,{marketId:id})).includes(country));
console.log('Passed: minimal Home, removal of observations, real summary values, honest unavailable totals and accessible country icons.');
