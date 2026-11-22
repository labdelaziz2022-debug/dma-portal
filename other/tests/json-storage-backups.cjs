const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'json-backups-'));
 const {writeJsonFile,readJsonFile,JsonFileStore}=load('backend/server/src/lib/jsonFile.ts');
 const {listJsonBackups,restoreJsonBackup,privateDataFile,pruneJsonBackups}=load('backend/server/src/lib/jsonBackup.ts');
 const file=path.join(root,'settings.json');
 try{
  await writeJsonFile(file,JSON.stringify({version:1,n:0}));
  for(let n=1;n<=15;n++)await writeJsonFile(file,JSON.stringify({version:1,n}));
  const names=await listJsonBackups(file);
  assert.equal(names.filter(n=>n.startsWith('rolling-')).length,10);assert.equal(names.filter(n=>n.startsWith('daily-')).length,1);
  const daily=names.find(n=>n.startsWith('daily-'));assert.equal(JSON.parse(fs.readFileSync(path.join(file+'.backups',daily))).n,0);
  if(process.platform!=='win32'){assert.equal(fs.statSync(file).mode&0o777,0o600);assert.equal(fs.statSync(file+'.backups').mode&0o777,0o700);assert.equal(fs.statSync(path.join(file+'.backups',daily)).mode&0o777,0o600);}
  await assert.rejects(writeJsonFile(file,'invalid'));assert.equal(JSON.parse(fs.readFileSync(file)).n,15);
  const chosen=names.find(n=>n.startsWith('rolling-'));const expected=fs.readFileSync(path.join(file+'.backups',chosen));
  fs.writeFileSync(file,'broken');assert.throws(()=>readJsonFile(file,()=>({}),v=>v),/Cannot load/);
  await assert.rejects(writeJsonFile(file,'{}'));assert.equal(fs.readFileSync(file,'utf8'),'broken');
  await restoreJsonBackup(file,chosen);assert.deepEqual(fs.readFileSync(file),expected);assert.ok(fs.readdirSync(root).some(n=>n.includes('.before-restore-')));
  fs.writeFileSync(path.join(file+'.backups',chosen),'{}');const prior=fs.readFileSync(file);await assert.rejects(restoreJsonBackup(file,chosen),/integrity/);assert.deepEqual(fs.readFileSync(file),prior);
  await assert.rejects(restoreJsonBackup(file,'../escape.json'),/Invalid backup/);
  fs.writeFileSync(file,'');assert.throws(()=>readJsonFile(file,()=>({}),v=>v),/Cannot load/);assert.equal(fs.readFileSync(file,'utf8'),'');
  fs.unlinkSync(file);assert.throws(()=>readJsonFile(file,()=>({}),v=>v),/backups exist/);
  const blocked=path.join(root,'blocked.json');await writeJsonFile(blocked,'{"n":1}');fs.writeFileSync(blocked+'.backups','not a directory');await assert.rejects(writeJsonFile(blocked,'{"n":2}'));assert.equal(JSON.parse(fs.readFileSync(blocked)).n,1);
  const concurrent=path.join(root,'concurrent.json');await Promise.all(Array.from({length:20},(_,n)=>writeJsonFile(concurrent,JSON.stringify({n}))));assert.equal(JSON.parse(fs.readFileSync(concurrent)).n,19);
  for(let day=1;day<=20;day++)fs.copyFileSync(path.join(file+'.backups',daily),path.join(file+'.backups',daily.replace(/daily-\d{4}-\d{2}-\d{2}/,`daily-2020-01-${String(day).padStart(2,'0')}`)));
  await pruneJsonBackups(file);const retained=await listJsonBackups(file);assert.equal(retained.filter(n=>n.startsWith('daily-')).length,14);assert.ok(retained.some(n=>n.startsWith('daily-2020-01-20-')));assert.equal(retained.some(n=>n.startsWith('daily-2020-01-01-')),false);
  assert.equal(fs.readdirSync(root).filter(n=>n.endsWith('.tmp')).length,0);
  const schema=path.join(root,'schema.json'),parse=v=>{if(v.version!==1)throw Error('schema');return v};const store=new JsonFileStore(schema,()=>({version:1}),parse);await assert.rejects(store.update(v=>v.version=2));assert.equal(store.read(v=>v.version),1);assert.equal(fs.existsSync(schema),false);
  for(const dir of ['public','dist','wwwroot'])assert.throws(()=>privateDataFile(path.join(root,dir,'state.json'),'x'),/outside static/);
  fs.mkdirSync(path.join(root,'public'));fs.symlinkSync(path.join(root,'public'),path.join(root,'alias'),'dir');await assert.rejects(writeJsonFile(path.join(root,'alias','state.json'),'{}'),/outside static/);
  const previous=process.env.PORTAL_DATA_DIR;try{process.env.PORTAL_DATA_DIR=path.join(root,'private');assert.equal(privateDataFile(undefined,'test.json'),path.join(root,'private','test.json'));assert.equal(privateDataFile(path.join(root,'override.json'),'test.json'),path.join(root,'override.json'));process.env.PORTAL_DATA_DIR='relative';assert.throws(()=>privateDataFile(undefined,'test.json'),/absolute/);}finally{if(previous===undefined)delete process.env.PORTAL_DATA_DIR;else process.env.PORTAL_DATA_DIR=previous;}
 }finally{fs.rmSync(root,{recursive:true,force:true});}
 console.log('JSON storage: retention, daily snapshot, checksum restore, corruption protection, backup failure rollback, queued writes and schema validation passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
