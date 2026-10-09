const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const ts=require('../client/node_modules/typescript');
function load(file){const filename=path.resolve(file),mod={exports:{}},local=createRequire(filename);const req=name=>name.startsWith('.')?load(path.resolve(path.dirname(filename),name)+'.ts'):local(name);const output=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;new Function('require','module','exports',output)(req,mod,mod.exports);return mod.exports;}
const original=process.env.TZ;
for(const zone of ['UTC','Africa/Cairo','America/New_York','Asia/Dubai']){
 process.env.TZ=zone;
 const view=load('client/src/lib/monitoringView.ts'),cards=load('client/src/components/MonitoringCardTable.tsx');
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
