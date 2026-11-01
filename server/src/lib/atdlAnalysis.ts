import { createHmac, randomBytes } from 'crypto';
import type { AtdlFilters, AtdlRecord } from '../db/atdlAnalysisRepository';
import type { AtdlReferenceSnapshot } from './atdlReferenceCache';
import { canSeeSaudiIb12, reportNinResolver } from './entitlements';
import type { User } from '../mockData/users';
import { AppError } from './errors';
import {executionInsights} from './executionInsights';
const secret = randomBytes(32);
const token = (value: unknown) => createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
export interface AtdlRow extends AtdlRecord {
  id: string; accountKey: string; bloomberg: string; mapping: 'matched'|'missing'|'ambiguous';
  dollarRate: number|null; usdAmount: number|null; conversion: 'converted'|'missing-rate'|'stale-rate';
}
/** Market codes are not assumed to share DMA IDs. Explicit mappings disambiguate listings/scope. */
export function atdlMarketMap(): Record<string,number> {
  const value = process.env.ATDL_MARKET_MAP?.trim();
  if (!value) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new AppError(503,'ATDL market mapping configuration is invalid.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.entries(parsed).some(([key,id])=>!key.trim() || key.length>100 || !Number.isSafeInteger(id) || Number(id)<1)) throw new AppError(503,'ATDL market mapping configuration is invalid.');
  return Object.fromEntries(Object.entries(parsed).map(([key,id])=>[key.trim().toUpperCase(),Number(id)]));
}
export function enrichAtdlRecords(records: AtdlRecord[], reference: AtdlReferenceSnapshot|null, stale: boolean, user: User, reveal: boolean, marketMap = atdlMarketMap()) {
  const byIsin = new Map<string, NonNullable<typeof reference>['securities']>();
  for (const item of reference?.securities ?? []) {
    const key = item.isin.toUpperCase();
    const values = byIsin.get(key) ?? []; values.push(item); byIsin.set(key,values);
  }
  const rates = new Map((reference?.rates ?? []).map(row=>[row.currency,row.dollarRate]));
  const resolve = reportNinResolver(user,reveal,'atdl-analysis');
  const labels = new Map<string,string>();
  const safeAccount = (value: string) => {
    if (!value) return '';
    if (!labels.has(value)) labels.set(value,resolve(value).value);
    return labels.get(value)!;
  };
  let excluded = 0;
  const rows: AtdlRow[] = [];
  records.forEach((record,index) => {
    const marketId = marketMap[record.market.toUpperCase()];
    const candidates = (byIsin.get(record.isin.toUpperCase()) ?? []).filter(item=>marketId===undefined || item.marketId===String(marketId));
    // This source has no AccountsBrokerID. Restrict all Saudi/unknown market flow conservatively.
    if (!canSeeSaudiIb12(user) && (marketId===undefined || marketId===14 || /^(KSA|SAUDI|TADAWUL|SAUDI ARABIA)$/i.test(record.market))) { excluded++; return; }
    const symbols = [...new Set(candidates.map(item=>item.bloomberg))];
    const mapping = symbols.length===1 ? 'matched' : symbols.length ? 'ambiguous' : 'missing';
    const dollarRate = record.currency==='USD' ? 1 : rates.get(record.currency) ?? null;
    const conversion = dollarRate===null ? 'missing-rate' : stale && record.currency!=='USD' ? 'stale-rate' : 'converted';
    const usdAmount = conversion==='converted' ? record.localAmount/dollarRate! : null;
    if (usdAmount !== null && !Number.isFinite(usdAmount)) throw new AppError(503,'ATDL USD conversion overflowed.');
    rows.push({...record,id:token([user.userId,index,record]),accountKey:token([user.userId,record.accessCode,record.tradingCode]),accessCode:safeAccount(record.accessCode),tradingCode:safeAccount(record.tradingCode),bloomberg:mapping==='matched'?symbols[0]:'',mapping,dollarRate,usdAmount,conversion});
  });
  return {rows,excluded};
}
export function filterAtdlRows(rows: AtdlRow[], filters: AtdlFilters): AtdlRow[] {
  const needle = filters.search.toLowerCase();
  return rows.filter(row=> (!filters.account||row.accountKey===filters.account) && (!filters.side||row.direction===filters.side) && (!filters.bloomberg || row.bloomberg.toLowerCase().includes(filters.bloomberg.toLowerCase())) &&
    (!filters.mapping || row.mapping===filters.mapping) && (!filters.conversion || row.conversion===filters.conversion) &&
    (!filters.minUsd || (row.usdAmount!==null && row.usdAmount>=Number(filters.minUsd))) &&
    (!filters.maxUsd || (row.usdAmount!==null && row.usdAmount<=Number(filters.maxUsd))) &&
    (!needle || [row.orderDate,row.broker,row.market,row.currency,row.isin,row.bloomberg,row.accessCode,row.tradingCode,row.mapping,row.conversion,row.direction,row.clientName].join(' ').toLowerCase().includes(needle)));
}
export function atdlTotals(rows: AtdlRow[]) {
  const localTotals: Record<string,number> = Object.create(null);
  for (const row of rows) localTotals[row.currency||'Unknown']=(localTotals[row.currency||'Unknown']??0)+row.localAmount;
  const coveredUsd = rows.reduce((sum,row)=>sum+(row.usdAmount??0),0);
  const unknownDirectionGroups=rows.filter(row=>!['Buy','Sell','Short sell'].includes(row.direction??'')).length,unknownDirectionQuantity=rows.filter(row=>!['Buy','Sell','Short sell'].includes(row.direction??'')).reduce((sum,row)=>sum+row.quantity,0);
  const buyQuantity=unknownDirectionGroups?null:rows.filter(row=>row.direction==='Buy').reduce((sum,row)=>sum+row.quantity,0),sellQuantity=unknownDirectionGroups?null:rows.filter(row=>row.direction==='Sell').reduce((sum,row)=>sum+row.quantity,0);
  const shortSellQuantity=unknownDirectionGroups?null:rows.filter(row=>row.direction==='Short sell').reduce((sum,row)=>sum+row.quantity,0);
  const result = {orderCount:rows.reduce((sum,row)=>sum+row.orderCount,0),executionCount:rows.reduce((sum,row)=>sum+row.executionCount,0),quantity:rows.reduce((sum,row)=>sum+row.quantity,0),coveredUsd,usdAmount:rows.every(row=>row.usdAmount!==null)?coveredUsd:null,localTotals,groups:rows.length,securities:new Set(rows.map(row=>JSON.stringify([row.market,row.isin]))).size,brokers:new Set(rows.map(row=>row.broker)).size,accounts:new Set(rows.map(row=>row.accountKey)).size,unmapped:rows.filter(row=>row.mapping!=='matched').length,unconverted:rows.filter(row=>row.usdAmount===null).length};
  if (![result.orderCount,result.executionCount,result.quantity,result.coveredUsd,...Object.values(localTotals)].every(Number.isFinite) || !Number.isSafeInteger(result.orderCount) || !Number.isSafeInteger(result.executionCount)) throw new AppError(503,'ATDL totals exceed the supported numeric range. Narrow the report.');
  return{...result,buyQuantity,sellQuantity,shortSellQuantity,netQuantity:buyQuantity!==null&&sellQuantity!==null&&shortSellQuantity!==null?buyQuantity-sellQuantity-shortSellQuantity:null,unknownDirectionGroups,unknownDirectionQuantity};
}
export function atdlInsights(rows:AtdlRow[]){
 const summary=atdlTotals(rows),covered=rows.filter(row=>row.usdAmount!==null),coveredOrders=covered.reduce((sum,row)=>sum+row.orderCount,0);
 return{...executionInsights(rows.map(row=>({date:row.orderDate,broker:row.broker,security:row.isin?JSON.stringify([row.market,row.isin]):'',client:row.accountKey,value:row.usdAmount??0}))),conversionCoverage:rows.length?covered.length/rows.length*100:null,mappingCoverage:rows.length?rows.filter(row=>row.mapping==='matched').length/rows.length*100:null,averageCoveredOrderUsd:coveredOrders?summary.coveredUsd/coveredOrders:null,executionRowsPerOrder:summary.orderCount?summary.executionCount/summary.orderCount:null};
}
export type AtdlTab = 'details'|'brokers'|'securities'|'markets'|'accounts'|'daily';
export function groupAtdlRows(rows: AtdlRow[], tab: AtdlTab) {
  if (tab==='details') return rows.map(row=>({...row,buyQuantity:row.direction?row.direction==='Buy'?row.quantity:0:null,sellQuantity:row.direction?row.direction==='Sell'?row.quantity:0:null,shortSellQuantity:row.direction?row.direction==='Short sell'?row.quantity:0:null,netQuantity:row.direction?row.direction==='Buy'?row.quantity:-row.quantity:null,localTotals:{[row.currency]:row.localAmount},coveredUsd:row.usdAmount}));
  const groups = new Map<string,AtdlRow[]>();
  const dimensions: Record<Exclude<AtdlTab,'details'>, (keyof AtdlRow)[]> = {brokers:['broker'],securities:['isin','bloomberg','market','mapping'],markets:['market'],accounts:['accountKey','accessCode','tradingCode'],daily:['orderDate']};
  for (const row of rows) {const key=JSON.stringify(dimensions[tab].map(column=>row[column]));const items=groups.get(key)??[];items.push(row);groups.set(key,items);}
  return [...groups].map(([key,items])=>Object.assign({id:token([tab,key]),clientName:items.every(row=>row.clientName&&row.clientName===items[0].clientName)?items[0].clientName:null,...atdlTotals(items)},Object.fromEntries(dimensions[tab].map(column=>[column,items[0][column]]))));
}
