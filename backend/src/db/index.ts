/**
 * DB facade — THE single swap-in point for a real read-only SQL Server
 * connection. Every mock data module under `src/mockData/*` is imported
 * only from here (and from route handlers that call into this file) so
 * that replacing the mock layer with real `mssql`/`tedious` queries never
 * touches route or entitlement logic.
 *
 * See `README.md` in this directory for the connection-pool contract a
 * real implementation must honor.
 *
 * Today, every exported function synchronously returns mock data (wrapped
 * in `Promise.resolve` so call sites already look like the eventual real
 * `async` query calls). Nothing here performs disk/network I/O.
 */
import * as reference from '../mockData/reference';
import * as b2brokerData from '../mockData/b2brokers';
import * as securityData from '../mockData/securities';
import * as clientData from '../mockData/clients';
import * as orderData from '../mockData/orders';
import * as routerData from '../mockData/router';
import * as performanceData from '../mockData/performance';
import * as userData from '../mockData/users';
import * as accessControlData from '../mockData/accessControl';

/**
 * `db.query(...)` real query source, by screen:
 *  - overview            -> aggregates over Orders/B2BBrokers (ad hoc; no single file)
 *  - orders               -> 06-dma-orders-mapping-template.sql
 *  - orders/export.csv    -> 06-dma-orders-mapping-template.sql (same predicate, uncapped source, capped output)
 *  - analysis/base + tabs -> 03-dma-trade-analysis.sql (result sets 1-9)
 *  - analysis/nin-report  -> 05-security-nin-report.sql
 *  - performance          -> 04-dma-technical-performance.sql (result sets 1-7)
 *  - router/mappings      -> 01-b2broker-workspace.sql (result set 6)
 *  - router/messages      -> DMAServicesMessages-derived; no dedicated file supplied
 *  - b2broker/*           -> 01-b2broker-workspace.sql (result sets 1-5, 7-8)
 *  - securities           -> 02-dma-securities.sql (result sets 1-3)
 *  - accessControl        -> static/in-memory config, no query
 */
export const db = {
  reference,
  b2brokers: b2brokerData,
  securities: securityData,
  clients: clientData,
  orders: orderData,
  router: routerData,
  performance: performanceData,
  users: userData,
  accessControl: accessControlData
};

export type Db = typeof db;
