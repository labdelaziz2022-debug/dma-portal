export const refreshMinutes=[1,5,15,30,60];
export const defaultMarketRefresh={latency:15,orders:1,amount:1};
export type MarketRefresh=typeof defaultMarketRefresh;
export function normalizeMarketRefresh(input:Partial<MarketRefresh>):MarketRefresh {
  return Object.fromEntries(Object.entries(defaultMarketRefresh).map(([key,fallback])=>[key,refreshMinutes.includes(input[key as keyof MarketRefresh]??0)?input[key as keyof MarketRefresh]:fallback])) as MarketRefresh;
}
export function metricText(value:number|null|undefined,kind:'latency'|'orders'|'amount') {
  if(value===undefined||value===null||!Number.isFinite(value))return '—';
  if(kind==='latency')return `${value.toLocaleString(undefined,{maximumFractionDigits:1})} ms`;
  if(kind==='orders')return value.toLocaleString(undefined,{maximumFractionDigits:0});
  return new Intl.NumberFormat(undefined,{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2}).format(value);
}
