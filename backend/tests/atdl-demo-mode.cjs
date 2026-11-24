const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
process.env.ATDL_DATA_SOURCE='mock';
const repository=load('backend/server/src/db/atdlAnalysisRepository.ts');
(async()=>{
  const day=repository.atdlReportingDay(),filters=repository.atdlFilters({fromDate:day,toDate:day});
  assert.equal(repository.atdlUseSqlServer(),false);
  const rows=await repository.findAtdlRecords(filters);
  assert(rows.length>=3);
  assert(rows.every(row=>row.orderDate===day));
  assert.deepEqual((await repository.findAtdlRecords({...filters,broker:'BLOM'})).map(row=>row.broker),['BLOM']);
  assert.deepEqual((await repository.findAtdlRecords({...filters,side:'Short sell'})).map(row=>row.direction),['Short sell']);
  console.log('Passed: ATDL demo mode supplies current-day data and applies source filters without a SQL connection.');
})().catch(error=>{console.error(error);process.exitCode=1;});
