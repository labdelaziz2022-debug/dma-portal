import {clientListGroupsState} from '../mockData/accessControl';
import {brokerIdentityApply,clientIdentityApply} from './etIdentitySql';
import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import { normalizeBrokerLabel } from '../mockData/b2brokers';
import { marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase, tradeAnalysisDatabase } from './sqlServer';
import {analysisQueryTimeoutMs,analysisQueryError} from './analysisQueryPolicy';

export type AnalysisSource = 'today' | 'historical';

export interface AnalysisSqlFilters {
  source: AnalysisSource;
  fromUtc: Date;
  toUtc: Date;
  rawCode?: string;
  marketId?: number;
  direction?: 'Buy' | 'Sell';
  securitySearch?: string;
  ibOrClientList?: string;
  fundManagerId?: number;
  excludeSaudiMarket?: boolean;
}

export interface SqlAnalysisRow {
  broker: string;
  accountCode?:string|null;clientName?:string|null;internationalBrokerName?:string|null;adviserName?:string|null;
  rawB2BrokerCode: string;
  b2bBrokerId: number;
  accountsBrokerId: number;
  accountsAdviserId: number | null;
  bloomberg: string;
  securityId: number;
  direction: 'Buy' | 'Sell';
  marketName: string;
  marketId: number;
  currencyCode: string;
  dollarRate: number;
  totalAmountLocalCurrency: number;
  totalAmountUSD: number;
  quantity: number;
}

interface UnknownRow {
  [key: string]: unknown;
}

function numberValue(value: unknown): number {
  const converted = Number(value ?? 0);
  return Number.isFinite(converted) ? converted : 0;
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function quotedDatabase(name: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error(`Invalid SQL Server database identifier '${name}'.`);
  }
  return `[${name}]`;
}

/** Only quoted identifiers may enter the SQL text; values remain bound parameters. */
export function currencyRatesView(): string {
  // Same live SQL source as the established Trade Analysis report. Overrides
  // support other deployments without making this existing source opt-in.
  const configured = process.env.SQL_CURRENCY_RATES_VIEW?.trim()
    || '[EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates';
  const parts = configured.split('.').map(part => part.startsWith('[') && part.endsWith(']') ? part.slice(1, -1) : part);
  if (parts.length < 2 || parts.length > 4 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new AppError(503, 'SQL_CURRENCY_RATES_VIEW must be a two-, three- or four-part SQL view name.');
  }
  return parts.map(part => `[${part}]`).join('.');
}

/**
 * Loads cumulative executed turnover and SQL-converted USD from DMA (today) or Arch_dma (historical).
 * The archive contains transactional rows but not every current lookup, so
 * broker/security/side reference values are resolved from the live DMA DB on
 * the same read-only availability-group listener.
 */
