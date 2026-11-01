import {loadAccountPairClientNames} from '../db/etClientNames';
import { Router } from 'express';
import { createHash } from 'crypto';
import { requireScreen } from '../middleware/requireScreen';
import { requireAuthenticatedUser, describeScope } from '../lib/entitlements';
import { atdlFilters, findAtdlRecords } from '../db/atdlAnalysisRepository';
import { atdlMarketMap,atdlInsights, atdlTotals, enrichAtdlRecords, filterAtdlRows, groupAtdlRows, type AtdlTab } from '../lib/atdlAnalysis';
import { getAtdlReferenceCache } from '../lib/atdlReferenceScheduler';
import { cache } from '../lib/cache';
import { AppError, badRequest, forbidden } from '../lib/errors';
import { logOperationalError } from '../lib/logging';
export const atdlAnalysisRouter = Router();
const scalar = (value: unknown) => {if(value===undefined)return '';if(typeof value!=='string'||value.length>20000)throw badRequest('Invalid report option.');return value;};
for (const endpoint of ['/atdl-analysis','/atdl-analysis/export']) atdlAnalysisRouter.get(endpoint,requireScreen('atdl-analysis'),async(req,res,next)=>{
  try {
    const user=requireAuthenticatedUser(req), filters=atdlFilters(req.query);
    if ((filters.accessCode||filters.tradingCode) && !user.entitlements.canRevealNin) throw forbidden('Account-code search requires account reveal permission.');
    const reveal=user.entitlements.canRevealNin;
    const tab=scalar(req.query.tab)||'details';
    if (!['details','brokers','securities','markets','accounts','daily'].includes(tab)) throw badRequest('Choose a valid ATDL view.');
    const sortKey=scalar(req.query.sortKey)||'orderDate',sortDirection=scalar(req.query.sortDirection)||'desc';
    if (!['orderDate','broker','currency','accessCode','tradingCode','market','isin','bloomberg','codeType','orderCount','executionCount','quantity','buyQuantity','sellQuantity','shortSellQuantity','netQuantity','direction','localAmount','usdAmount','coveredUsd','mapping','conversion','dollarRate','securities','accounts','groups'].includes(sortKey)||!['asc','desc'].includes(sortDirection))throw badRequest('Choose a valid sort column/direction.');
    const page=Number(scalar(req.query.page)||1);
    if (!Number.isSafeInteger(page)||page<1||page>100000)throw badRequest('Choose a valid page.');
    const key=createHash('sha256').update(JSON.stringify([user.userId,user.entitlements.desks,filters,scalar(req.query.refresh)])).digest('hex');
    const result=await cache.getOrSet(`atdl:${key}`,20000,async()=>({records:await findAtdlRecords(filters),asOf:new Date().toISOString()}));
    const reference=await getAtdlReferenceCache().read();
    const enriched=enrichAtdlRecords(result.records,reference.snapshot,reference.stale,user,reveal);
    const clientNames=user.entitlements.canRevealNin?await loadAccountPairClientNames(enriched.rows,atdlMarketMap()):new Map<number,string>();
    const rows=filterAtdlRows(enriched.rows.map((row,index)=>({...row,clientName:clientNames.get(index)??null})),filters), summary=atdlTotals(rows);
    const grouped=groupAtdlRows(rows,tab as AtdlTab) as unknown as Record<string,unknown>[];
    grouped.sort((a,b)=>{const left=a[sortKey],right=b[sortKey];if(left==null&&right!=null)return 1;if(right==null&&left!=null)return -1;const compared=left==null||right==null?0:typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right));return (sortDirection==='asc'?compared:-compared)||String(a.id).localeCompare(String(b.id));});
    const warnings:string[]=[];
    if (!reference.snapshot)warnings.push('Reference cache is unavailable. Bloomberg and non-USD conversion may be missing.');
    else if(reference.stale)warnings.push('Reference cache is older than 24 hours. Non-USD conversions are withheld until a successful refresh.');
    if(reference.error)warnings.push('The latest reference refresh/read failed. The last successful reference snapshot is retained when available.');
    if(enriched.excluded)warnings.push('Saudi or unresolved-market records were excluded by your data permissions.');
    if(user.entitlements.canRevealNin&&rows.some(row=>!row.clientName))warnings.push('Some end-client names could not be verified consistently from the supplied account codes and market. Original account codes remain visible.');
    if(summary.unmapped)warnings.push('Some ISINs have missing or ambiguous Bloomberg mappings; original identifiers remain visible.');
    if(summary.unconverted)warnings.push('USD coverage is partial. Covered USD excludes records without a usable current rate; local amounts remain separated by currency.');
    if(summary.unknownDirectionGroups)warnings.push('Buy/sell quantities are unavailable where the source direction is missing or unmapped.');
    const metadata={summary,insights:atdlInsights(rows),directionConfigured:true,warnings,lastUpdatedUtc:result.asOf,reference:{fetchedAtUtc:reference.snapshot?.fetchedAtUtc??null,stale:reference.stale,rateBasis:'latest'},canRevealAccounts:user.entitlements.canRevealNin,appliedScope:{...describeScope(user),basis:'order date',rateBasis:'latest'}};
    res.setHeader('Cache-Control','no-store');
    if(endpoint.endsWith('/export')){
      const scope=scalar(req.query.scope)||'current';
      if(!['current','details','selected'].includes(scope))throw badRequest('Choose a valid export scope.');
      let output=scope==='details'?groupAtdlRows(rows,'details') as unknown as Record<string,unknown>[]:grouped;
      if(scope==='selected'){
        const ids=scalar(req.query.ids).split(',').filter(Boolean);
        if(!ids.length||ids.length>200||new Set(ids).size!==ids.length||ids.some(id=>!grouped.some(row=>row.id===id)))throw badRequest('Select 1–200 valid report rows.');
        output=grouped.filter(row=>ids.includes(String(row.id)));
      }
      res.json({...metadata,data:output.map(row=>({...Object.fromEntries(Object.entries(row).filter(([key])=>!['id','accountKey'].includes(key))),rateBasis:'latest',referenceFetchedAtUtc:reference.snapshot?.fetchedAtUtc??null}))});return;
    }
    res.json({...metadata,data:grouped.slice((page-1)*50,page*50),totalCount:grouped.length,page,pageSize:50,topAccounts:groupAtdlRows(rows,'accounts').sort((a,b)=>Number(b.coveredUsd??0)-Number(a.coveredUsd??0)).slice(0,7),topSecurities:groupAtdlRows(rows,'securities').sort((a,b)=>Number(b.coveredUsd??0)-Number(a.coveredUsd??0)).slice(0,7),topBrokers:groupAtdlRows(rows,'brokers').sort((a,b)=>Number(b.coveredUsd??0)-Number(a.coveredUsd??0)).slice(0,7),daily:groupAtdlRows(rows,'daily').sort((a,b)=>String(a.orderDate??'').localeCompare(String(b.orderDate??'')))});
  }catch(error){if(error instanceof AppError)return next(error);logOperationalError('atdl_analysis_failed',error);next(new AppError(503,'ATDL analysis is unavailable. Verify Windows read access to the configured PostTrade server and database.'));}
});
