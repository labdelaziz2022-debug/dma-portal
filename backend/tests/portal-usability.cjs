const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const React=require('../../frontend/client/node_modules/react'),{renderToStaticMarkup:render}=require('../../frontend/client/node_modules/react-dom/server');
(async()=>{
 const {DataTable}=load('frontend/client/src/components/DataTable.tsx');
 const columns=[{key:'value',label:'Search value',render:row=>row.value,filter:React.createElement('input',{'aria-label':'Filter values',defaultValue:'no-match'})}];
 const empty=render(React.createElement(DataTable,{columns,rows:[],getRowId:row=>row.id}));
 assert(empty.includes('Filter values'));assert(empty.includes('no-match'));assert(empty.includes('No matching rows'));assert(empty.includes('<table'));
 const long='<script>unsafe()</script>\n'+'Long readable value '.repeat(20);
 const detail=render(React.createElement(DataTable,{defaultDensity:'compact',columns:columns.map(c=>({...c,filter:undefined})),rows:[{id:'x',value:long}],getRowId:row=>row.id}));
 const expanded=render(React.createElement(DataTable,{columns:columns.map(c=>({...c,filter:undefined})),rows:[{id:'x',value:long}],getRowId:row=>row.id}));assert(!expanded.includes('Show full value'));assert(expanded.includes('&lt;script&gt;'));
 assert(detail.includes('Show full value'));assert(detail.includes('&lt;script&gt;'));assert(!detail.includes('<script>unsafe'));
 const {SearchField}=load('frontend/client/src/components/SearchField.tsx');
 const search=render(React.createElement(SearchField,{label:'Search evidence',value:'no-match',onChange(){},hint:'Search all evidence'}));assert(search.includes('Clear search evidence'));assert(search.includes('no-match'));assert(search.includes('aria-describedby'));
 const {EmptyState}=load('frontend/client/src/components/EmptyState.tsx');assert(render(React.createElement(EmptyState,{title:'No matches',message:'Try another filter',actionLabel:'Clear filters',onAction(){}})).includes('Clear filters'));
 for(const file of ['frontend/client/src/lib/csv.ts','backend/server/src/lib/csv.ts']){
  const {escapeCsvCell}=load(file);assert.equal(escapeCsvCell(' =1+1'),"' =1+1");assert.equal(escapeCsvCell('-CODE'),"'-CODE");assert.equal(escapeCsvCell(-12),'-12');assert.equal(escapeCsvCell('A,"B"'),'"A,""B"""');assert.equal(escapeCsvCell('line\rvalue'),'"line\rvalue"');
 }
 const calls=[];
 const pool={request(){const params={};return{input(key,_type,value){params[key]=value;return this},async query(sql){calls.push({sql,params});return {recordset:params.Offset?[]:[{securityId:1,marketId:1,totalCount:301,bloombergCode:'ABC EY',price:12}]}}}}};
 const repo=load('backend/server/src/db/dmaReferenceRepository.ts',{'./sqlServer':{getSqlPool:async()=>pool,ordersDatabase:()=> 'DMA'}});
 assert.equal(repo.securitySortSql('price','desc'),'s.Price DESC, s.SecurityID ASC');assert.throws(()=>repo.securitySortSql('price;DROP','asc'));assert.throws(()=>repo.securitySortSql('price','invalid'));
 const result=await repo.findSecurities({page:2,pageSize:100,sortKey:'price',sortDirection:'desc',query:'ABC'});assert.equal(result.totalCount,301);assert.equal(result.rows.length,0);assert(calls[0].sql.includes('ORDER BY s.Price DESC, s.SecurityID ASC'));assert(calls[0].sql.indexOf('ORDER BY')<calls[0].sql.indexOf('OFFSET @Offset'));assert.equal(calls[0].params.Query,'%ABC%');assert(!calls[0].sql.includes("'%ABC%'"));
 console.log('Passed: persistent empty-table controls, safe expandable long text, clearable search, recovery actions, CSV injection guards, global SQL sorting, validation and empty-page totals.');
})().catch(error=>{console.error(error);process.exitCode=1});