async function findTradeAnalysisChunk(filters: AnalysisSqlFilters): Promise<SqlAnalysisRow[]> {
  const ratesView = currencyRatesView();
  const pool = await getSqlPool(tradeAnalysisDatabase(filters.source));
  const liveReferenceDb = quotedDatabase(ordersDatabase());
  const request = pool
    .request()
    .input('FromUtc', sql.VarChar(33), filters.fromUtc.toISOString())
    .input('ToUtc', sql.VarChar(33), filters.toUtc.toISOString());
  Object.assign(request,{overrides:{requestTimeout:analysisQueryTimeoutMs(filters.source)}});

  const predicates = [
    'o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)',
    'o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)'
  ];

  if (filters.rawCode) {
    request.input('RawCode', sql.NVarChar(256), filters.rawCode);
    predicates.push('b.Code = @RawCode');
  }
  if (filters.marketId !== undefined) {
    request.input('MarketID', sql.Int, filters.marketId);
    predicates.push('s.MarketID = @MarketID');
  }
  if (filters.direction) {
    request.input('Direction', sql.NVarChar(20), filters.direction);
    predicates.push('side.NameE = @Direction');
  }
  if (filters.securitySearch) {
    request.input('SecuritySearch', sql.NVarChar(256), `%${filters.securitySearch}%`);
    predicates.push('codes.bloomberg LIKE @SecuritySearch');
  }
  if (filters.excludeSaudiMarket) {
    predicates.push('s.MarketID <> 14');
  }

  const ibText=filters.ibOrClientList?.trim();
  if(ibText){
    const group=ibText.match(/^auto:(ib|ibfm):(\d+)(?::(\d+))?$/);
    if(ibText.startsWith('auto:')){
      if(!group||(group[1]==='ibfm')!==!!group[3]||[group[2],group[3]].filter(Boolean).some(id=>Number(id)<1||Number(id)>2147483647))throw new AppError(400,'Choose a valid automatic broker group.');
      request.input('GroupIB',sql.Int,Number(group[2]));predicates.push('etBroker.internationalBrokerId=@GroupIB');
      if(group[3]){request.input('GroupAdviser',sql.Int,Number(group[3]));predicates.push('etBroker.adviserId=@GroupAdviser');}
    }else if(Number.isSafeInteger(Number(ibText))&&Number(ibText)>=-2147483648&&Number(ibText)<=2147483647){request.input('IBNumeric',sql.Int,Number(ibText));predicates.push('(b.B2BBrokerID=@IBNumeric OR etBroker.internationalBrokerId=@IBNumeric)');}
    else{
      request.input('IBText',sql.NVarChar(512),`%${ibText.replace(/[~%_[]/g,'~$&')}%`);
      const manualCodes=[...new Set(clientListGroupsState.filter(g=>g.name.toLowerCase().includes(ibText.toLowerCase())).flatMap(g=>g.rawCodes))];
      request.input('ManualGroupCodes',sql.NVarChar(sql.MAX),JSON.stringify(manualCodes));
      const legacy="CASE WHEN b.Code LIKE 'JPMO%' THEN 'JPMO' WHEN b.Code LIKE 'MS%' THEN 'MS' WHEN b.Code LIKE 'GSP%' THEN 'GS' WHEN b.Code LIKE 'MLROR%' THEN 'BAML' WHEN b.Code LIKE 'INETOM%' THEN 'Instinet' WHEN b.Code LIKE 'BNP%' THEN 'BNP' WHEN b.Code LIKE 'Instinet%' THEN 'INETOM' WHEN b.Code LIKE 'Cowen%' THEN 'COWENEFG' WHEN b.Code LIKE 'EFGDMAOUT%' THEN 'Brokerage' ELSE b.Code END";
      predicates.push(`(b.Code LIKE @IBText ESCAPE '~' OR (${legacy}) LIKE @IBText ESCAPE '~' OR etBroker.internationalBrokerName LIKE @IBText ESCAPE '~' OR etBroker.adviserName LIKE @IBText ESCAPE '~' OR CONCAT(etBroker.internationalBrokerName,N' · ',etBroker.adviserName) LIKE @IBText ESCAPE '~' OR b.Code IN(SELECT value FROM OPENJSON(@ManualGroupCodes)))`);
    }
  }
  if(filters.fundManagerId!==undefined){request.input('AdviserFilter',sql.Int,filters.fundManagerId);predicates.push('etBroker.adviserId=@AdviserFilter');}

  const result = await request.query<UnknownRow>(`
    WITH FilteredOrders AS (
      SELECT o.* FROM DMA.Orders o
      WHERE o.OrderDateTime >= CONVERT(datetime2, @FromUtc, 127)
        AND o.OrderDateTime < CONVERT(datetime2, @ToUtc, 127)
    ), ExecutionTotals AS (
      SELECT eq.OrderID,
        SUM(CONVERT(decimal(38,6),eq.CummulativeQuantity)) AS CummulativeQuantity,
        SUM(CONVERT(decimal(38,6),eq.CummulativeAmount)) AS CummulativeAmount
      FROM DMA.ExecutedQuantities eq
      INNER JOIN FilteredOrders selectedOrder ON selectedOrder.OrderID=eq.OrderID
      GROUP BY eq.OrderID
    ), RateInputs AS (
      SELECT UPPER(LTRIM(RTRIM(CONVERT(nvarchar(32),shortnamee)))) COLLATE Arabic_CI_AI AS shortnamee,
        TRY_CONVERT(decimal(28,12),DollarRate) AS DollarRate
      FROM ${ratesView}
    ), ValidatedRates AS (
      SELECT shortnamee, COUNT(DISTINCT DollarRate) AS rateCount,
        SUM(CASE WHEN DollarRate IS NULL OR DollarRate<=0 THEN CONVERT(bigint,1) ELSE CONVERT(bigint,0) END) AS invalidRateCount,
        MIN(DollarRate) AS DollarRate
      FROM RateInputs GROUP BY shortnamee
    ), Rates AS (
      SELECT shortnamee,rateCount,invalidRateCount,DollarRate FROM ValidatedRates
      UNION ALL
      -- USD/USD is exactly one; never invent a rate for another currency.
      SELECT N'USD',1,0,CONVERT(decimal(28,12),1)
      WHERE NOT EXISTS (SELECT 1 FROM ValidatedRates WHERE shortnamee=N'USD')
    )
    SELECT TOP (50001)
      o.RequestAccountCode AS accountCode,b.Code AS rawB2BrokerCode, etBroker.internationalBrokerId,etBroker.adviserId,etBroker.internationalBrokerName,etBroker.adviserName,etClient.clientName,
      b.B2BBrokerID AS b2bBrokerId,
      s.SecurityID AS securityId,
      s.MarketID AS marketId,
      side.NameE AS direction,
      codes.bloomberg AS bloomberg,
      c.ISOCode AS currencyCode,
      cr.DollarRate AS dollarRate,
      cr.rateCount AS rateCount,cr.invalidRateCount AS invalidRateCount,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeQuantity)) AS quantity,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeAmount)) AS totalAmountLocalCurrency,
      SUM(CONVERT(decimal(38, 6), eq.CummulativeAmount) / NULLIF(cr.DollarRate, 0)) AS totalAmountUSD
    FROM ExecutionTotals eq
    INNER JOIN FilteredOrders o ON o.OrderID = eq.OrderID
    INNER JOIN ${liveReferenceDb}.DMA.Securities s ON s.SecurityID = o.SecurityID
    INNER JOIN ${liveReferenceDb}.DMA.Markets enabledMarket
      ON enabledMarket.MarketID = s.MarketID AND enabledMarket.IsDMAEnabled = 1
    INNER JOIN ${liveReferenceDb}.DMA.B2BBrokers b ON b.B2BBrokerID = o.B2BBrokerID
    INNER JOIN ${liveReferenceDb}.DMA._OrderSide side ON side._OrderSideID = o.OrderSideID
    INNER JOIN ${liveReferenceDb}.DMA.Currencies c ON c.CurrencyID = o.CurrencyID
    LEFT JOIN Rates cr ON cr.shortnamee = UPPER(LTRIM(RTRIM(c.ISOCode))) COLLATE Arabic_CI_AI
    OUTER APPLY (
      SELECT MAX(sc.Value) AS bloomberg
      FROM ${liveReferenceDb}.DMA.SecurityCodes sc
      WHERE sc.SecurityID = o.SecurityID
        AND sc.SecurityCodeTypeID = 10
    ) codes
    ${brokerIdentityApply('b.Code')}
    ${clientIdentityApply('o.RequestAccountCode','s.MarketID',liveReferenceDb)}
    WHERE ${predicates.join('\n      AND ')}
    GROUP BY
      o.RequestAccountCode,etBroker.internationalBrokerId,etBroker.adviserId,etBroker.internationalBrokerName,etBroker.adviserName,etClient.clientName,b.Code, b.B2BBrokerID, s.SecurityID, s.MarketID, side.NameE, codes.bloomberg, c.ISOCode, cr.DollarRate, cr.rateCount,cr.invalidRateCount
    HAVING SUM(eq.CummulativeAmount) > 0
    OPTION (RECOMPILE)
  `);

  if(result.recordset.length>50000)throw new AppError(422,'More than 50,000 client/broker/security flow groups. Narrow the dates, market or broker before viewing/exporting. No partial totals were returned.');
  const invalidRates=new Map<string,string>();
  for(const row of result.recordset){
    const count=numberValue(row.rateCount),rate=numberValue(row.dollarRate);
    const currency=textValue(row.currencyCode).toUpperCase();
    const label=/^[A-Z0-9_-]{1,12}$/.test(currency)?currency:'unknown currency';
    if(count!==1||rate<=0||numberValue(row.invalidRateCount)>0||row.totalAmountUSD==null||!Number.isFinite(Number(row.totalAmountUSD))){
      invalidRates.set(label,count>1?'conflicting rates':count===0?'missing rate':'invalid rate or conversion');
    }
  }
  if(invalidRates.size){
    const details=[...invalidRates].slice(0,8).map(([currency,reason])=>`${currency}: ${reason}`).join('; ');
    throw new AppError(503,`Trade Analysis USD turnover cannot be calculated (${details}). Correct the currency rates reporting view; no substitute FX rates or partial totals were used.`);
  }
  let rows = result.recordset.map((row): SqlAnalysisRow => {
    const marketId = numberValue(row.marketId);
    const market = markets.find((item) => item.marketId === marketId);
    const currencyCode = textValue(row.currencyCode);
    const dollarRate = numberValue(row.dollarRate);
    const totalAmountLocalCurrency = numberValue(row.totalAmountLocalCurrency);
    const rawB2BrokerCode = textValue(row.rawB2BrokerCode, '—');
    return {
      broker:row.internationalBrokerName?textValue(row.internationalBrokerName):normalizeBrokerLabel(rawB2BrokerCode),
      rawB2BrokerCode,
      b2bBrokerId: numberValue(row.b2bBrokerId),
      // Local ET tables supply real parent identities; zero means unresolved, never a fabricated B2B parent ID.
      accountsBrokerId: numberValue(row.internationalBrokerId),
      internationalBrokerName:row.internationalBrokerName==null?null:textValue(row.internationalBrokerName),adviserName:row.adviserName==null?null:textValue(row.adviserName),clientName:row.clientName==null?null:textValue(row.clientName),accountCode:row.accountCode==null?null:textValue(row.accountCode),
      accountsAdviserId: row.adviserId==null?null:numberValue(row.adviserId),
      bloomberg: textValue(row.bloomberg),
      securityId: numberValue(row.securityId),
      direction: textValue(row.direction).toLowerCase() === 'sell' ? 'Sell' : 'Buy',
      marketName: market?.code ?? marketCodeOf(marketId),
      marketId,
      currencyCode,
      dollarRate,
      totalAmountLocalCurrency,
      totalAmountUSD: numberValue(row.totalAmountUSD),
      quantity: numberValue(row.quantity)
    };
  });

  const listText = filters.ibOrClientList?.trim().toLowerCase();
  if (listText) {
    const listNumber = Number(listText);
    rows = rows.filter((row) => (row.internationalBrokerName&&filters.ibOrClientList===`auto:ib:${row.accountsBrokerId}`)||(row.internationalBrokerName&&row.adviserName&&filters.ibOrClientList===`auto:ibfm:${row.accountsBrokerId}:${row.accountsAdviserId}`)|| (
      Number.isFinite(listNumber)
        ? row.b2bBrokerId === listNumber || row.accountsBrokerId===listNumber
        : row.rawB2BrokerCode.toLowerCase().includes(listText) || row.broker.toLowerCase().includes(listText) || (row.internationalBrokerName??'').toLowerCase().includes(listText) || (row.adviserName??'').toLowerCase().includes(listText) || `${row.internationalBrokerName??''} · ${row.adviserName??''}`.toLowerCase().includes(listText) || clientListGroupsState.some(group=>group.name.toLowerCase().includes(listText)&&group.rawCodes.includes(row.rawB2BrokerCode)))
    );
  }
  if (filters.fundManagerId !== undefined) {
    // Adviser IDs now come from the confirmed local ET mapping.
    rows = rows.filter(row=>row.accountsAdviserId===filters.fundManagerId);
  }

  return rows.sort(
    (a, b) => b.totalAmountUSD - a.totalAmountUSD || a.broker.localeCompare(b.broker) || a.bloomberg.localeCompare(b.bloomberg)
  );
}

