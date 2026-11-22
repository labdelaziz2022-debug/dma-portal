const assert=require('node:assert/strict'),crypto=require('node:crypto'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {TtlCache}=load('backend/server/src/lib/cache.ts');let now=0,calls=0;const cache=new TtlCache(2,1024,()=>now);
 await Promise.all(Array.from({length:64},()=>cache.getOrSet('same',100,async()=>{calls++;await new Promise(r=>setTimeout(r,5));return 7})));assert.equal(calls,1);
 cache.set('other',8,100);cache.get('same');cache.set('last',9,100);assert.equal(cache.get('other'),undefined);assert.equal(cache.stats.entries,2);
 now=101;cache.set('fresh',1,100);assert.equal(cache.stats.entries,1);
 cache.set('too-big','x'.repeat(1024),100);assert.equal(cache.get('too-big'),undefined);
 let finish;const work=cache.getOrSet('race',100,()=>new Promise(r=>finish=r));await Promise.resolve();cache.delete('race');finish(2);await work;assert.equal(cache.get('race'),undefined);
 let callsAfterError=0;await assert.rejects(cache.getOrSet('failure',100,()=>{throw Error('failure')}));await cache.getOrSet('failure',100,()=>++callsAfterError);assert.equal(callsAfterError,1);
 let oldFinish;const old=cache.getOrSet('override',100,()=>new Promise(r=>oldFinish=r));await Promise.resolve();cache.set('override',9,100);oldFinish(3);await old;assert.equal(cache.get('override'),9);
 const auth=load('backend/server/src/middleware/auth.ts');const token=auth.issueToken('u-admin');assert.equal(auth.verifyToken(token).userId,'u-admin');assert.equal(auth.verifyToken(token+'x'),null);assert.equal(auth.verifyToken('a.'+'0'.repeat(64)),null);assert.equal(auth.verifyToken('x'.repeat(5000)),null);
 const former=Buffer.from(JSON.stringify({userId:'u-admin',issuedAtUtc:new Date().toISOString()})).toString('base64url');assert.equal(auth.verifyToken(former+'.'+crypto.createHmac('sha256','dma-portal-dev-only-secret-do-not-use-in-production').update(former).digest('hex')),null);
 const originalNow=Date.now;Date.now=()=>originalNow()+13*3600000;assert.equal(auth.verifyToken(token),null);Date.now=originalNow;
 const previousEnv=process.env.NODE_ENV;process.env.NODE_ENV='production';assert.throws(()=>auth.assertDemoAuthConfiguration());process.env.NODE_ENV=previousEnv;
 const {roleMatrixPatch}=load('backend/server/src/lib/accessControlValidation.ts');assert.deepEqual(roleMatrixPatch({et_member:{orders:false}}),{et_member:{orders:false}});assert.throws(()=>roleMatrixPatch({et_member:{orders:false,invalid:true}}));assert.throws(()=>roleMatrixPatch({admin:'no'}));assert.throws(()=>roleMatrixPatch([]));
 console.log('Passed: cache deduplication, TTL/LRU/byte limits, retry and invalidation races; token tampering/expiry/former-secret rejection; production guard; full matrix validation.');
})().catch(e=>{console.error(e);process.exitCode=1});
