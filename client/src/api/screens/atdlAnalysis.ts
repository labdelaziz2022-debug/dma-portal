import { apiRequest, toApiParams } from '../client';
export interface AtdlFilters {
  fromDate:string; toDate:string; side:string; account:string; broker:string; brokerGroup:string; currency:string; market:string; accessCode:string; tradingCode:string;
  isin:string; bloomberg:string; codeType:string; mapping:string; conversion:string; search:string; minUsd:string; maxUsd:string;
}
export type AtdlTab='details'|'brokers'|'securities'|'markets'|'accounts'|'daily';
export interface AtdlRow {clientName?:string|null;
  buyQuantity?:number|null;sellQuantity?:number|null;shortSellQuantity?:number|null;netQuantity?:number|null;direction?:'Buy'|'Sell'|'Short sell'|null;
  accountKey?:string;id:string; orderDate?:string; broker?:string; currency?:string; accessCode?:string; tradingCode?:string;
  market?:string; isin?:string; bloomberg?:string; codeType?:string; mapping?:string; conversion?:string;
  dollarRate?:number|null; localAmount?:number; localTotals:Record<string,number>; usdAmount:number|null; coveredUsd:number|null;
  orderCount:number; executionCount:number; quantity:number; securities?:number; accounts?:number; groups?:number;
}
export interface AtdlSummary {
  buyQuantity:number|null;sellQuantity:number|null;shortSellQuantity:number|null;netQuantity:number|null;unknownDirectionGroups:number;unknownDirectionQuantity:number;
  orderCount:number; executionCount:number; quantity:number; coveredUsd:number; usdAmount:number|null;
  localTotals:Record<string,number>; groups:number; securities:number; brokers:number; accounts:number; unmapped:number; unconverted:number;
}
export interface AtdlReport {
  insights?:{activeDays:number;averageDailyUsd:number|null;topBrokerShare:number|null;topSecurityShare:number|null;topClientShare:number|null;conversionCoverage:number|null;mappingCoverage:number|null;averageCoveredOrderUsd:number|null;executionRowsPerOrder:number|null};directionConfigured?:boolean;topAccounts?:AtdlRow[];topSecurities?:AtdlRow[];
  data:AtdlRow[]; totalCount:number; summary:AtdlSummary; topBrokers:AtdlRow[]; daily:AtdlRow[]; page:number; pageSize:number;
  reference:{fetchedAtUtc:string|null; stale:boolean; rateBasis:'latest'}; lastUpdatedUtc:string; canRevealAccounts:boolean; warnings:string[];
}
export interface AtdlParams extends AtdlFilters {tab:AtdlTab;page:number;sortKey:string;sortDirection:'asc'|'desc';revealAccounts:boolean;refresh:number}
export const fetchAtdlReport=(params:AtdlParams,signal?:AbortSignal)=>apiRequest<AtdlReport>('/api/screens/atdl-analysis',{params:toApiParams(params),signal});
export const exportAtdlReport=(params:AtdlParams,scope:string,ids:string[])=>apiRequest<Pick<AtdlReport,'warnings'|'reference'>&{data:Record<string,unknown>[]}>('/api/screens/atdl-analysis/export',{params:toApiParams({...params,scope,ids:ids.join(',')})});
