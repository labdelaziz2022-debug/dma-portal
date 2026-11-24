const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup}=require('../../frontend/client/node_modules/react-dom/server');
let effects=[],notifications=[],routes=[],focused=0;
global.localStorage={getItem:()=>null,setItem:()=>{}};
global.window={Notification:{permission:'granted'},focus:()=>focused++,location:{pathname:'/',assign:()=>assert.fail('Notification must not reload the page')}};
global.Notification=class {
 static permission='granted';
 constructor(){notifications.push(this);}
 close(){this.closed=true;}
};
const mocks={
 react:{...React,useEffect:effect=>effects.push(effect)},
 'react-router-dom':{useNavigate:()=>path=>routes.push(path)},
 './AuthContext':{useAuth:()=>({user:{id:'admin',role:'admin'}})},
 '../lib/permissions':{canAccessScreen:()=>true},
 '../lib/alerts':{playAlertBeep:()=>{},inQuietHours:()=>false},
 './AlertsContext':{useAlertsStore:()=>({notifyPrefs:{sound:false,quietFrom:'22:00',quietTo:'07:00'}})},
 '../lib/monitoringEvent':{monitoringRejectionLabel:()=> 'Rejected'},
 '../api/screens/monitoring':{},'../api/screens/portalApis':{},'../api/screens/accountCodes':{}
};
try{
 let calls=0;
 const event={id:'event ?&',cardId:'card /?',cardTitle:'Rejections',newRowCount:1,severity:'warning',alertMode:'bell',createdAtUtc:new Date().toISOString(),rowPreview:{RejectReason:'Rejected'}};
 const monitoring=load('frontend/client/src/context/MonitoringAlertsContext.tsx',{
  ...mocks,'@tanstack/react-query':{useQueryClient:()=>({}),useQuery:options=>options.queryKey[0]==='api-rejected-orders'?({data:{configured:true,data:[],totalCount:0,reportedCount:0,warnings:[],lastUpdatedUtc:null}}):({data:{data:calls++===0?[]:[event]}})}
 });
 renderToStaticMarkup(React.createElement(monitoring.MonitoringAlertsProvider));
 effects.forEach(effect=>effect());
 assert.equal(notifications.length,1);
 const click=new Event('click',{cancelable:true});
 notifications[0].onclick(click);
 assert.equal(click.defaultPrevented,true);
 assert.equal(routes[0],'/monitoring/card%20%2F%3F?event=event%20%3F%26');
 assert.equal(notifications[0].closed,true);
 effects=[];
 const accounts=load('frontend/client/src/context/AccountCodeAlertsContext.tsx',{
  ...mocks,'@tanstack/react-query':{useQuery:()=>({data:{data:[{duplicateGroups:2,extraRows:3,fingerprint:'new'}]}})}
 });
 renderToStaticMarkup(React.createElement(accounts.AccountCodeAlertsProvider));
 effects.forEach(effect=>effect());
 assert.equal(notifications.length,2);
 notifications[1].onclick();
 assert.equal(routes[1],'/codes?tab=coverage&issue=duplicate');
 assert.equal(notifications[1].closed,true);
 assert.equal(focused,2);
 console.log('Passed: monitoring and account notification clicks focus the app, navigate without a document reload, preserve encoded IDs and close the notification.');
}finally{delete global.window;delete global.Notification;delete global.localStorage;}
