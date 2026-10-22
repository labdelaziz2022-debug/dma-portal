const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
const React = require('../client/node_modules/react');
const { renderToStaticMarkup: render } = require('../client/node_modules/react-dom/server');
const { StaticRouter } = require('../client/node_modules/react-router-dom/server');
const { MonitoringCardTable } = load('client/src/components/MonitoringCardTable.tsx');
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
  assert.equal(params.get('account'), '00123');
  assert.equal(params.get('accountMode'), 'in');
  assert.equal(params.get('b2bBrokerSearch'), 'ABC');
  assert.equal(params.get('securitySearch'), 'FAB UH');
  assert.equal(params.get('orderSideId'), '1');
}
const incomplete = table(true, { B2B: 'ABC' });
assert(!incomplete.includes('href="/orders'));
assert(incomplete.includes('disabled=""'));
console.log('Passed: compact and full rejection rows use one small Orders shortcut without an extra column; filters preserved and incomplete matches disabled.');
