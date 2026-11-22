const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const sql=load('backend/server/src/db/etIdentitySql.ts'),old=process.env.SQL_CLIENTS_LOCAL_DATABASE;process.env.SQL_CLIENTS_LOCAL_DATABASE='BS';
 try{
  assert.equal(sql.etDatabase(),'[BS]');assert.throws(()=>sql.quoteIdentityDatabase('BS];DELETE'));
  const joins=sql.brokerIdentityApply('b.Code')+sql.clientIdentityApply('o.RequestAccountCode','s.MarketID','[DMA]');
  assert(joins.includes('COUNT(DISTINCT ac.AccountID)=1'));assert(joins.includes('COUNT(DISTINCT ec.NameE)=1'));assert(joins.includes('SELECT DISTINCT B2BBrokerID'));assert(joins.includes('ac.MarketID=s.MarketID'));assert(!joins.includes('EGY-BROKDBN3'));assert(!/\bINSERT|\bUPDATE|\bDELETE/.test(joins));
  const {automaticBrokerGroups,brokerCodesForGroup}=load('backend/server/src/db/etBrokerGroups.ts');
  const records=[{code:'A1',internationalBrokerId:12,internationalBrokerName:'International A',adviserId:40,adviserName:'Adviser One'},{code:'A2',internationalBrokerId:12,internationalBrokerName:'International A',adviserId:41,adviserName:'Adviser Two'},{code:'B1',internationalBrokerId:13,internationalBrokerName:'International B',adviserId:40,adviserName:'Adviser One'},{code:'UNRESOLVED',internationalBrokerId:null,internationalBrokerName:null,adviserId:null,adviserName:null}];
  const groups=automaticBrokerGroups([...records,records[0]]);assert.equal(groups.length,5);assert.deepEqual(groups.find(g=>g.id==='auto:ib:12').rawCodes,['A1','A2']);assert.equal(groups.find(g=>g.id==='auto:ibfm:12:40').name,'International A · Adviser One');assert(groups.every(g=>g.automatic));assert(!groups.some(g=>g.rawCodes.includes('UNRESOLVED')));assert.equal(groups.filter(g=>g.name.endsWith('Adviser One')).length,2,'same adviser across different IBs must not merge');
  assert.deepEqual(await brokerCodesForGroup('clg-1'),['JPMO1EG','JPMO2AE','JPMOKSA1']);
  const lib=load('backend/server/src/lib/brokerClientAnalysis.ts'),user={userId:'u',role:'admin',entitlements:{desks:['saudi'],canRevealNin:false}},row={orderDate:'2026-11-01',broker:'MS',bloomberg:'ABC EY',direction:'Buy',nin:'100123',market:'EGX',currency:'USD',dollarRate:1,system:'DMA',localAmount:100,usdAmount:100,quantity:10,clientName:'Private End Client'};
  const masked=lib.protectAnalysisRecords([row],user,false);assert.equal(masked[0].clientName,null);assert(!JSON.stringify(lib.analysisExportRows(masked)).includes('Private End Client'));
  const clear=lib.protectAnalysisRecords([row],{...user,entitlements:{...user.entitlements,canRevealNin:true}},true);assert.equal(lib.groupClientAnalysis(clear,'clients')[0].clientName,'Private End Client');assert.equal(lib.analysisProfile(clear,clear[0].clientKey).clientName,'Private End Client');assert.equal(lib.analysisTotals(clear).grossUsd,100);
  let text,bindings;const repository=load('backend/server/src/db/ordersRepository.ts',{'./sqlServer':{ordersDatabase:()=> 'DMA',orderHistoryDatabase:()=> 'Arch_dma',getSqlPool:async()=>({request:()=>{bindings={};return{input(k,_t,v){bindings[k]=v;return this},query:async value=>{text=value;return{recordset:[]}}}}})}});
  await repository.findOrders({source:'historical',fromUtc:new Date('2026-10-01'),toUtc:new Date('2026-10-02'),fetchLimit:100,offset:0,b2bBrokerSearch:'Adviser One',automaticBrokerId:12,automaticAdviserId:40});
  assert.equal(bindings.BrokerIdentitySearch,'%Adviser One%');assert.equal(bindings.AutomaticIB,12);assert.equal(bindings.AutomaticAdviser,40);assert(text.includes('[BS].dbo.ETAccountsAdvisers'));assert(text.indexOf('etBroker.internationalBrokerId=@AutomaticIB')<text.indexOf('OFFSET @Offset'));assert(text.includes('etClient.clientName AS clientName'));assert(text.includes('[DMA].DMA.AccountCodes'));
  await repository.findOrders({source:'historical',fromUtc:new Date('2026-10-01'),toUtc:new Date('2026-10-02'),fetchLimit:100,offset:0,b2bBrokerSearch:'UX-908A4E7C'});
  assert.equal(bindings.BrokerIdentitySearch,'%UX-908A4E7C%');assert(text.includes('b.Code LIKE @BrokerIdentitySearch'));assert(!text.includes('ib.NameE LIKE @BrokerIdentitySearch'),'broker-code predicates must not depend on the external name directory');
  const atdlPool=async(db,server)=>{
   assert.equal(db,'PostTrade');assert(server.includes('EFGHorizonDB'));
   return{request(){bindings={};return{input(k,_t,v){bindings[k]=v;return this},async query(value){text=value;return{recordset:[]}}};}};
  };
  const atdl=load('backend/server/src/db/atdlAnalysisRepository.ts',{'./etBrokerGroups':{brokerCodesForGroup:async query=>{assert.equal(query,'Adviser One');return['A1','B1'];}},'./sqlServer':{getSqlPool:atdlPool}});

  await atdl.findAtdlRecords({...atdl.atdlFilters({fromDate:'2026-11-01',toDate:'2026-11-01'}),broker:'Adviser One'});assert.deepEqual(JSON.parse(bindings.EtBrokerCodes),['A1','B1']);assert(text.includes('OPENJSON(@EtBrokerCodes)'));assert(!text.includes('[BS]'),'PostTrade must not need a linked BS server');
  const names=load('backend/server/src/db/etClientNames.ts',{'./sqlServer':{ordersUseSqlServer:()=>true,ordersDatabase:()=> 'DMA',getSqlPool:async()=>({request:()=>({input(){return this},query:async value=>{text=value;return{recordset:[{index:0,clientName:'Private End Client'}]}}})})}});
  const lookup=await names.loadAccountPairClientNames([{accessCode:'NIN1',tradingCode:'NIN2',market:'EG'}],{EG:1});assert.equal(lookup.get(0),'Private End Client');assert(text.includes('matches.clients=1'));assert(text.includes('matches.codes=CASE'));assert(text.includes('COUNT(DISTINCT ac.AccountID)'));assert(text.includes('[BS].dbo.ETclients'));
 }finally{if(old===undefined)delete process.env.SQL_CLIENTS_LOCAL_DATABASE;else process.env.SQL_CLIENTS_LOCAL_DATABASE=old;}
 console.log('Passed: exact AccountID→ClientID lookup, duplicate/ambiguous-safe SQL, stable read-only IB/IB+adviser groups, private name masking/profiles/exports, full-dataset SQL filters and cross-server ATDL broker resolution.');
})().catch(e=>{console.error(e);process.exitCode=1});
