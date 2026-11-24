const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {filtersToSearchParams}=load('frontend/client/src/lib/filterUrl.ts');
const defaults={source:'today',search:'',broker:'',fromUtc:'today',toUtc:'tomorrow'};
assert.equal(filtersToSearchParams({...defaults,broker:'UX-908A4E7C'},defaults).toString(),'broker=UX-908A4E7C');
const archive={...defaults,source:'historical',fromUtc:'2026-11-01',toUtc:'2026-11-02'};
assert.equal(filtersToSearchParams(archive,defaults,['source','fromUtc','toUtc']).toString(),'fromUtc=2026-11-01&source=historical&toUtc=2026-11-02');
assert.equal(filtersToSearchParams({...defaults,search:'a & b'},defaults).get('search'),'a & b');
console.log('Passed: stable shareable filters omit defaults, retain archive scope and encode values safely.');
