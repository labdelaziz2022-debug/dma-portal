const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dma-acl-')),file=path.join(dir,'access-control.json'),previous=process.env.ACCESS_CONTROL_STATE_FILE;
 process.env.ACCESS_CONTROL_STATE_FILE=file;
 try{
  const first=load('backend/server/src/mockData/accessControl.ts');
  await first.changeAccessControl(state=>{state.matrix.et_member.orders=false;state.groups.push({id:'persisted-group',name:'Reviewed group',side:'buy',groupingKey:'IB',rawCodes:['BROKER']});});
  const reloaded=load('backend/server/src/mockData/accessControl.ts');assert.equal(reloaded.roleMatrixState.et_member.orders,false);assert(reloaded.clientListGroupsState.some(group=>group.id==='persisted-group'));
  const {JsonFileStore}=load('backend/server/src/lib/jsonFile.ts');
  class FailingStore extends JsonFileStore {constructor(file,defaults,parse){super(file,defaults,parse,async()=>{throw Error('disk unavailable')});}}
  const failing=load('backend/server/src/mockData/accessControl.ts',{'../lib/jsonFile':{JsonFileStore:FailingStore}});
  await assert.rejects(failing.changeAccessControl(state=>{state.matrix.et_member.orders=true;}),/disk unavailable/);assert.equal(failing.roleMatrixState.et_member.orders,false);
  fs.writeFileSync(file,'');assert.throws(()=>load('backend/server/src/mockData/accessControl.ts'),/Invalid\/empty/);
 }finally{if(previous===undefined)delete process.env.ACCESS_CONTROL_STATE_FILE;else process.env.ACCESS_CONTROL_STATE_FILE=previous;fs.rmSync(dir,{recursive:true,force:true});}
 console.log('Passed: permissions/groups survive restart, disk failure does not publish grants and empty state fails closed.');
})().catch(error=>{console.error(error);process.exitCode=1});
