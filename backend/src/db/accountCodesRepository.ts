import {directClientName} from './etIdentitySql';
import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { AppError } from '../lib/errors';
import { marketCodeOf, markets } from '../mockData/reference';
import { getSqlPool, ordersDatabase, dmaEtViewsEnabled } from './sqlServer';

export type AccountCodeSearchKind = 'codes' | 'client';
export type AccountCodeMatchMode = 'exact' | 'contains' | 'starts-with' | 'ends-with';
export type AccountCodeResultStatus = 'all' | 'found' | 'missing' | 'multiple';
export type AccountCodeClientState = 'all' | 'active' | 'suspended';

export interface AccountCodeSearchFilters {
  searchKind: AccountCodeSearchKind;
  codes: string[];
  clientQuery: string;
  matchMode: AccountCodeMatchMode;
  status: AccountCodeResultStatus;
  accountCodeTypeId?: number;
  market: string;
  clientState: AccountCodeClientState;
  resultSearch: string;
  page: number;
  pageSize: number;
}

export interface AccountCodeResultRow {
  rowId: string;
  inputOrder: number;
  requestedValue: string;
  matchStatus: 'Found' | 'Missing' | 'Duplicate slot';
  accountCodeId: string | null;
  accountCodeValue: string | null;
  accountCodeTypeId: number | null;
  accountCodeType: string | null;
  clientId: string | null;
  clientName: string | null;
  marketId: number | null;
  market: string;
  clientSuspended: boolean | null;
  clientActivated: boolean | null;
  matchCount: number;
  slotMatchCount: number;
  slotClientCount: number;
  clientCount: number;
  marketCount: number;
  typeCount: number;
  inputDuplicateCount: number;
  multipleClients: boolean;
  multipleMarkets: boolean;
  multipleTypes: boolean;
  duplicateSlot: boolean;
}

export interface AccountCodeSearchSummary {
  inputCount: number;
  foundInputCount: number;
  missingInputCount: number;
  ambiguousInputCount: number;
  matchedRowCount: number;
  uniqueClientCount: number;
  totalResultRows: number;
  clientSourceAvailable: boolean;
}

export interface AccountCodeSearchPage {
  rows: AccountCodeResultRow[];
  summary: AccountCodeSearchSummary;
  totalCount: number;
}

export interface AccountCodeReference {
  accountCodeTypes: { id: number; name: string }[];
  markets: { id: number; code: string; name: string }[];
  clientCategories: { id: number; name: string }[];
  b2bBrokers: { id: number; code: string; suspended: boolean }[];
  accountCodeCount: number;
  clientSourceAvailable: boolean;
}

export type AccountCodeCoverageIssueFilter = 'all' | 'missing-code' | 'duplicate' | 'broker-setup';

export interface AccountCodeCoverageFilters {
  issue: AccountCodeCoverageIssueFilter;
  marketId?: number;
  clientCategoryId?: number;
  b2bBrokerId?: number;
  clientSearch: string;
  page: number;
  pageSize: number;
}

export interface AccountCodeCoverageIssueRow {
  rowId: string;
  issueType: 'Missing client code' | 'Duplicate client slot' | 'Missing broker setup';
  severity: 'warning' | 'critical';
  clientId: string | null;
  clientName: string | null;
  clientCategoryId: number | null;
  clientCategory: string | null;
  marketId: number;
  market: string;
  accountCodeTypeId: number;
  accountCodeType: string;
  templateId: string | null;
  templateName: string | null;
  b2bBrokerId: number | null;
  b2bBroker: string | null;
  duplicateCount: number;
  distinctValueCount: number;
  sampleValue: string | null;
}

export interface AccountCodeCoverageSummary {
  clientsEvaluated: number;
  clientMarketPairs: number;
  clientsMissing: number;
  missingClientRequirements: number;
  duplicateGroups: number;
  duplicateExtraRows: number;
  missingBrokerConfigurations: number;
  totalIssues: number;
}

export interface AccountCodeMarketCoverageRow {
  marketId: number;
  market: string;
  clientsWithCodes: number;
  clientsMissing: number;
  missingRequirements: number;
  duplicateGroups: number;
  missingBrokerConfigurations: number;
}

