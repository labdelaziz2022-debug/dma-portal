const assert=require('node:assert/strict'),React=require('../../frontend/client/node_modules/react'),load=require('./helpers/load-ts.cjs');
const {tableSearchText:text}=load('frontend/client/src/lib/tableSearchText.ts');
const cell=React.createElement('div',null,React.createElement('strong',null,'CAPINV'),React.createElement('small',null,'ID ',1092),React.createElement('span',null,'Default'));
assert.match(text(cell),/CAPINV/);assert.match(text(cell),/ID\s+1092/);assert.match(text(cell),/Default/);
assert.equal(text(React.createElement('span',{hidden:true},'hidden-data')),'');
assert.equal(text(React.createElement('span',{'aria-hidden':'true'},'decorative')),'');
let invoked=false;const component=()=>{invoked=true;throw Error('Must not execute components')};
assert.equal(text(React.createElement(component,{secret:'not rendered'},'Visible child')),'Visible child');assert.equal(invoked,false);assert(!text(cell).includes('not rendered'));
console.log('Passed: instant table search includes nested identifiers and status badges without invoking components or reading hidden props.');
