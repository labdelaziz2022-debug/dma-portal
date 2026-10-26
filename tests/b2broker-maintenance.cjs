const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const sql={Int:'Int',NVarChar:n=>`NVarChar(${n})`,ISOLATION_LEVEL:{SERIALIZABLE:'serializable'}};
 let rows=[],statements=[],commits=0,rollbacks=0,changed=1,validLookup=true;
 function request(){const args={};return{input(name,_type,value){args[name]=value;return this},async query(text){statements.push({text,args});if(text.startsWith('SELECT B2BBrokerID'))return{recordset:[{B2BBrokerID:123}]};if(text.startsWith('SELECT CONVERT'))return{recordset:rows.map(r=>({...r}))};if(text.includes('sys.columns'))return{recordset:[{name:'MaxQuantityPerTrade',type:'decimal',precision:18,scale:0},{name:'MaxAmountPerTrade',type:'decimal',precision:18,scale:4},{name:'Value',type:'nvarchar',max_length:100}]};if(/^(INSERT|UPDATE|DELETE)/.test(text))return{recordset:[{changed}]};return{recordset:validLookup?[{id:1,label:'Fixture'}]:[]};}};}
 const tx={begin:async level=>assert.equal(level,'serializable'),request,commit:async()=>{commits++},rollback:async()=>{rollbacks++}};
 const repo=load('server/src/db/b2brokerMaintenance.ts',{mssql:sql,'./sqlServer':{ordersDatabase:()=> 'DMA',getSqlPool:async()=>({transaction:()=>tx,request})}});
 const samples={configuration:{keyId:'1',value:"O'Reilly"},'market-configuration':{marketId:'3',keyId:'1'},behavior:{marketId:'3',keyId:'1'},limits:{marketId:'3',maxQuantity:'1000',maxAmount:'1234.5000',minorCurrency:'0'},'fix-templates':{typeId:'2',templateId:'10'},'market-code-type':{typeId:'1'}};
 const hash=row=>createHash('sha256').update(JSON.stringify(row)).digest('hex');
 for(const [section,values]of Object.entries(samples)){
  rows=[];if(section!=='market-code-type')await repo.changeBrokerConfiguration(123,section,'create',{after:values});
  rows=[values];await repo.changeBrokerConfiguration(123,section,'update',{after:values,revision:hash(values)});
  if(section!=='market-code-type')await repo.changeBrokerConfiguration(123,section,'delete',{revision:hash(values)});
 }
 assert.equal(commits,16);assert.equal(rollbacks,0);
 for(const statement of statements.filter(s=>/^(INSERT|UPDATE|DELETE)/.test(s.text))){assert.equal(statement.args.Broker,123);assert(!statement.text.includes("O'Reilly"));assert(!/\b(?:UPDATE|DELETE FROM|INSERT INTO) DMA\.\[(FIXMessageTemplates|FIXTemplateLogicalValues|_FIXTagLogicalMeanings)\]/.test(statement.text));}
 rows=[samples.behavior];await assert.rejects(repo.changeBrokerConfiguration(123,'behavior','create',{after:samples.behavior}),e=>e.status===409);
 await assert.rejects(repo.changeBrokerConfiguration(123,'behavior','update',{after:samples.behavior,revision:'0'.repeat(64)}),e=>e.status===409);
 rows=[samples.limits];await assert.rejects(repo.changeBrokerConfiguration(123,'limits','update',{after:{...samples.limits,maxAmount:'1.00001'},revision:hash(samples.limits)}),/precision or scale/);
 rows=[];validLookup=false;await assert.rejects(repo.changeBrokerConfiguration(123,'behavior','create',{after:samples.behavior}),/no longer available/);validLookup=true;
 rows=[samples.behavior];changed=2;await assert.rejects(repo.changeBrokerConfiguration(123,'behavior','delete',{revision:hash(samples.behavior)}),e=>e.status===409);changed=1;
 assert.equal(rollbacks,5);
 await assert.rejects(repo.changeBrokerConfiguration(123,'market-code-type','delete',{}),/updates only/);
 for(const id of ['1 OR 1=1',0,-1,2147483648,1.2])assert.throws(()=>repo.brokerInteger(id));
 assert.throws(()=>repo.brokerSection('__proto__'));assert.throws(()=>repo.brokerSection('FIXMessageTemplates'));
 for(const amount of ['-1','1e5','NaN','Infinity','1;DELETE',''])assert.throws(()=>repo.brokerValues(repo.brokerSection('limits'),{...samples.limits,maxAmount:amount}));
 assert.throws(()=>repo.brokerValues(repo.brokerSection('behavior'),{...samples.behavior,brokerId:999}));
 const review=load('client/src/lib/changeReview.ts');
 for(const operation of ['create','update','delete']){const result=review.describeChange(`/api/screens/b2broker/123/manage/limits/${operation}`,'POST',{before:{...samples.limits,b2bBrokerId:'123'},after:operation==='delete'?undefined:{...samples.limits,maxAmount:'2222'},revision:'0'.repeat(64)});assert.equal(result.action,{create:'Insert',update:'Update',delete:'Delete'}[operation]);assert(result.fields.some(f=>f.name==='b2b Broker Id'||f.value==='123'));if(operation==='delete')assert(result.fields.some(f=>f.value.includes('1234.5000')));}
 console.log('Broker configuration: section CRUD, parameterization, scope, shared FIX preservation, revisions, duplicate/lookup/precision validation, rollback and confirmation actions passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