export interface AccountCodeCoveragePage {
  rows: AccountCodeCoverageIssueRow[];
  summary: AccountCodeCoverageSummary;
  marketSummary: AccountCodeMarketCoverageRow[];
  totalCount: number;
}

export interface AccountCodeDuplicateAlert {
  duplicateGroups: number;
  extraRows: number;
  fingerprint: string;
  checkedAtUtc: string;
}

interface UnknownRow { [key: string]: unknown }

function text(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value).trim();
}

function nullableText(value: unknown): string | null {
  const converted = text(value);
  return converted || null;
}

function numberValue(value: unknown): number {
  const converted = Number(value ?? 0);
  return Number.isFinite(converted) ? converted : 0;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const converted = Number(value);
  return Number.isFinite(converted) ? converted : null;
}

function nullableBoolean(value: unknown): boolean | null {
  if (value === null || value === undefined) return null;
  return value === true || value === 1 || String(value).toLowerCase() === 'true';
}

function mapRow(row: UnknownRow): AccountCodeResultRow {
  const inputOrder = numberValue(row.inputOrder);
  const accountCodeId = nullableText(row.accountCodeId);
  const matchStatus = text(row.matchStatus, 'Missing') as AccountCodeResultRow['matchStatus'];
  const marketId = nullableNumber(row.marketId);
  const clientCount = numberValue(row.clientCount);
  const marketCount = numberValue(row.marketCount);
  const typeCount = numberValue(row.typeCount);
  return {
    rowId: `${inputOrder}-${accountCodeId ?? 'missing'}`,
    inputOrder,
    requestedValue: text(row.requestedValue),
    matchStatus,
    accountCodeId,
    accountCodeValue: nullableText(row.accountCodeValue),
    accountCodeTypeId: nullableNumber(row.accountCodeTypeId),
    accountCodeType: nullableText(row.accountCodeType),
    clientId: nullableText(row.clientId),
    clientName: nullableText(row.clientName),
    marketId,
    market: marketId === null ? 'All markets / unscoped' : marketCodeOf(marketId),
    clientSuspended: nullableBoolean(row.clientSuspended),
    clientActivated: nullableBoolean(row.clientActivated),
    matchCount: numberValue(row.matchCount),
    slotMatchCount: numberValue(row.slotMatchCount),
    slotClientCount: numberValue(row.slotClientCount),
    clientCount,
    marketCount,
    typeCount,
    inputDuplicateCount: numberValue(row.inputDuplicateCount),
    multipleClients: clientCount > 1,
    multipleMarkets: marketCount > 1,
    multipleTypes: typeCount > 1,
    duplicateSlot: numberValue(row.slotMatchCount) > 1
  };
}

