const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {describeActiveFilters}=load('frontend/client/src/lib/filterSummary.ts');
assert.deepEqual(describeActiveFilters({query:'FAB UH',direction:'ALL',page:9,empty:' ',state:null},{query:'Security',direction:'Direction',empty:'Empty',state:'State'}),['Security: FAB UH']);
assert.deepEqual(describeActiveFilters({selected:['ADX','EGX']},{selected:'Markets'}),['Markets: ADX, EGX']);
function walk(node,predicate){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(n=>walk(n,predicate));return [...(predicate(node)?[node]:[]),...walk(node.props?.children,predicate)];}
const options=['EGX','ADX','DFM','NASDAQ','Saudi','KSE','Qatar','OMAN'];let selected=['EGX'],change;
const {MultiSelectChecklist}=load('frontend/client/src/components/MultiSelectChecklist.tsx',{'react':{useState:()=>['OMAN',()=>{}]}});
let view=MultiSelectChecklist({label:'Markets',options,selected,onChange:value=>change=value,variant:'chips'});
const oman=walk(view,n=>n.type==='button'&&n.props.children?.includes?.('OMAN'))[0];assert(oman);oman.props.onClick();assert.deepEqual(change,['EGX','OMAN']);
const selectAll=walk(view,n=>n.type==='button'&&n.props.className.includes('filter-chip--all'))[0];selectAll.props.onClick();assert.deepEqual(change,options);
view=MultiSelectChecklist({label:'Markets',options,selected:options,onChange:value=>change=value,variant:'chips'});walk(view,n=>n.type==='button'&&n.props.className.includes('filter-chip--all'))[0].props.onClick();assert.deepEqual(change,[]);
assert.equal(walk(view,n=>n.type==='input')[0].props['aria-label'],'Search Markets options');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
const {OperationsFilters}=load('frontend/client/src/components/OperationsWorkspace.tsx',{'./OperationsWorkspace.css':{},'../lib/workspaceExport':{exportWorkspaceRows(){}}});
const html=render(React.createElement(OperationsFilters,{active:['Broker: ABC'],onReset(){},count:4},React.createElement('input',{defaultValue:'ABC'})));
assert(html.includes('aria-expanded="false"'));assert(html.indexOf('Broker: ABC')>html.indexOf('</details>'));assert(html.includes('Clear filters'));assert(html.includes('value="ABC"'));
console.log('Passed: explicit applied-filter summaries, collapsed-panel visibility, retained filter values, option search keeps hidden selections, and global select/clear semantics.');
