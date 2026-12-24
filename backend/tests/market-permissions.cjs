const assert=require('node:assert/strict');
const crypto=require('node:crypto');
process.env.GATEWAY_SIGNING_SECRET=crypto.randomBytes(32).toString('hex');
const {createApp}=require('../dist/app');
const {gridSql}=require('../dist/db/ordersRepository');
const input={quick:{column:'',text:'AA'},selected:{market:['DFM','EGX']},text:{orderExpiryTerm:{mode:'exact',query:"GTC' OR 1=1"}}};
const params=[];
const sql=gridSql(JSON.stringify(input),false,v=>'@test'+params.push(v)).join(' AND ');
assert.match(sql,/expiryTerm.NameE/);
assert.match(sql,/s.MarketID/);
assert.doesNotMatch(sql,/GTC|etClient.clientName/);
assert.throws(()=>gridSql(JSON.stringify({...input,selected:{invalid:['x']}}),false,()=>''));
const server=createApp().listen(0,'127.0.0.1',async()=>{
 try{
  const data=Buffer.from(JSON.stringify({aud:'dma-legacy',userId:'ad-test',email:'test',displayName:'Test',role:'et_member',desks:[],canRevealNin:false,isSuperAdmin:false,issuedAtUtc:new Date().toISOString(),access:{screens:['orders'],markets:[1],cancelMarkets:[],allMarkets:false}})).toString('base64url');
  const mac=crypto.createHmac('sha256',process.env.GATEWAY_SIGNING_SECRET).update('gateway:'+data).digest('hex');
  for(const path of ['force-cancel/reference','force-cancel/delivery-status','force-cancel/send','account-codes/reference']){
   const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/screens/'+path,{headers:{authorization:'Bearer gateway_'+data+'.'+mac},method:path.endsWith('send')?'POST':'GET'});
   assert.equal(res.status,403,path);
  }
  console.log('Restricted API and grid assertions passed');
 }finally{server.close()}
});
