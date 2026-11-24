const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const old=process.env.TZ;
try{
 for(const zone of ['UTC','Etc/GMT-2','Etc/GMT-3','Africa/Cairo']){
  process.env.TZ=zone;
  const {utcTimestamp}=load('backend/server/src/lib/utcTimestamp.ts');
  assert.equal(utcTimestamp('2026-11-13T06:01:19.6966667'),'2026-11-13T06:01:19.696Z');
  assert.equal(utcTimestamp('2026-11-13T09:01:19.696+03:00'),'2026-11-13T06:01:19.696Z');
  assert.throws(()=>utcTimestamp('not a date'));
  const time=load('frontend/client/src/lib/time.ts');
  assert.equal(time.timestampMilliseconds('2026-11-13T06:01:19.6966667'),Date.parse('2026-11-13T06:01:19.696Z'));
  const output=time.formatLocalDateTime('2026-11-13T06:01:19Z');
  if(zone==='Etc/GMT-2'||zone==='Africa/Cairo')assert.match(output,/08:01:19 GMT\+2/);
  if(zone==='Etc/GMT-3')assert.match(output,/09:01:19 GMT\+3/);
  if(zone==='Africa/Cairo')assert.match(time.formatLocalDateTime('2026-07-13T06:01:19Z'),/09:01:19 GMT\+3/);
 }
}finally{if(old===undefined)delete process.env.TZ;else process.env.TZ=old;}
console.log('Passed: suffix-free GMT timestamps, explicit offsets, viewer GMT+2/GMT+3 and Cairo daylight saving.');
