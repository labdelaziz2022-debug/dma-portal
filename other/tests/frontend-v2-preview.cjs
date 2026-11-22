const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname, '../..');
const files={
 shell:'frontend/client/src/v2/components/V2Shell.tsx',
 sidebar:'frontend/client/src/v2/components/V2Sidebar.tsx',
 tokens:'frontend/client/src/v2/tokens.css',
 styles:'frontend/client/src/v2/v2.css',
 orders:'frontend/client/src/v2/features/orders/V2OrdersPage.tsx',
 routes:'frontend/client/src/v2/routes.ts',
 app:'frontend/client/src/App.tsx',
};
const read=key=>{
 const file=path.join(root,files[key]);
 assert(fs.existsSync(file),`${files[key]} is required for the parallel V2 preview`);
 return fs.readFileSync(file,'utf8');
};

const shell=read('shell'),sidebar=read('sidebar'),tokens=read('tokens'),styles=read('styles'),orders=read('orders'),routes=read('routes'),app=read('app');
const shellSources=`${shell}\n${sidebar}`;

assert.match(shellSources,/data-ui\s*=\s*["']v2["']/,'V2 must have one explicit data-ui="v2" scope root');
assert.match(shellSources,/<(?:main|nav)\b/,'V2 shell must expose navigation/content landmarks');
assert.match(shellSources,/EFG ET Portal/,'V2 shell must retain the product identity');
assert.match(sidebar,/(?:NavLink|Link)\b/,'V2 navigation must use client-side routing');
assert.match(sidebar,/toV2PreviewPath\(route\.path\)/,'V2 sidebar must translate migrated destinations through the preview route map');
assert.match(routes,/["']\/orders["']\s*:\s*["']\/preview\/orders["']/,'V2 route map must link Orders to its preview');
assert.match(shell,/\.\.\/(?:tokens|v2)\.css/,'V2 shell must load its scoped design system');

const tokenNames=[...tokens.matchAll(/--v2-[a-z0-9-]+\s*:/gi)].map(match=>match[0]);
assert(tokenNames.length>=12,`Expected a usable V2 token foundation, found ${tokenNames.length} custom properties`);
for(const category of ['font','space','radius','shadow'])assert(new RegExp(`--v2-${category}`).test(tokens),`V2 tokens need a ${category} scale`);
assert(/--v2-(?:brand|color|green)/.test(tokens),'V2 tokens need a branded green/color scale');
assert(/Inter/i.test(tokens),'V2 typography must use the readable Inter family');

assert.match(styles,/\[data-ui=["']v2["']\]/,'V2 component rules must be scoped below data-ui="v2"');
assert(!/(?:^|\n)\s*(?:html|body|\.app-shell)\s*\{/m.test(styles),'V2 preview styles must not leak into the current portal');

assert.match(orders,/OrdersPage\b/,'V2 Orders must adapt the proven Orders workflow during parallel migration');
assert.match(orders,/initialFiltersOpen=\{true\}/,'V2 Orders must open with visible instant search filters');
assert(!/\b(?:mockOrders|sampleOrders|fakeOrders)\b/i.test(orders),'V2 Orders must not ship placeholder order data');

const previewIndex=app.indexOf('/preview/orders');
assert(previewIndex>=0,'App routing must expose the parallel /preview/orders route');
assert(app.includes('V2OrdersPage'),'App routing must integrate V2OrdersPage');
assert(app.includes('path="/orders"'),'The production Orders route must remain during parallel validation');
assert.match(app,/VITE_ENABLE_FRONTEND_V2/,'The production preview must be controlled by an explicit environment flag');
assert.match(app,/isSuperAdmin/,'The unfinished preview must be restricted to the controlled super-admin audience');
const previewRoute=app.slice(Math.max(0,previewIndex-500),previewIndex+900);
assert(/ProtectedRoute[\s\S]{0,300}screen=["']orders["']|screen=["']orders["'][\s\S]{0,300}ProtectedRoute/.test(previewRoute),'The Orders preview must preserve the existing Orders permission boundary');

console.log('Passed: isolated V2 shell/design tokens, controlled preview routing, table-first Orders adapter and parallel legacy-route retention.');
