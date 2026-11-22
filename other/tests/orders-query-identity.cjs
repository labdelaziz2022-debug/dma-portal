const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {queryKeys}=load('frontend/client/src/api/queryKeys.ts');

const params={source:'today',page:1,pageSize:100,b2bBrokerSearch:'UX-908A4E7C'};
assert.notDeepEqual(queryKeys.orders(params,'operator-a'),queryKeys.orders(params,'operator-b'));
assert.notDeepEqual(queryKeys.ordersScope({source:'today'},'operator-a'),queryKeys.ordersScope({source:'today'},'operator-b'));
assert.notDeepEqual(queryKeys.orderExecutions('8734200','today','operator-a'),queryKeys.orderExecutions('8734200','today','operator-b'));
assert.deepEqual(queryKeys.orders(params,'operator-a'),queryKeys.orders(params,'operator-a'));

console.log('Passed: Orders list, scope and execution caches are isolated by authenticated user identity.');
