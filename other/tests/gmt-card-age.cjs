const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const original=process.env.TZ;
for(const zone of ['UTC','Africa/Cairo','America/New_York','Asia/Dubai']){
 process.env.TZ=zone;
 const view=load('frontend/client/src/lib/monitoringView.ts'),cards=load('frontend/client/src/components/MonitoringCardTable.tsx');
 const now=Date.parse('2026-10-04T12:00:00Z');
 for(const timestamp of ['2026-10-04 11:56:00','2026-10-04T11:56:00','20261004-11:56:00','2026-10-04T11:56:00Z','2026-10-04T14:56:00+03:00']){
  assert.equal(view.rowTime({Timestamp:timestamp}),now-240000,zone+' '+timestamp);
  assert.equal(cards.rejectionAge({Timestamp:timestamp},undefined,now),'4m',zone+' '+timestamp);
 }
 assert.equal(cards.rejectionAge({Time:'11:56'},undefined,now),'4m');
 assert.equal(cards.rejectionAge({Time:'23:59'},undefined,Date.parse('2026-10-05T00:01:00Z')),'2m');
 assert.equal(cards.rejectionAge({Interval:0.5},undefined,now),'<1m');
 assert.equal(cards.rejectionAge({},'2026-10-04T11:58:00Z',now),'2m');
}
process.env.TZ=original;
console.log('Passed: GMT/UTC timestamps, FIX timestamps, explicit offsets, clock midnight rollover and age fallbacks in four time zones.');
