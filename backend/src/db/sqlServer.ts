import { logOperationalError } from '../lib/logging';
import sql from 'mssql';
import { integratedSqlConnectionString } from './sqlConnectionString';
import {assertIntegratedAuth} from './integratedAuthPolicy';

function readBoolean(name: string, fallback: boolean): boolean {
  const value = process.env[name];
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
}

export function dmaEtViewsEnabled(): boolean {
  return readBoolean('SQL_DMA_ET_VIEWS_ENABLED', false);
}

export function dmaStreamEtViewEnabled(): boolean {
  return readBoolean('SQL_DMA_STREAM_ET_VIEW_ENABLED', false);
}

export function dmaArchiveExecutionViewEnabled(): boolean {
  return readBoolean('SQL_DMA_ARCHIVE_EXECUTION_VIEW_ENABLED', false);
}

function readPositiveInteger(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable ${name}.`);
  return value;
}

function buildSqlConfig(database: string, server = requiredEnvironmentValue('SQL_SERVER'), portOverride?: number | null): sql.config & {connectionString: string} {
  const sqlLogin = process.env.SQL_AUTH_MODE === 'sql-login';
  if (sqlLogin && process.platform !== 'win32') throw new Error('SQL login mode is supported only for Windows deployments.');
  if (!sqlLogin) assertIntegratedAuth();
  const password = process.env.SQL_LOGIN_PASSWORD;
  if (sqlLogin && !password?.trim()) throw new Error('Missing SQL login password.');
  const login = sqlLogin ? { username: requiredEnvironmentValue('SQL_LOGIN_USERNAME'), password: password! } : undefined;
  const driver = process.env.SQL_DRIVER?.trim() || 'ODBC Driver 18 for SQL Server';
  const encrypt = readBoolean('SQL_ENCRYPT', true);
  const trustServerCertificate = readBoolean('SQL_TRUST_SERVER_CERTIFICATE', false);
  const multiSubnetFailover = readBoolean('SQL_MULTI_SUBNET_FAILOVER', true);
  const port = portOverride === undefined ? (process.env.SQL_PORT?.trim() ? Number(process.env.SQL_PORT) : undefined) : portOverride ?? undefined;
  return {
    connectionString: integratedSqlConnectionString({server,database,driver,encrypt,trustServerCertificate,multiSubnetFailover,port,login}),
    server,
    database,
    driver,
    connectionTimeout: readPositiveInteger('SQL_CONNECTION_TIMEOUT_MS', 30_000),
    requestTimeout: readPositiveInteger('SQL_REQUEST_TIMEOUT_MS', 15_000),
    pool: {
      max: 4,
      min: 0,
      idleTimeoutMillis: 30_000,
      acquireTimeoutMillis: readPositiveInteger('SQL_POOL_ACQUIRE_TIMEOUT_MS', 60_000)
    },
    options: {
      trustedConnection: !sqlLogin,
      encrypt: readBoolean('SQL_ENCRYPT', true),
      trustServerCertificate: readBoolean('SQL_TRUST_SERVER_CERTIFICATE', false)
    }
  };
}

const poolPromises = new Map<string, Promise<sql.ConnectionPool>>();

export function configuredDatabase(name: string, fallback: string): string {
  return process.env[name]?.trim() || fallback;
}

export function ordersDatabase(): string {
  return configuredDatabase('SQL_DATABASE_ORDERS', requiredEnvironmentValue('SQL_DATABASE'));
}

export function orderHistoryDatabase(source: 'today' | 'historical'): string {
  return source === 'today'
    ? ordersDatabase()
    : configuredDatabase('SQL_DATABASE_ORDERS_ARCHIVE', 'Arch_dma');
}

export function tradeAnalysisDatabase(source: 'today' | 'historical'): string {
  return source === 'today'
    ? configuredDatabase('SQL_DATABASE_TRADE_TODAY', 'DMA')
    : configuredDatabase('SQL_DATABASE_TRADE_ARCHIVE', 'Arch_dma');
}

export function streamAnalysisDatabase(source: 'today' | 'historical'): string {
  return source === 'today'
    ? configuredDatabase('SQL_DATABASE_STREAM_TODAY', 'DMAstream')
    : configuredDatabase('SQL_DATABASE_STREAM_ARCHIVE', 'Arch_dmastream');
}

/**
 * One process-wide pool per configured server, port and database. With trustedConnection enabled,
 * SQL Server sees the Windows identity running this Node process. Windows service
 * deployments can instead supply a SQL Server login.
 */
export function getSqlPool(database = ordersDatabase(), serverOverride?: string, portOverride?: number | null): Promise<sql.ConnectionPool> {
  const server = serverOverride || requiredEnvironmentValue('SQL_SERVER');
  const key = JSON.stringify([server.toLowerCase(), database.toLowerCase(), portOverride === undefined ? process.env.SQL_PORT?.trim() || null : portOverride]);
  let poolPromise = poolPromises.get(key);
  if (!poolPromise) {
    const configuration = buildSqlConfig(database, server, portOverride);
    poolPromise = import('mssql/msnodesqlv8.js').then(driver => new driver.default.ConnectionPool(configuration).connect());
    poolPromises.set(key, poolPromise);
    void poolPromise.catch(() => {
      poolPromises.delete(key);
    });
  }
  return poolPromise;
}

export function ordersUseSqlServer(): boolean {
  return process.env.ORDERS_DATA_SOURCE?.toLowerCase() === 'sqlserver';
}

export function tradeAnalysisUseSqlServer(): boolean {
  return process.env.TRADE_ANALYSIS_DATA_SOURCE?.toLowerCase() === 'sqlserver';
}

export function streamAnalysisUseSqlServer(): boolean {
  return process.env.STREAM_ANALYSIS_DATA_SOURCE?.toLowerCase() === 'sqlserver';
}

/** Starts all configured reporting connections in parallel so the first screen
 * does not pay one Windows-auth handshake per database. Failures stay non-fatal;
 * the requesting route will surface a scoped 503 and the pool can retry. */
export async function warmConfiguredSqlPools(): Promise<void> {
  const databases = new Set<string>();
  if (ordersUseSqlServer()) {
    databases.add(orderHistoryDatabase('today'));
    databases.add(orderHistoryDatabase('historical'));
  }
  if (tradeAnalysisUseSqlServer()) {
    databases.add(tradeAnalysisDatabase('today'));
    databases.add(tradeAnalysisDatabase('historical'));
  }
  if (streamAnalysisUseSqlServer()) {
    databases.add(streamAnalysisDatabase('today'));
    databases.add(streamAnalysisDatabase('historical'));
  }

  const results = await Promise.allSettled([...databases].map((database) => getSqlPool(database)));
  results.forEach((result) => {
    if (result.status === 'rejected') {
      logOperationalError('sql_pool_warm_failed', result.reason);
    }
  });
}

export async function describeSqlConnection(database = ordersDatabase()): Promise<{
  database: string;
  windowsIdentity: string;
}> {
  const pool = await getSqlPool(database);
  const result = await pool.request().query<{
    database: string;
    windowsIdentity: string;
  }>(`
    SELECT
      DB_NAME() AS [database],
      SUSER_SNAME() AS windowsIdentity
  `);
  return result.recordset[0];
}

/** Called only after stopping HTTP requests and monitoring work. */
export async function closeSqlPools(): Promise<void> {
  const pools = [...poolPromises.values()]; poolPromises.clear();
  const results = await Promise.allSettled(pools.map(async pending => { const pool = await pending; await pool.close(); }));
  if (results.some(result => result.status === 'rejected')) console.warn('One or more SQL pools could not be closed.');
}
