const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('../../frontend/client/node_modules/typescript');
function load(file) {
  const module = { exports: {} };
  const output = ts.transpileModule(fs.readFileSync(`frontend/client/src/lib/${file}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', output)(name => load(name.replace('./', '')), module, module.exports);
  return module.exports;
}
const view = load('monitoringView');
const orders = load('rejectionOrders');
const rows = [
  { B2Broker: 'ABC', Security: 'FAB', Side: 'Buy', Market: 'ADX', RejectReason: 'Unknown security', Timestamp: '2026-10-02T09:00:00Z' },
  { B2Broker: 'ABC', Security: 'FAB', Side: 'Sell', Market: 'ADX', RejectReason: 'Unknown security', Timestamp: '2026-10-02T10:00:00Z' },
  { B2Broker: 'DEF', Security: 'FAB', Side: 'Buy', Market: 'ADX', RejectReason: 'Unknown security', Timestamp: null },
];
assert.deepEqual(view.newestRows(rows), [rows[1], rows[0], rows[2]]);
assert.equal(view.matchesRejection(rows[0], { ...view.emptyRejectionFilters, broker: 'ABC', side: 'Buy', security: 'FAB', market: 'ADX', reason: 'Unknown security', search: 'ABC FAB unknown' }), true);
assert.equal(view.matchesRejection(rows[1], { ...view.emptyRejectionFilters, broker: 'ABC', side: 'Buy' }), false);
assert.equal(view.rowTime({ SendingTime: '20261002-10:02:03.123' }), Date.parse('2026-10-02T10:02:03.123Z'));
assert.deepEqual(view.newestRows([{ Time: '09:00' }, { Time: '11:00' }]), [{ Time: '11:00' }, { Time: '09:00' }]);
const path = orders.rejectionOrdersPath(rows[0], [{ orderSideId: 1, name: 'Buy' }, { orderSideId: 2, name: 'Sell' }]);
const params = new URL(path, 'http://localhost').searchParams;
assert.equal(params.get('b2bBrokerSearch'), 'ABC');
assert.equal(params.get('securitySearch'), 'FAB');
assert.equal(params.get('orderSideId'), '1');
assert.equal(params.get('b2bBrokerSearchMode'), 'in');
assert.equal(params.has('rejectionReasonSearch'), false);
assert.equal(orders.rejectionOrdersPath({ B2Broker: 'ABC', Side: 'Buy' }, [{ orderSideId: 1, name: 'Buy' }]), null);
console.log('Monitoring filter, timestamp, ordering and matching-order regression checks passed.');

for (const alias of ['Tag 1', 'Tag1', 'RequestAccountCode', 'Account', 'NIN']) {
  const account = '00123 & +ABC';
  const target = new URL(orders.rejectionOrdersPath({ ...rows[0], [alias]: account }, []), 'http://localhost');
  assert.equal(target.searchParams.has('account'), false);
  assert.equal(target.searchParams.has('accountMode'), false);
  assert.equal(target.searchParams.get('b2bBrokerSearch'), 'ABC');
  assert.equal(target.searchParams.get('securitySearch'), 'FAB');
  assert.equal(target.searchParams.get('orderSideId'), '1');
}
assert.equal(params.has('account'), false, 'Do not invent an account filter if Tag 1 was not returned');
const byIds = new URL(orders.rejectionOrdersPath({B2BBrokerID:102, SecurityID:33, OrderSideID:2, Tag1:0}, []), 'http://localhost');
assert.equal(byIds.searchParams.get('b2bBrokerId'), '102');
assert.equal(byIds.searchParams.get('securityId'), '33');
assert.equal(byIds.searchParams.has('account'), false);
console.log('Rejection shortcuts apply broker/security/side without extra account or market restrictions.');

const short=new URL(orders.rejectionOrdersPath({'B2B Broker Code':'REAL','B2B Broker Name':'Display name','SecurityCodeValue':'COMI EY','B/S':'S',MarketID:1,Tag1:'ACCOUNT'},[]),'http://localhost');
assert.equal(short.searchParams.get('b2bBrokerSearch'),'REAL');assert.equal(short.searchParams.get('securitySearch'),'COMI EY');assert.equal(short.searchParams.get('orderSideId'),'2');assert(!short.searchParams.has('marketId'));assert(!short.searchParams.has('account'));
assert.equal(orders.rejectionBrokerColumn([{key:'Time'},{key:'B2BBroker'},{key:'Bloomberg'}]),1);

assert.equal(orders.rejectionSecurity({Bloomberg:'COMI EY',SecurityCodeValue:'ISIN'}),'COMI EY');
assert.equal(orders.rejectionOrdersPath({B2BBrokerID:'invalid',Bloomberg:'COMI EY','B/S':'B'},[]),null);