export async function findTradeAnalysisRows(filters: AnalysisSqlFilters): Promise<SqlAnalysisRow[]> {
  // Bound archive work per query, then merge the same dimensions across batches.
  const grouped = new Map<string,SqlAnalysisRow>();
  const step = 7*86400000;
  for(let start=filters.fromUtc.getTime();start<filters.toUtc.getTime();start+=step) {
    const rows=await findTradeAnalysisChunk({...filters,fromUtc:new Date(start),toUtc:new Date(Math.min(start+step,filters.toUtc.getTime()))});
    for(const row of rows) {
      const key=JSON.stringify([row.b2bBrokerId,row.securityId,row.marketId,row.direction,row.currencyCode,row.dollarRate,row.bloomberg,row.clientName,row.accountCode]);
      const existing=grouped.get(key);
      if(existing){existing.quantity+=row.quantity;existing.totalAmountLocalCurrency+=row.totalAmountLocalCurrency;existing.totalAmountUSD+=row.totalAmountUSD;}
      else grouped.set(key,{...row});
      if(grouped.size>50000)throw new AppError(422,'More than 50,000 matching client/broker/security flow groups. Narrow the range or filters. No partial totals were returned.');
    }
  }
  return [...grouped.values()].sort((a,b)=>b.totalAmountUSD-a.totalAmountUSD||a.broker.localeCompare(b.broker)||a.bloomberg.localeCompare(b.bloomberg));
}

export function asTradeAnalysisDatabaseError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  logOperationalError('Trade Analysis SQL Server query failed:', error);
  return analysisQueryError(error,'DMA Trade Analysis');
}
