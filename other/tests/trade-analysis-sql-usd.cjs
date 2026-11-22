const assert = require('node:assert/strict');
const load = require('./helpers/load-ts.cjs');
(async () => {
 const previous = process.env.SQL_CURRENCY_RATES_VIEW;
 process.env.SQL_CURRENCY_RATES_VIEW = '[TEST-LINK].[Rates-Db].dbo.LatestRates';
 let query, bindings = {}, records = [{rawB2BrokerCode:'JPMO1', b2bBrokerId:1, securityId:2, marketId:1, direction:'Buy', bloomberg:'TEST EY', currencyCode:'EGP', dollarRate:50, rateCount:1, quantity:100, totalAmountLocalCurrency:5000, totalAmountUSD:123.45}];
 const request = {input(key, type, value){bindings[key]=value;return this;}, async query(sql){query=sql;return {recordset:records};}};
 const {findTradeAnalysisRows} = load('backend/server/src/db/analysisRepository.ts', {
  './sqlServer':{getSqlPool:async()=>({request:()=>request}), ordersDatabase:()=> 'DMA', tradeAnalysisDatabase:s=>s==='historical'?'Arch_dma':'DMA'}
 });
 try {
 const filters={source:'historical', fromUtc:new Date('2026-10-01T00:00:00Z'), toUtc:new Date('2026-10-02T00:00:00Z'), rawCode:'JPMO1', marketId:1, direction:'Buy', securitySearch:'TEST',excludeSaudiMarket:true};
 const [row]=await findTradeAnalysisRows(filters);
 assert.equal(request.overrides.requestTimeout,180000);
 assert(query.includes('INNER JOIN FilteredOrders selectedOrder'));
 assert(query.indexOf('GROUP BY eq.OrderID')<query.indexOf('FROM ExecutionTotals eq'));
 assert.equal(row.totalAmountUSD,123.45); // Must not recalculate 5000 / 50 = 100.
 assert.equal(row.currencyCode,'EGP'); assert.equal(row.dollarRate,50); assert.equal(row.quantity,100);
 assert(query.includes('FROM DMA.ExecutedQuantities eq'));
 assert(query.includes('eq.CummulativeAmount) / NULLIF(cr.DollarRate, 0)'));
 assert(query.includes('eq.CummulativeQuantity'));
 assert(query.includes('o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)'));
 assert(query.includes('FROM [TEST-LINK].[Rates-Db].[dbo].[LatestRates]'));
 assert(query.includes('cr.shortnamee = UPPER(LTRIM(RTRIM(c.ISOCode))) COLLATE Arabic_CI_AI'));
 assert(query.includes('c.CurrencyID = o.CurrencyID'));
 assert(query.includes('b.Code = @RawCode')&&query.includes('s.MarketID <> 14'));
 assert.equal(bindings.FromUtc, filters.fromUtc.toISOString()); assert.equal(bindings.RawCode,'JPMO1');
 assert(!/DROP|INTO\s+\[|DMA\.Executions\b/.test(query));
 assert(query.includes('COUNT(DISTINCT DollarRate)'));assert(query.includes('TRY_CONVERT(decimal(28,12),DollarRate)'));assert(query.includes('FROM RateInputs GROUP BY shortnamee'));assert(query.includes("shortnamee=N'USD'"));
 for(const patch of [{rateCount:2},{rateCount:0},{dollarRate:0},{totalAmountUSD:null},{invalidRateCount:1}]){
  records=[{...records[0],rateCount:1,invalidRateCount:0,dollarRate:50,totalAmountUSD:123.45,...patch}];
  await assert.rejects(()=>findTradeAnalysisRows(filters),/USD turnover cannot be calculated \(EGP:/);
 }
 records=[{...records[0],rateCount:1,invalidRateCount:0,dollarRate:50,totalAmountUSD:123.45}];
 const [batched]=await findTradeAnalysisRows({...filters,toUtc:new Date('2026-10-16T00:00:00Z')});
 assert.equal(batched.quantity,300);assert.equal(batched.totalAmountLocalCurrency,15000);assert.equal(batched.totalAmountUSD,370.35);
 assert.equal(bindings.FromUtc,'2026-10-15T00:00:00.000Z');assert.equal(bindings.ToUtc,'2026-10-16T00:00:00.000Z');
 const [month]=await findTradeAnalysisRows({...filters,toUtc:new Date('2026-11-01T00:00:00Z')});assert.equal(month.quantity,500);assert.equal(month.totalAmountUSD,617.25);assert.equal(bindings.FromUtc,'2026-10-29T00:00:00.000Z');assert.equal(bindings.ToUtc,'2026-11-01T00:00:00.000Z');
 process.env.SQL_CURRENCY_RATES_VIEW='dbo.Rates;DROP TABLE Orders';
 await assert.rejects(()=>findTradeAnalysisRows(filters),/SQL view name/);
 delete process.env.SQL_CURRENCY_RATES_VIEW;
 records=[{...records[0],rateCount:1,invalidRateCount:0,dollarRate:50,totalAmountUSD:123.45}];
 const [restored]=await findTradeAnalysisRows(filters);
 assert.equal(restored.totalAmountUSD,123.45);
 assert(query.includes('FROM [EGY-BROKDBN3].[Brok-H].[dbo].[VW_BS_LatestCurrencyRates]'));
 process.env.SQL_CURRENCY_RATES_VIEW='   ';
 await findTradeAnalysisRows(filters);
 assert(query.includes('FROM [EGY-BROKDBN3].[Brok-H].[dbo].[VW_BS_LatestCurrencyRates]'));
 console.log('Passed: original SQL rates view works without configuration, explicit override, cumulative turnover, query USD preservation, invalid-rate rejection and safe parameterization.');
 } finally { if(previous===undefined) delete process.env.SQL_CURRENCY_RATES_VIEW;else process.env.SQL_CURRENCY_RATES_VIEW=previous; }
})().catch(error=>{console.error(error);process.exitCode=1;});
