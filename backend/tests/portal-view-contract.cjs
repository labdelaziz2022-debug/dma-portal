const assert=require('node:assert/strict'),fs=require('node:fs');
const sql=fs.readFileSync('backend/docs/sql/PORTAL_REPORTING_VIEWS.sql','utf8');
const registry=fs.readFileSync('backend/docs/sql/PORTAL_VIEW_REGISTRY.md','utf8');
const required=[
 'ET_vw_DmaSecurityDetail','ET_vw_DmaExecutionDetail','ET_vw_DmaOrderDetail',
 'ET_vw_ForceCancelEligibleOrder','ET_vw_DmaTradeExecutionFact','ET_vw_AccountCodeDetail',
 'ET_vw_AccountCodeDuplicateGroup','ET_vw_B2BBrokerProfile',
 'ET_vw_B2BBrokerConfiguration','ET_vw_B2BBrokerMarketConfiguration','ET_vw_B2BBrokerBehavior',
 'ET_vw_B2BBrokerLimit','ET_vw_B2BBrokerFixAssignment','ET_vw_EtBrokerIdentity','ET_vw_EtClientIdentity',
 'ET_vw_AtdlExecutionDetail','ET_vw_DmaMessagePerformanceFact','ET_vw_RouterMappings','ET_vw_RouterBrokers',
 'ET_vw_EnabledDmaMarket','ET_vw_LocalBrokerMarketMapping'
];
for(const view of required){assert(sql.includes(view),`${view} is missing from deployment SQL`);assert(registry.includes(view),`${view} is missing from registry`);}
const viewBacked = {
 enabledMarketsRepository: ['ET_vw_EnabledDmaMarket', 'FROM DMA.Markets'],
 localBrokersRepository: ['ET_vw_LocalBrokerMarketMapping', 'FROM DMA.LocalBrokerMarkets'],
 performanceRepository: ['ET_vw_DmaMessagePerformanceFact', 'DMAStream.DMAServicesMessages'],
 ordersRepository: ['ET_vw_DmaExecutionDetail', 'FROM dma.Executions'],
 dmaReferenceRepository: ['ET_vw_DmaSecurityDetail', 'FROM DMA.Securities'],
 accountCodesRepository: ['ET_vw_AccountCodeDuplicateGroup', 'FROM dma.AccountCodes'],
 b2brokerMaintenance: ['ET_vw_B2BBrokerFixAssignment', 'section.table'],
};
for (const [file, [view, table]] of Object.entries(viewBacked)) {
 const source = fs.readFileSync(`backend/src/db/${file}.ts`, 'utf8');
 assert(source.includes(`dbo.${view}`) && source.includes(table), `${file} must support both sources`);
}
const monitoring = fs.readFileSync('backend/src/db/monitoringRepository.ts', 'utf8');
assert(monitoring.includes('FROM Monitoring.Cards'));
assert(!/ET_vw_|monitoringEtViewEnabled/.test(monitoring));
assert(!/reporting\.ET_vw_|CREATE SCHEMA reporting/.test(sql));
for (const file of ['atdlAnalysisRepository', 'routingRulesRepository']) {
 const source = fs.readFileSync(`backend/src/db/${file}.ts`, 'utf8');
 assert(!/reporting\.|reportingViewsEnabled/.test(source));
}
assert(!/CREATE OR ALTER VIEW[\s\S]{0,300}\b(?:DECLARE|OFFSET|OPTION\s*\()/i.test(sql),'View definitions must not contain runtime query clauses near their declaration.');
assert(!/SELECT\s+\*/i.test(sql),'Reporting view pack must use explicit columns.');
console.log(`Passed: ${required.length} reporting view contracts have explicit definitions and DMA view paths retain table alternatives.`);
