import {Router} from 'express';
import {createHash} from 'node:crypto';
import {requireScreen} from '../middleware/requireScreen';
import {canSeeSaudiIb12,describeScope,requireAuthenticatedUser} from '../lib/entitlements';
import {clientAnalysisFilters,findClientAnalysisRecords} from '../db/brokerClientAnalysisRepository';
import {clientAnalysisInsights,analysisBreakdown,analysisExportRows,analysisProfile,analysisTotals,groupClientAnalysis,protectAnalysisRecords,type ClientAnalysisTab} from '../lib/brokerClientAnalysis';
import {AppError,badRequest,forbidden,notFound} from '../lib/errors';
import {cache} from '../lib/cache';
import {logOperationalError} from '../lib/logging';
export const brokerClientAnalysisRouter=Router();
const scalar=(value:unknown)=>{if(value===undefined)return '';if(typeof value!=='string'||value.length>50000)throw badRequest('Invalid report option.');return value;};
for(const endpoint of ['/broker-client-analysis','/broker-client-analysis/export'])brokerClientAnalysisRouter.get(endpoint,requireScreen('broker-client-analysis'),async(req,res,next)=>{
 try{
  const user=requireAuthenticatedUser(req),filters=clientAnalysisFilters(req.query);
  if(filters.nin&&!user.entitlements.canRevealNin)throw forbidden('NIN search requires NIN reveal permission. Use the client profile to drill into visible results.');
  const reveal=user.entitlements.canRevealNin;
  const tab=scalar(req.query.tab)||'clients';if(!['clients','securities','brokers','trades'].includes(tab))throw badRequest('Choose a valid analysis view.');
  const key=createHash('sha256').update(JSON.stringify([user.userId,user.entitlements.desks,filters,scalar(req.query.refresh)])).digest('hex');
  const snapshot=await cache.getOrSet(`broker-client-analysis:${key}`,20000,async()=>({records:await findClientAnalysisRecords(filters,canSeeSaudiIb12(user)),asOf:new Date().toISOString()}));
  const records=snapshot.records;
  const safe=protectAnalysisRecords(records,user,reveal);
  const client=scalar(req.query.client);
  const scoped=client?safe.filter(row=>row.clientKey===client):safe;
  if(client&&!scoped.length)throw notFound('This client is no longer in the matching results. Clear the client filter.');
  const rows=tab==='trades'?[...scoped]:groupClientAnalysis(scoped,tab as Exclude<ClientAnalysisTab,'trades'>);
  const sortKey=scalar(req.query.sortKey)||(tab==='trades'?'orderDate':'grossUsd'),sortDirection=scalar(req.query.sortDirection)||'desc';
  if(!['clientName','nin','broker','bloomberg','market','buyUsd','sellUsd','grossUsd','netUsd','quantity','buyQuantity','sellQuantity','netQuantity','clients','securities','brokers','orderDate','direction','currency','dollarRate','system','localAmount','usdAmount'].includes(sortKey)||!['asc','desc'].includes(sortDirection))throw badRequest('Choose a valid sort column and direction.');
  rows.sort((a,b)=>{const left=(a as unknown as Record<string,unknown>)[sortKey],right=(b as unknown as Record<string,unknown>)[sortKey];if(left==null&&right==null)return a.id.localeCompare(b.id);if(left==null)return 1;if(right==null)return -1;const compared=typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right));return (sortDirection==='asc'?compared:-compared)||a.id.localeCompare(b.id);});
  res.setHeader('Cache-Control','no-store');
  if(endpoint.endsWith('/export')){
   const scope=scalar(req.query.scope)||'summary';if(!['summary','details','selected'].includes(scope))throw badRequest('Choose an export scope.');
   let exported=[...(scope==='details'?safe:rows)];
   if(scope==='details'&&client)exported=scoped;
   if(scope==='selected'){
    const ids=scalar(req.query.ids).split(',').filter(Boolean);
    if(!ids.length||ids.length>200||new Set(ids).size!==ids.length||ids.some(id=>!rows.some(row=>row.id===id)))throw badRequest('Select 1–200 valid rows from this report.');
    exported=rows.filter(row=>ids.includes(row.id));
   }
   res.json({data:analysisExportRows(exported),lastUpdatedUtc:snapshot.asOf,appliedScope:{...describeScope(user),filters,scope,revealNin:reveal},warnings:[]});return;
  }
  const pageText=scalar(req.query.page)||'1',page=Number(pageText);if(!/^\d+$/.test(pageText)||!Number.isSafeInteger(page)||page<1||page>100000)throw badRequest('Choose a valid page.');
  const profileKey=scalar(req.query.clientKey),profile=profileKey?analysisProfile(safe,profileKey):null;
  if(profileKey&&!profile)throw notFound('This client is no longer in the matching results. Close the profile and refresh.');
  const summary=analysisTotals(scoped);
  res.json({data:rows.slice((page-1)*50,page*50),totalCount:rows.length,page,pageSize:50,summary,profile,insights:clientAnalysisInsights(scoped),historicalSourceConfigured:true,brokerBreakdown:analysisBreakdown(scoped,'broker'),marketBreakdown:analysisBreakdown(scoped,'market'),dailyBreakdown:analysisBreakdown(scoped,'orderDate'),topSecurities:groupClientAnalysis(scoped,'securities').slice(0,8),options:{brokers:[...new Set(records.map(row=>row.broker))].sort(),markets:[...new Set(records.map(row=>row.market))].sort(),currencies:[...new Set(records.map(row=>row.currency))].sort(),systems:[...new Set(records.map(row=>row.system))].sort()},canRevealNin:user.entitlements.canRevealNin,lastUpdatedUtc:snapshot.asOf,appliedScope:{...describeScope(user),filters},warnings:[...(summary.grossUsd===null?['USD totals are unavailable because matching records have missing USD values. Local currency totals remain separate.']:[]),...(filters.source==='historical'&&!process.env.SQL_CLIENT_ANALYSIS_HISTORICAL_VIEW?.trim()?['Historical USD amounts use the latest configured currency rates, not trade-date rates.']:[])]});
 }catch(error){if(error instanceof AppError)return next(error);logOperationalError('broker_client_analysis_failed',error);next(new AppError(503,'Broker & Client Analysis is temporarily unavailable. Check the reporting source and database connection.'));}
});