function scopeSql(ids:number[]|undefined,column:string){
 return ids?' AND '+column+' IN ('+(ids.filter(Number.isSafeInteger).join(',')||'NULL')+')':'';
}
export async function searchAccountCodes(filters: AccountCodeSearchFilters,ids?:number[]): Promise<AccountCodeSearchPage> {
  const pool = await getSqlPool(ordersDatabase());
  const clientSourceAvailable = true; // DMA Client ID searches require no client-directory access.
  const offset = (filters.page - 1) * filters.pageSize;
  const request = pool.request()
    .input('SearchKind', sql.VarChar(10), filters.searchKind)
    .input('TermsJson', sql.NVarChar(sql.MAX), JSON.stringify(filters.codes))
    .input('ClientQuery', sql.NVarChar(300), filters.clientQuery)
    .input('MatchMode', sql.VarChar(20), filters.matchMode)
    .input('StatusFilter', sql.VarChar(20), filters.status)
    .input('AccountCodeTypeID', sql.Int, filters.accountCodeTypeId ?? null)
    .input('MarketFilter', sql.VarChar(30), filters.market)
    .input('ResultSearch', sql.NVarChar(300), filters.resultSearch ? `%${filters.resultSearch}%` : '')
    .input('Offset', sql.Int, offset)
    .input('PageSize', sql.Int, filters.pageSize);

  const result = await request.query<UnknownRow>(`
    SET NOCOUNT ON;
    CREATE TABLE #Results (
      inputOrder int NOT NULL,
      requestedValue nvarchar(500) NOT NULL,
      accountCodeId int NULL,
      accountCodeValue nvarchar(500) NULL,
      accountCodeTypeId int NULL,
      accountCodeType nvarchar(250) NULL,
      clientId int NULL,
      marketId int NULL,
      matchCount bigint NOT NULL,
      slotMatchCount bigint NOT NULL,
      slotClientCount int NOT NULL,
      clientCount int NOT NULL,
      marketCount int NOT NULL,
      typeCount int NOT NULL,
      inputDuplicateCount int NOT NULL
    );

    IF @SearchKind = 'codes'
    BEGIN
      ;WITH SearchTerms AS (
        SELECT
          CONVERT(int, [key]) + 1 AS inputOrder,
          LEFT(LTRIM(RTRIM(CONVERT(nvarchar(4000), value))), 500) AS requestedValue
        FROM OPENJSON(@TermsJson)
        WHERE NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(4000), value))), '') IS NOT NULL
      ), InputStats AS (
        SELECT requestedValue, COUNT(*) AS inputDuplicateCount
        FROM SearchTerms
        GROUP BY requestedValue
      ), RawMatches AS (
        SELECT
          term.inputOrder,
          term.requestedValue,
          code.AccountCodeID AS accountCodeId,
          code.Value AS accountCodeValue,
          code.AccountCodeTypeID AS accountCodeTypeId,
          codeType.Name AS accountCodeType,
          code.AccountID AS clientId,
          code.MarketID AS marketId
        FROM SearchTerms term
        INNER JOIN dma.AccountCodes code ON (
          (@MatchMode = 'exact' AND code.Value = term.requestedValue)
          OR (@MatchMode = 'contains' AND code.Value LIKE '%' + term.requestedValue + '%')
          OR (@MatchMode = 'starts-with' AND code.Value LIKE term.requestedValue + '%')
          OR (@MatchMode = 'ends-with' AND code.Value LIKE '%' + term.requestedValue)
        )
        LEFT JOIN dma._AccountCodeTypes codeType ON codeType.AccountCodeTypeID = code.AccountCodeTypeID
        LEFT JOIN dma.Markets enabledMarket ON enabledMarket.MarketID = code.MarketID AND enabledMarket.IsDMAEnabled = 1
        WHERE (code.MarketID IS NULL OR enabledMarket.MarketID IS NOT NULL) ${scopeSql(ids,'code.MarketID')}
      ), MatchStats AS (
        SELECT
          inputOrder,
          COUNT_BIG(*) AS matchCount,
          COUNT(DISTINCT clientId) AS clientCount,
          COUNT(DISTINCT ISNULL(marketId, -1)) AS marketCount,
          COUNT(DISTINCT accountCodeTypeId) AS typeCount
        FROM RawMatches
        GROUP BY inputOrder
      ), SlotStats AS (
        SELECT
          inputOrder,
          accountCodeValue,
          marketId,
          accountCodeTypeId,
          COUNT_BIG(*) AS slotMatchCount,
          COUNT(DISTINCT clientId) AS slotClientCount
        FROM RawMatches
        GROUP BY inputOrder, accountCodeValue, marketId, accountCodeTypeId
      )
      INSERT #Results
      SELECT
        term.inputOrder,
        term.requestedValue,
        match.accountCodeId,
        match.accountCodeValue,
        match.accountCodeTypeId,
        match.accountCodeType,
        match.clientId,
        match.marketId,
        ISNULL(stats.matchCount, 0),
        ISNULL(slotStats.slotMatchCount, 0),
        ISNULL(slotStats.slotClientCount, 0),
        ISNULL(stats.clientCount, 0),
        ISNULL(stats.marketCount, 0),
        ISNULL(stats.typeCount, 0),
        inputStats.inputDuplicateCount
      FROM SearchTerms term
      INNER JOIN InputStats inputStats ON inputStats.requestedValue = term.requestedValue
      LEFT JOIN RawMatches match ON match.inputOrder = term.inputOrder
      LEFT JOIN MatchStats stats ON stats.inputOrder = term.inputOrder
      LEFT JOIN SlotStats slotStats
        ON slotStats.inputOrder = match.inputOrder
        AND slotStats.accountCodeValue = match.accountCodeValue
        AND ISNULL(slotStats.marketId, -1) = ISNULL(match.marketId, -1)
        AND ISNULL(slotStats.accountCodeTypeId, -1) = ISNULL(match.accountCodeTypeId, -1);
    END
    ELSE
    BEGIN
      ;WITH ClientCodes AS (
        SELECT
          code.AccountCodeID AS accountCodeId,
          code.Value AS accountCodeValue,
          code.AccountCodeTypeID AS accountCodeTypeId,
          ${dmaEtViewsEnabled?.() ? 'code.AccountCodeType' : 'codeType.Name'} AS accountCodeType,
          code.AccountID AS clientId,
          code.MarketID AS marketId
        FROM ${dmaEtViewsEnabled?.() ? 'dbo.ET_vw_AccountCodeDetail code' : 'dma.AccountCodes code LEFT JOIN dma._AccountCodeTypes codeType ON codeType.AccountCodeTypeID = code.AccountCodeTypeID'}
        LEFT JOIN dma.Markets enabledMarket ON enabledMarket.MarketID = code.MarketID AND enabledMarket.IsDMAEnabled = 1
        WHERE (code.MarketID IS NULL OR enabledMarket.MarketID IS NOT NULL) ${scopeSql(ids,'code.MarketID')}
          AND (
            (@MatchMode = 'exact' AND CONVERT(nvarchar(30), code.AccountID) = @ClientQuery)
            OR (@MatchMode = 'contains' AND CONVERT(nvarchar(30), code.AccountID) LIKE '%' + @ClientQuery + '%')
            OR (@MatchMode = 'starts-with' AND CONVERT(nvarchar(30), code.AccountID) LIKE @ClientQuery + '%')
            OR (@MatchMode = 'ends-with' AND CONVERT(nvarchar(30), code.AccountID) LIKE '%' + @ClientQuery)
          )
      ), RelevantStats AS (
        SELECT
          relevant.accountCodeValue,
          COUNT_BIG(*) AS matchCount,
          COUNT(DISTINCT code.AccountID) AS clientCount,
          COUNT(DISTINCT ISNULL(code.MarketID, -1)) AS marketCount,
          COUNT(DISTINCT code.AccountCodeTypeID) AS typeCount
        FROM (SELECT DISTINCT accountCodeValue FROM ClientCodes) relevant
        INNER JOIN dma.AccountCodes code ON code.Value = relevant.accountCodeValue
        LEFT JOIN dma.Markets enabledMarket ON enabledMarket.MarketID = code.MarketID AND enabledMarket.IsDMAEnabled = 1
        WHERE (code.MarketID IS NULL OR enabledMarket.MarketID IS NOT NULL) ${scopeSql(ids,'code.MarketID')}
        GROUP BY relevant.accountCodeValue
      ), SlotStats AS (
        SELECT
          relevant.accountCodeValue,
          code.MarketID AS marketId,
          code.AccountCodeTypeID AS accountCodeTypeId,
          COUNT_BIG(*) AS slotMatchCount,
          COUNT(DISTINCT code.AccountID) AS slotClientCount
        FROM (SELECT DISTINCT accountCodeValue FROM ClientCodes) relevant
        INNER JOIN dma.AccountCodes code ON code.Value = relevant.accountCodeValue
        LEFT JOIN dma.Markets enabledMarket ON enabledMarket.MarketID = code.MarketID AND enabledMarket.IsDMAEnabled = 1
        WHERE (code.MarketID IS NULL OR enabledMarket.MarketID IS NOT NULL) ${scopeSql(ids,'code.MarketID')}
        GROUP BY relevant.accountCodeValue, code.MarketID, code.AccountCodeTypeID
      )
      INSERT #Results
      SELECT
        ROW_NUMBER() OVER (ORDER BY clientCode.clientId, clientCode.accountCodeValue, clientCode.accountCodeId),
        @ClientQuery,
        clientCode.accountCodeId,
        clientCode.accountCodeValue,
        clientCode.accountCodeTypeId,
        clientCode.accountCodeType,
        clientCode.clientId,
        clientCode.marketId,
        stats.matchCount,
        slotStats.slotMatchCount,
        slotStats.slotClientCount,
        stats.clientCount,
        stats.marketCount,
        stats.typeCount,
        1
      FROM ClientCodes clientCode
      INNER JOIN RelevantStats stats ON stats.accountCodeValue = clientCode.accountCodeValue
      INNER JOIN SlotStats slotStats
        ON slotStats.accountCodeValue = clientCode.accountCodeValue
        AND ISNULL(slotStats.marketId, -1) = ISNULL(clientCode.marketId, -1)
        AND ISNULL(slotStats.accountCodeTypeId, -1) = ISNULL(clientCode.accountCodeTypeId, -1);
    END;

    SELECT
      result.*,${directClientName('result.clientId')} AS clientName,
      CONVERT(nvarchar(30), CASE
        WHEN result.accountCodeId IS NULL THEN 'Missing'
        WHEN result.slotMatchCount > 1 THEN 'Duplicate slot'
        ELSE 'Found'
      END) AS matchStatus
    INTO #Filtered
    FROM #Results result
    WHERE (
        @StatusFilter = 'all'
        OR (@StatusFilter = 'missing' AND result.accountCodeId IS NULL)
        OR (@StatusFilter = 'found' AND result.accountCodeId IS NOT NULL)
        OR (@StatusFilter = 'multiple' AND result.accountCodeId IS NOT NULL AND result.slotMatchCount > 1)
      )
      AND (@AccountCodeTypeID IS NULL OR result.accountCodeTypeId = @AccountCodeTypeID)
      AND (
        @MarketFilter = 'all'
        OR (@MarketFilter = 'unscoped' AND result.marketId IS NULL)
        OR result.marketId = TRY_CONVERT(int, @MarketFilter)
      )
      AND (
        @ResultSearch = ''
        OR result.requestedValue LIKE @ResultSearch
        OR result.accountCodeValue LIKE @ResultSearch
        OR result.accountCodeType LIKE @ResultSearch
        OR CONVERT(nvarchar(30), result.clientId) LIKE @ResultSearch
      );

    SELECT *
    FROM #Filtered
    ORDER BY inputOrder, accountCodeId
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    SELECT
      COUNT(DISTINCT inputOrder) AS inputCount,
      COUNT(DISTINCT CASE WHEN accountCodeId IS NOT NULL THEN inputOrder END) AS foundInputCount,
      COUNT(DISTINCT CASE WHEN accountCodeId IS NULL THEN inputOrder END) AS missingInputCount,
      COUNT(DISTINCT CASE WHEN matchStatus = 'Duplicate slot' THEN inputOrder END) AS ambiguousInputCount,
      SUM(CASE WHEN accountCodeId IS NOT NULL THEN 1 ELSE 0 END) AS matchedRowCount,
      COUNT(DISTINCT clientId) AS uniqueClientCount,
      COUNT_BIG(*) AS totalResultRows
    FROM #Filtered;
  `);

  const rows = (result.recordsets[0] ?? []).map(mapRow);
  const summaryRow = result.recordsets[1]?.[0] as UnknownRow | undefined;
  const summary: AccountCodeSearchSummary = {
    inputCount: numberValue(summaryRow?.inputCount),
    foundInputCount: numberValue(summaryRow?.foundInputCount),
    missingInputCount: numberValue(summaryRow?.missingInputCount),
    ambiguousInputCount: numberValue(summaryRow?.ambiguousInputCount),
    matchedRowCount: numberValue(summaryRow?.matchedRowCount),
    uniqueClientCount: numberValue(summaryRow?.uniqueClientCount),
    totalResultRows: numberValue(summaryRow?.totalResultRows),
    clientSourceAvailable
  };
  return { rows, summary, totalCount: summary.totalResultRows };
}

