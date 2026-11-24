const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const React = require('../../frontend/client/node_modules/react');
const { renderToStaticMarkup: render } = require('../../frontend/client/node_modules/react-dom/server');
const { StaticRouter } = require('../../frontend/client/node_modules/react-router-dom');
const { MonitoringCardTable } = load('frontend/client/src/components/MonitoringCardTable.tsx');
const { rejectionFixSide, rejectionOrdersPath } = load('frontend/client/src/lib/rejectionOrders.ts');
const row = { B2B: 'ABC', Bloomberg: 'FAB UH', Direction: 'Buy', Tag1: '00123' };
const columns = Object.keys(row).map(key => ({ key, label: key, width: 100 }));
const card = { title: 'Tag 58 Rejections', displayMode: 'rejection', rows: [row], columns: Object.keys(row) };
function table(compact, value = row) {
  return render(React.createElement(StaticRouter, { location: '/monitoring' },
    React.createElement(MonitoringCardTable, { card, rows: [value], columns, compact })));
}
for (const compact of [true, false]) {
  const html = table(compact);
  assert(!html.includes('Related orders'));
  assert.equal((html.match(/<th[ >]/g) || []).length, compact ? 4 : 5);
  assert.equal((html.match(/class="monitor-orders-link"/g) || []).length, 1);
  const href = html.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
  const params = new URL(href, 'http://localhost').searchParams;
  assert.equal(params.has('account'), false);
  assert.equal(params.has('marketId'), false);
  assert.equal(params.get('b2bBrokerSearch'), 'ABC');
  assert.equal(params.get('securitySearch'), 'FAB UH');
  assert.equal(params.get('orderSideId'), '1');
}
const incomplete = table(true, { B2B: 'ABC' });
assert(!incomplete.includes('href="/orders'));
assert(incomplete.includes('disabled=""'));
assert.equal(rejectionFixSide('8=FIX.4.2|54=1|58=Rejected|'),'1');
assert.equal(rejectionFixSide('8=FIX.4.2\x0154=2\x0158=Rejected\x01'),'2');
const apiPath=rejectionOrdersPath({b2BBrokerCode:'UX-908A4E7C',bloombergCode:'COMI EY',side:rejectionFixSide('35=8|54=2|58=Rejected|')},[]);
const apiParams=new URL(apiPath,'http://localhost').searchParams;
assert.equal(apiParams.get('b2bBrokerSearch'),'UX-908A4E7C');
assert.equal(apiParams.get('securitySearch'),'COMI EY');
assert.equal(apiParams.get('orderSideId'),'2');
assert.equal(apiParams.has('orderId'),false);
console.log('Passed: compact, full and API rejection shortcuts preserve broker/security/side, parse FIX side and remain broad enough to find subsequent orders.');
