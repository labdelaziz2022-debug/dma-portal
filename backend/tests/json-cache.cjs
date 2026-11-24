const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {JsonCache}=load('backend/server/src/lib/jsonCache.ts'),{TtlCache}=load('backend/server/src/lib/cache.ts');const dir=await fs.mkdtemp(path.join(os.tmpdir(),'private-json-cache-')),file=path.join(dir,'cache.json'),secret='fixture-cache-secret-'.padEnd(48,'x');let now=Date.now();
 try{
  const disk=new JsonCache(file,secret,()=>now),cache=new TtlCache(128,1024*1024,()=>now,disk);
  const data={account:'PRIVATE-ACCOUNT',date:new Date('2026-11-16T10:00:00Z'),set:new Set([1,2]),map:new Map([['market','EGX']]),rows:[{quantity:100}]};cache.set('role=admin;desk=egypt;account=PRIVATE-ACCOUNT',data,20000);await cache.flush();const bytes=await fs.readFile(file,'utf8');assert(!bytes.includes('PRIVATE-ACCOUNT'));assert(!bytes.includes('EGX'));
  if(process.platform!=='win32')assert.equal((await fs.stat(file)).mode&0o777,0o600);
  const reloaded=new TtlCache(128,1024*1024,()=>now,new JsonCache(file,secret,()=>now));assert.deepEqual(reloaded.get('role=admin;desk=egypt;account=PRIVATE-ACCOUNT'),data);assert.equal(reloaded.get('role=admin;desk=saudi;account=PRIVATE-ACCOUNT'),undefined);
  now+=20001;assert.equal(reloaded.get('role=admin;desk=egypt;account=PRIVATE-ACCOUNT'),undefined);
  cache.set('one',data,20000);await cache.flush();assert.equal(new JsonCache(file,'different-secret'.padEnd(48,'z'),()=>now).get('one'),undefined);
  const tampered=JSON.parse(await fs.readFile(file,'utf8'));tampered.entries[0].expiresAt+=100;await fs.writeFile(file,JSON.stringify(tampered));assert.equal(new JsonCache(file,secret,()=>now).get('one'),undefined);
  cache.set('one',data,20000);await cache.flush();cache.delete('one');await cache.flush();assert.equal(new JsonCache(file,secret,()=>now).get('one'),undefined);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
 console.log('Passed: private encrypted JSON cache, restart round-trip for dates/maps/sets, scope isolation, TTL expiry, key rotation, tamper rejection and invalidation.');
})().catch(error=>{console.error(error);process.exitCode=1});