export async function loadAccountCodeReference(ids?:number[]): Promise<AccountCodeReference> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT AccountCodeTypeID AS id, Name AS name FROM dma._AccountCodeTypes ORDER BY Name;
    SELECT MarketID AS id FROM dma.Markets WHERE IsDMAEnabled = 1 ${scopeSql(ids,"MarketID")} ORDER BY MarketID;
    SELECT COUNT_BIG(*) AS accountCodeCount FROM dma.AccountCodes;
    SELECT B2BBrokerID AS id, Code AS code, IsSuspended AS suspended FROM dma.B2BBrokers ORDER BY Code;
  `);
  return {
    accountCodeTypes: (result.recordsets[0] ?? []).map(row => ({ id: numberValue(row.id), name: text(row.name) })),
    markets: (result.recordsets[1] ?? []).map(row => ({ id: numberValue(row.id), code: marketCodeOf(numberValue(row.id)), name: markets.find(market => market.marketId === numberValue(row.id))?.name ?? marketCodeOf(numberValue(row.id)) })),
    accountCodeCount: numberValue(result.recordsets[2]?.[0]?.accountCodeCount),
    b2bBrokers: (result.recordsets[3] ?? []).map(row => ({ id: numberValue(row.id), code: text(row.code), suspended: Boolean(row.suspended) })),
    clientCategories: [], clientSourceAvailable: true
  };
}

function mapCoverageIssue(row: UnknownRow): AccountCodeCoverageIssueRow {
  const marketId = numberValue(row.marketId);
  return {
    rowId: text(row.rowId),
    issueType: text(row.issueType) as AccountCodeCoverageIssueRow['issueType'],
    severity: text(row.severity) as AccountCodeCoverageIssueRow['severity'],
    clientId: nullableText(row.clientId),
    clientName: nullableText(row.clientName),
    clientCategoryId: nullableNumber(row.clientCategoryId),
    clientCategory: nullableText(row.clientCategory),
    marketId,
    market: marketCodeOf(marketId),
    accountCodeTypeId: numberValue(row.accountCodeTypeId),
    accountCodeType: text(row.accountCodeType),
    templateId: nullableText(row.templateId),
    templateName: nullableText(row.templateName),
    b2bBrokerId: nullableNumber(row.b2bBrokerId),
    b2bBroker: nullableText(row.b2bBroker),
    duplicateCount: numberValue(row.duplicateCount),
    distinctValueCount: numberValue(row.distinctValueCount),
    sampleValue: nullableText(row.sampleValue)
  };
}

// MarketCode is unique per client/market. CPA can have different values;
// only a repeated identical CPA value is a duplicate.
const duplicateCodeGroupsSql = () => dmaEtViewsEnabled?.() ? `
 SELECT ClientID AS clientId, MarketID AS marketId, AccountCodeTypeID AS accountCodeTypeId,
        AccountCodeType AS accountCodeType, DuplicateCount AS duplicateCount, DistinctValueCount AS distinctValueCount,
        SampleValue AS sampleValue, LastAccountCodeID AS lastAccountCodeId
 FROM dbo.ET_vw_AccountCodeDuplicateGroup` : `
 SELECT code.AccountID AS clientId, code.MarketID AS marketId,
        code.AccountCodeTypeID AS accountCodeTypeId, codeType.Name AS accountCodeType,
        COUNT_BIG(*) AS duplicateCount, COUNT(DISTINCT code.Value) AS distinctValueCount,
        MIN(code.Value) AS sampleValue, MAX(code.AccountCodeID) AS lastAccountCodeId
 FROM dma.AccountCodes code
 INNER JOIN dma._AccountCodeTypes codeType ON codeType.AccountCodeTypeID = code.AccountCodeTypeID
 INNER JOIN dma.Markets market ON market.MarketID = code.MarketID AND market.IsDMAEnabled = 1
 WHERE LOWER(REPLACE(REPLACE(codeType.Name, ' ', ''), '_', '')) IN ('marketcode', 'cpa')
 GROUP BY code.AccountID, code.MarketID, code.AccountCodeTypeID, codeType.Name,
          CASE WHEN LOWER(REPLACE(REPLACE(codeType.Name, ' ', ''), '_', '')) = 'marketcode' THEN '' ELSE code.Value END
 HAVING COUNT_BIG(*) > 1`;

export async function loadAccountCodeCoverage(filters: AccountCodeCoverageFilters,ids?:number[]): Promise<AccountCodeCoveragePage> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request()
    .input('MarketID', sql.Int, filters.marketId ?? null)
    .input('ClientSearch', sql.NVarChar(300), filters.clientSearch ? `%${filters.clientSearch}%` : '')
    .input('Offset', sql.Int, (filters.page - 1) * filters.pageSize)
    .input('PageSize', sql.Int, filters.pageSize)
    .query<UnknownRow>(`
      SET NOCOUNT ON;
      SELECT * INTO #Duplicates FROM (${duplicateCodeGroupsSql()}) groups WHERE 1=1 ${scopeSql(ids,"marketId")};
      SELECT * INTO #Filtered FROM #Duplicates
      WHERE (@MarketID IS NULL OR marketId = @MarketID)
        AND (@ClientSearch = '' OR CONVERT(nvarchar(30), clientId) LIKE @ClientSearch);
      SELECT CONCAT(clientId, '-', marketId, '-', accountCodeTypeId, '-', lastAccountCodeId) AS rowId,
             'Duplicate client slot' AS issueType, 'critical' AS severity, *
      FROM #Filtered ORDER BY marketId, clientId, accountCodeTypeId, lastAccountCodeId
      OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
      SELECT COUNT_BIG(*) AS duplicateGroups, ISNULL(SUM(duplicateCount - 1), 0) AS duplicateExtraRows FROM #Duplicates;
      SELECT market.MarketID AS marketId,
        (SELECT COUNT(DISTINCT AccountID) FROM dma.AccountCodes WHERE MarketID = market.MarketID) AS clientsWithCodes,
        (SELECT COUNT(*) FROM #Duplicates WHERE marketId = market.MarketID) AS duplicateGroups
      FROM dma.Markets market WHERE market.IsDMAEnabled = 1 ${scopeSql(ids,"market.MarketID")} ORDER BY market.MarketID;
      SELECT COUNT_BIG(*) AS totalCount FROM #Filtered;
      SELECT COUNT(DISTINCT AccountID) AS clientsEvaluated FROM dma.AccountCodes;
    `);
  const duplicateGroups = numberValue(result.recordsets[1]?.[0]?.duplicateGroups);
  return {
    rows: (result.recordsets[0] ?? []).map(mapCoverageIssue),
    summary: { clientsEvaluated: numberValue(result.recordsets[4]?.[0]?.clientsEvaluated), clientMarketPairs: 0, clientsMissing: 0, missingClientRequirements: 0, duplicateGroups, duplicateExtraRows: numberValue(result.recordsets[1]?.[0]?.duplicateExtraRows), missingBrokerConfigurations: 0, totalIssues: duplicateGroups },
    marketSummary: (result.recordsets[2] ?? []).map(row => ({ marketId: numberValue(row.marketId), market: marketCodeOf(numberValue(row.marketId)), clientsWithCodes: numberValue(row.clientsWithCodes), clientsMissing: 0, missingRequirements: 0, duplicateGroups: numberValue(row.duplicateGroups), missingBrokerConfigurations: 0 })),
    totalCount: numberValue(result.recordsets[3]?.[0]?.totalCount)
  };
}

export async function loadAccountCodeDuplicateAlert(ids?:number[]): Promise<AccountCodeDuplicateAlert> {
  const pool = await getSqlPool(ordersDatabase());
  const result = await pool.request().query<UnknownRow>(`
    SELECT
      COUNT_BIG(*) AS duplicateGroups,
      ISNULL(SUM(grouped.duplicateCount - 1), 0) AS extraRows,
      ISNULL(MAX(grouped.lastAccountCodeId), 0) AS lastAccountCodeId
    FROM (${duplicateCodeGroupsSql()}) grouped WHERE 1=1 ${scopeSql(ids,"marketId")}
    OPTION (MAXDOP 1);
  `);
  const row = result.recordset[0] ?? {};
  const duplicateGroups = numberValue(row.duplicateGroups);
  const extraRows = numberValue(row.extraRows);
  const lastAccountCodeId = numberValue(row.lastAccountCodeId);
  return {
    duplicateGroups,
    extraRows,
    fingerprint: `${duplicateGroups}:${extraRows}:${lastAccountCodeId}`,
    checkedAtUtc: new Date().toISOString()
  };
}

export function asAccountCodesDatabaseError(error: unknown): AppError {
  logOperationalError('Account Codes SQL Server query failed:', error);
  return new AppError(503, 'The Account Codes lookup is temporarily unavailable.');
}
