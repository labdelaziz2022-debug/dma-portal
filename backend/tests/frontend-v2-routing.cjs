const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'../..');
const files={
 shell:'frontend/client/src/v2/components/V2Shell.tsx',
 sidebar:'frontend/client/src/v2/components/V2Sidebar.tsx',
 tokens:'frontend/client/src/v2/tokens.css',
 styles:'frontend/client/src/v2/v2.css',
 orders:'frontend/client/src/v2/features/orders/V2OrdersPage.tsx',
 ordersPage:'frontend/client/src/pages/OrdersPage.tsx',
 app:'frontend/client/src/App.tsx',
};
const read=key=>{
 const file=path.join(root,files[key]);
 assert(fs.existsSync(file),`${files[key]} is required for the V2 frontend`);
 return fs.readFileSync(file,'utf8');
};

const shell=read('shell'),sidebar=read('sidebar'),tokens=read('tokens'),styles=read('styles'),orders=read('orders'),ordersPage=read('ordersPage'),app=read('app');
const shellSources=`${shell}\n${sidebar}`;

assert.match(shellSources,/data-ui\s*=\s*["']v2["']/,'V2 must have one explicit data-ui="v2" scope root');
assert.match(shellSources,/<(?:main|nav)\b/,'V2 shell must expose navigation/content landmarks');
assert.match(shellSources,/EFG ET Portal/,'V2 shell must retain the product identity');
assert.match(sidebar,/(?:NavLink|Link)\b/,'V2 navigation must use client-side routing');
assert.match(sidebar,/to=\{route\.path\}/,'V2 navigation must use the normal routes');
assert.match(shell,/\.\.\/(?:tokens|v2)\.css/,'V2 shell must load its scoped design system');

const tokenNames=[...tokens.matchAll(/--v2-[a-z0-9-]+\s*:/gi)].map(match=>match[0]);
assert(tokenNames.length>=12,`Expected a usable V2 token foundation, found ${tokenNames.length} custom properties`);
for(const category of ['font','space','radius','shadow'])assert(new RegExp(`--v2-${category}`).test(tokens),`V2 tokens need a ${category} scale`);
assert(/--v2-(?:brand|color|green)/.test(tokens),'V2 tokens need a branded green/color scale');
assert(/Inter/i.test(tokens),'V2 typography must use the readable Inter family');

assert.match(styles,/\[data-ui=["']v2["']\]/,'V2 component rules must be scoped below data-ui="v2"');
assert(!/(?:^|\n)\s*(?:html|body|\.app-shell)\s*\{/m.test(styles),'V2 styles must stay scoped to portal components');

assert.match(orders,/OrdersPage\b/,'V2 Orders must adapt the proven Orders workflow');
assert.match(ordersPage,/\[filtersOpen, setFiltersOpen\] = useState\(true\)/,'V2 Orders must preserve the production filter workspace on entry');
assert(!/\b(?:mockOrders|sampleOrders|fakeOrders)\b/i.test(orders),'V2 Orders must not ship placeholder order data');

assert.match(app, /<Route element=\{<V2Shell \/>\}>/, 'The portal must have a single V2 shell');
assert.doesNotMatch(app, /AppShell|FrontendV2Gate|frontendV2Default/, 'Retired shell selection must be removed');
assert.match(app, /path="\/orders"[\s\S]{0,200}<ProtectedRoute screen="orders">\s*<V2OrdersPage \/>/, 'The main Orders route must retain its permission check');

console.log('Passed: V2 shell and design tokens, canonical navigation, protected routes and production Orders filters.');
