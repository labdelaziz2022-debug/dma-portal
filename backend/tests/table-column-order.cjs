const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {moveTableColumn:move}=load('frontend/client/src/lib/tableColumnOrder.ts');
const order=['screen','admin','et_member','brokerage_support'];
assert.deepEqual(move(order,'brokerage_support',0),['brokerage_support','screen','admin','et_member']);
assert.deepEqual(move(order,'screen',3),['admin','et_member','brokerage_support','screen']);
for(const [key,index] of [['foreign',1],['admin',-1],['admin',8],['admin',NaN]])assert.deepEqual(move(order,key,index),order);
assert.deepEqual(order,['screen','admin','et_member','brokerage_support']);
console.log('Passed: direct first/last column placement preserves every key, including hidden columns, and rejects invalid moves.');
