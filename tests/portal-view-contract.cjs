const assert=require('node:assert/strict'),fs=require('node:fs');
const sql=fs.readFileSync('docs/sql/PORTAL_REPORTING_VIEWS.sql','utf8');
const registry=fs.readFileSync('docs/sql/PORTAL_VIEW_REGISTRY.md','utf8');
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
assert(!/CREATE OR ALTER VIEW[\s\S]{0,300}\b(?:DECLARE|OFFSET|OPTION\s*\()/i.test(sql),'View definitions must not contain runtime query clauses near their declaration.');
assert(!/SELECT\s+\*/i.test(sql),'Reporting view pack must use explicit columns.');
console.log(`Passed: ${required.length} reporting view contracts have explicit deployment definitions and durable registry entries.`);
