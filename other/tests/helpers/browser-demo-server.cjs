// Local browser fixture: isolated state, synthetic reporting data, no SQL or outbound APIs.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const load=require('./load-ts.cjs');
process.chdir(path.resolve(__dirname,'../../..'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'dma-v2-browser-'));
for(const key of ['TEAM_TASKS_FILE','USER_SETTINGS_FILE','MONITORING_STATE_FILE','SERVICE_MONITOR_STATE_FILE','PORTAL_API_STATE_FILE','API_MONITOR_CARDS_STATE_FILE','FORCE_CANCEL_STATE_FILE','ATDL_REFERENCE_CACHE_FILE'])process.env[key]=path.join(temp,key+'.json');
for(const key of ['ORDERS_DATA_SOURCE','TRADE_ANALYSIS_DATA_SOURCE','STREAM_ANALYSIS_DATA_SOURCE','ATDL_DATA_SOURCE'])process.env[key]='mock';
process.env.NODE_ENV='test';
process.env.ROUTING_WRITES_ENABLED='false';
process.env.FORCE_CANCEL_POST_ENABLED='false';
const sqlType=()=>({});sqlType.MAX=-1;
const {createApp}=load('backend/server/src/app.ts',{
 'mssql/msnodesqlv8':{Int:sqlType,NVarChar:sqlType,VarChar:sqlType},
 '../db/enabledMarketsRepository':{getEnabledDmaMarkets:async()=>({ids:new Set([1,2,3,4,5,6]),codes:new Set()})},
 '../lib/portalReadTransport':{requestPortalReadApi:async()=>{throw Error('Outbound APIs are disabled in the browser fixture.');}},
});
const server=createApp().listen(0,'127.0.0.1',()=>process.send?.({url:`http://127.0.0.1:${server.address().port}`}));
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
