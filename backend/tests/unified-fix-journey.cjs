const assert = require('node:assert/strict'), load = require('./helpers/load-ts.cjs');
const {buildUnifiedJourneys,sampleJourneyFiles,eventDescription} = load('frontend/client/src/lib/unifiedFixJourney.ts');
const {parseFixText} = load('frontend/client/src/lib/fixParser.ts');
const config = files => Object.fromEntries(files.map(f=>[f.fileName,{leg:f.fileName.includes('inbound')?'inbound':'market',utcOffsetMinutes:0}]));
const sample=sampleJourneyFiles();
let results=buildUnifiedJourneys(sample,config(sample),true);
assert.equal(results.length,1);assert.equal(results[0].events.length,6);
assert.deepEqual(results[0].flows[0].metrics.map(m=>m.delayMs),[3,9,3,15]);
assert.ok(results[0].ids.includes('CLIENT-100'));assert.ok(results[0].ids.includes('MKT-300'));
assert.match(eventDescription(results[0].events[4]),/fill/);
const notAligned=buildUnifiedJourneys(sample,config(sample),false)[0];
assert.equal(notAligned.flows[0].metrics[0].delayMs,null);assert.equal(notAligned.flows[0].metrics[3].delayMs,15);
assert.equal(buildUnifiedJourneys([sample[0]],config(sample),true)[0].flows[0].metrics[1].delayMs,null);
const line=(dir,ms,body,day='20261009')=>`${dir} ${day}-09:00:00.${ms} 8=FIX.4.4|${body}|10=000|`;
const file=(name,lines,index)=>parseFixText(name,lines.join('\n'),index);
const inbound=file('inbound.log',[
 line('IN','000','35=D|49=C|56=EFG|11=C1|55=TEST'),line('OUT','012','35=8|49=EFG|56=C|11=C1|37=I1|150=0|39=0|55=TEST'),
 line('IN','020','35=G|49=C|56=EFG|11=C2|41=C1|55=TEST'),line('OUT','038','35=8|49=EFG|56=C|11=C2|41=C1|37=I1|150=5|39=0|55=TEST'),
 line('IN','040','35=F|49=C|56=EFG|11=C3|41=C2|55=TEST'),line('OUT','055','35=9|49=EFG|56=C|11=C3|41=C2|37=I1|55=TEST'),
],10);
const market=file('market.log',[
 line('OUT','003','35=D|49=EFG|56=M|11=I1|55=TEST'),line('IN','010','35=8|49=M|56=EFG|11=I1|37=M1|150=0|39=0|55=TEST'),
 line('OUT','024','35=G|49=EFG|56=M|11=I2|41=I1|55=TEST'),line('IN','035','35=8|49=M|56=EFG|11=I2|41=I1|37=M1|150=5|39=0|55=TEST'),
 line('OUT','043','35=F|49=EFG|56=M|11=I3|41=I2|55=TEST'),line('IN','052','35=9|49=M|56=EFG|11=I3|41=I2|37=M1|55=TEST'),
],11);
results=buildUnifiedJourneys([inbound,market],config([inbound,market]),true);
assert.equal(results.length,1);assert.equal(results[0].flows.length,3);
assert.deepEqual(results[0].flows.map(f=>f.metrics.map(m=>m.delayMs)),[[3,7,2,12],[4,11,3,18],[3,9,3,15]]);
// Fills must never be mistaken for a new acceptance, and replays are retained but not paired.
const noAck=file('market.log',[line('OUT','003','35=D|49=EFG|56=M|11=I1|55=TEST'),line('IN','010','35=8|49=M|56=EFG|11=I1|37=M1|150=F|39=2|55=TEST')],12);
assert.equal(buildUnifiedJourneys([inbound,noAck],config([inbound,noAck]),true)[0].flows[0].metrics[1].delayMs,null);
const unknown=file('inbound-missing.log',['8=FIX.4.4|35=D|49=C|56=EFG|11=X|55=TEST|10=000|'],13);
assert.equal(buildUnifiedJourneys([unknown],config([unknown]),true)[0].events.length,1);
assert.match(buildUnifiedJourneys([unknown],config([unknown]),true)[0].warnings.join(' '),/timestamps are missing/);
// Reused IDs in another session/day must not silently collapse.
const other=file('inbound-other.log',[line('IN','000','35=D|49=OTHER|56=EFG|11=EFG-200|55=DEMO')],14);
results=buildUnifiedJourneys([...sample,other],config([...sample,other]),true);
assert.equal(results.length,3);assert.ok(results.some(j=>j.warnings.some(w=>w.includes('Ambiguous'))));
const nextDay=file('inbound-next.log',[line('IN','000','35=D|49=CLIENT|56=EFG|11=CLIENT-100|55=DEMO','20261010')],15);
assert.equal(buildUnifiedJourneys([...sample,nextDay],config([...sample,nextDay]),true).length,2);
// Explicit mapping joins rewritten IDs that otherwise have no shared ID.
const rewritten=file('market.log',[line('OUT','003','35=D|49=EFG|56=M|11=OTHER-ID|55=DEMO'),line('IN','012','35=8|49=M|56=EFG|11=OTHER-ID|37=OTHER-MKT|150=0|39=0|55=DEMO')],16);
assert.equal(buildUnifiedJourneys([sample[0],rewritten],config([sample[0],rewritten]),true).length,2);
assert.equal(buildUnifiedJourneys([sample[0],rewritten],config([sample[0],rewritten]),true,[['CLIENT-100','OTHER-ID']]).length,1);
const iso=parseFixText('inbound-iso.log','[2026-10-09T12:00:00.000+03:00] RECV 8=FIX.4.4|35=D|49=C|56=EFG|11=ISO|10=000|',17);
assert.equal(iso.messages[0].direction,'IN');assert.equal(iso.messages[0].logTimeMs,Date.parse('2026-10-09T09:00:00Z'));
const isoJourney=buildUnifiedJourneys([iso],{'inbound-iso.log':{leg:'inbound',utcOffsetMinutes:180}},true)[0];
assert.equal(isoJourney.events[0].timestamp,iso.messages[0].logTimeMs); // explicit offset not applied twice
const reference=load('backend/server/src/mockData/reference.ts');assert.equal(reference.marketCodeOf(9),'NASDAQ');assert.equal(reference.marketCodeOf(10),'OMAN');
const enabled=load('backend/server/src/db/enabledMarketsRepository.ts');
assert.equal(enabled.filterRowsToEnabledDmaMarkets([{market:'OMAN'}],{ids:new Set([10]),codes:new Set(['oman'])}).length,1);
console.log('Passed: two-leg latency, replace/cancel chains, reject handling, missing logs/timestamps, fill exclusion, ambiguous/reused IDs, explicit mappings, timezone offsets and market ID mappings.');
