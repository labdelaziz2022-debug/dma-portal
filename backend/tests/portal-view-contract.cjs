const assert=require('node:assert/strict'),fs=require('node:fs');
const sql=fs.readFileSync('backend/docs/sql/PORTAL_REPORTING_VIEWS.sql','utf8');
const registry=fs.readFileSync('backend/docs/sql/PORTAL_VIEW_REGISTRY.md','utf8');
const required=[
 'vw_EnabledDmaMarket','vw_DmaSecurityDetail','vw_DmaExecutionDetail','vw_DmaOrderDetail',
 'vw_ForceCancelEligibleOrder','vw_DmaTradeExecutionFact','vw_AccountCodeDetail',
 'vw_AccountCodeDuplicateGroup','vw_LocalBrokerMarketMapping','vw_B2BBrokerProfile',
 'vw_B2BBrokerConfiguration','vw_B2BBrokerMarketConfiguration','vw_B2BBrokerBehavior',
 'vw_B2BBrokerLimit','vw_B2BBrokerFixAssignment','vw_EtBrokerIdentity','vw_EtClientIdentity',
 'vw_AtdlExecutionDetail','vw_DmaMessagePerformanceFact','vw_RouterMappings','vw_RouterBrokers',
 'vw_MonitoringCardDefinition'
];
for(const view of required){assert(sql.includes(view),`${view} is missing from deployment SQL`);assert(registry.includes(view),`${view} is missing from registry`);}
const adopted={
 'backend/server/src/db/enabledMarketsRepository.ts':'vw_EnabledDmaMarket',
 'backend/server/src/db/localBrokersRepository.ts':'vw_LocalBrokerMarketMapping',
 'backend/server/src/db/monitoringRepository.ts':'vw_MonitoringCardDefinition',
 'backend/server/src/db/routingRulesRepository.ts':'vw_RouterMappings',
 'backend/server/src/db/atdlAnalysisRepository.ts':'vw_AtdlExecutionDetail'
};
for(const [file,view] of Object.entries(adopted)){const source=fs.readFileSync(file,'utf8');assert(source.includes('reportingViewsEnabled'),`${file} lacks the controlled view rollout flag`);assert(source.includes(view),`${file} does not use ${view}`);}
assert(!/CREATE OR ALTER VIEW[\s\S]{0,300}\b(?:DECLARE|OFFSET|OPTION\s*\()/i.test(sql),'View definitions must not contain runtime query clauses near their declaration.');
assert(!/SELECT\s+\*/i.test(sql),'Reporting view pack must use explicit columns.');
console.log(`Passed: ${required.length} reporting view contracts have explicit definitions and the first ${Object.keys(adopted).length} repositories have controlled view-backed paths.`);
