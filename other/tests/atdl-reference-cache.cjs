const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const load = require('./helpers/load-ts.cjs');
(async () => {
 const { AtdlReferenceCache, validateAtdlReferences, atdlReferenceCacheFile, ATDL_REFERENCE_MAX_AGE_MS: day } = load('backend/server/src/lib/atdlReferenceCache.ts');
 const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'atdl-cache-'));
 const file = path.join(dir, 'atdl-reference-cache.json');
 const references = { rates: [{currency:'EGP',dollarRate:50}], securities:[{securityId:'1',marketId:'1',isin:'EG0001',bloomberg:'COMI EY'},{securityId:'2',marketId:'3',isin:'EG0001',bloomberg:'OTHER UH'}] };
 let now = Date.parse('2026-10-22T09:00:00Z'), calls = 0, fail = false;
 const loader = async () => { calls++; if (fail) throw new Error('sensitive source detail'); return structuredClone(references); };
 try {
  const cache = new AtdlReferenceCache(file, loader, () => now);
  assert.equal((await cache.read()).snapshot, null);
  await Promise.all([cache.refreshIfDue(),cache.refreshIfDue(),cache.refreshIfDue()]);
  assert.equal(calls, 1); assert.equal((await cache.read()).stale, false);
  const original = await fs.readFile(file, 'utf8');
  assert.equal(JSON.parse(original).rateBasis, 'latest');
  const restored = new AtdlReferenceCache(file, loader, () => now);
  await restored.refreshIfDue(); assert.equal(calls, 1, 'fresh disk snapshot survives restart without SQL refresh');
  const copy = (await restored.read()).snapshot; copy.rates[0].dollarRate = 1;
  assert.equal((await restored.read()).snapshot.rates[0].dollarRate, 50, 'readers cannot mutate shared state');
  now += day; fail = true;
  await assert.rejects(cache.refreshIfDue(), /last successful snapshot/);
  assert.equal((await cache.read()).stale, true); assert.equal((await cache.read()).error, 'REFRESH_FAILED');
  assert.equal(await fs.readFile(file, 'utf8'), original);
  await cache.refreshIfDue(); assert.equal(calls, 2, 'failed refresh is throttled');
  now += 3600000; fail = false; await cache.refreshIfDue(); assert.equal(calls, 3);
  assert.equal((await cache.read()).stale, false);
  now += day;
  const denied = new AtdlReferenceCache(file, loader, () => now, async () => { throw new Error('disk full'); });
  await assert.rejects(denied.refreshIfDue()); assert.equal((await denied.read()).snapshot.rates[0].dollarRate, 50);
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.throws(() => validateAtdlReferences({...raw,rates:[...raw.rates,...raw.rates]}), /ambiguous/);
  assert.throws(() => validateAtdlReferences({...raw,rates:[{currency:'EGP',dollarRate:0}]}));
  assert.throws(() => validateAtdlReferences({...raw,securities:[]}));
  assert.equal(raw.securities.length, 2, 'keep multiple market listings instead of choosing arbitrary Bloomberg');
  const corrupt = path.join(dir, 'bad.json');await fs.writeFile(corrupt,'broken');
  const bad = new AtdlReferenceCache(corrupt, async()=>{throw Error('offline')}, () => now);
  assert.equal((await bad.read()).error, 'CACHE_READ_FAILED');
  await assert.rejects(bad.refreshIfDue());assert.equal(await fs.readFile(corrupt,'utf8'),'broken');
  const previous = process.env.ATDL_REFERENCE_CACHE_FILE;
  try {process.env.ATDL_REFERENCE_CACHE_FILE = path.join(dir,'wwwroot','refs.json');assert.throws(()=>atdlReferenceCacheFile(),/outside static/);}
  finally {if(previous===undefined)delete process.env.ATDL_REFERENCE_CACHE_FILE;else process.env.ATDL_REFERENCE_CACHE_FILE=previous;}
  await cache.stop();
 } finally {await fs.rm(dir,{recursive:true,force:true});}
 // Query the references through the existing reporting pool, never through PostTrade.
 const queries=[];
 const repo=load('backend/server/src/db/atdlReferenceRepository.ts',{
  './sqlServer':{ordersDatabase:()=> 'DMA',getSqlPool:async db=>{assert.equal(db,'DMA');return {request:()=>({query:async sql=>{queries.push(sql);return {recordset:sql.includes('shortnamee')?[{currency:'egp',dollarRate:50}]:[{securityId:1,marketId:1,isin:'EG0001',bloomberg:'COMI EY'}]}}})}}},
  './analysisRepository':{currencyRatesView:()=> '[dbo].[ApprovedLocalRates]'}
 });
 const result=await repo.loadAtdlReferences();assert.equal(result.rates[0].currency,'EGP');assert.equal(result.securities[0].bloomberg,'COMI EY');
 assert(queries.some(q=>q.includes('[dbo].[ApprovedLocalRates]')));assert(queries.every(q=>!q.includes('PostTrade')));
 assert(queries.some(q=>q.includes('SecurityCodeTypeID = 4')&&q.includes('SecurityCodeTypeID = 10')&&!q.includes('MAX(')));
 const originalInterval=global.setInterval, originalClear=global.clearInterval, originalEnabled=process.env.ATDL_REFERENCE_CACHE_ENABLED;
 let scheduled, cleared=false, refreshes=0, stopped=false, release;
 const blocked=new Promise(resolve=>{release=resolve});
 try {
  delete process.env.ATDL_REFERENCE_CACHE_ENABLED;
  global.setInterval=(callback,delay)=>{assert.equal(delay,60000);scheduled=callback;return {unref(){}}};
  global.clearInterval=()=>{cleared=true};
  const scheduler=load('backend/server/src/lib/atdlReferenceScheduler.ts',{
   '../db/sqlServer':{ordersUseSqlServer:()=>false,tradeAnalysisUseSqlServer:()=>false},
   '../db/atdlReferenceRepository':{loadAtdlReferences:async()=>references},
   './atdlReferenceCache':{atdlReferenceCacheFile:()=>file,AtdlReferenceCache:class{async refreshIfDue(){refreshes++;await blocked}async stop(){stopped=true}}}
  });
  scheduler.startAtdlReferenceScheduler();assert.equal(scheduled,undefined,'demo profiles have no reference SQL refresh');
  process.env.ATDL_REFERENCE_CACHE_ENABLED='true';scheduler.startAtdlReferenceScheduler();assert.equal(refreshes,1);
  scheduled();assert.equal(refreshes,1,'ticks do not overlap pending work');
  let finished=false;const closing=scheduler.stopAtdlReferenceScheduler().then(()=>{finished=true});
  await Promise.resolve();assert.equal(finished,false);assert(cleared);release();await closing;assert(stopped);
 } finally {
  global.setInterval=originalInterval;global.clearInterval=originalClear;
  if(originalEnabled===undefined)delete process.env.ATDL_REFERENCE_CACHE_ENABLED;else process.env.ATDL_REFERENCE_CACHE_ENABLED=originalEnabled;
 }
 console.log('Passed: daily reference JSON refresh, restart reuse, single-flight, failure retention/retry, atomic-write failure, defensive reads, validation, ambiguous listings and approved reporting-source queries.');
})().catch(error=>{console.error(error);process.exitCode=1});
