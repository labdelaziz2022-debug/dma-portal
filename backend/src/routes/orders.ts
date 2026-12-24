import {escapeCsvCell as csvEscape} from '../lib/csv';
import { Router } from 'express';
import { db } from '../db';
import {
  asOrdersDatabaseError,
  findOrderAccess,
  findOrderExecutions,
  findOrders,
  loadOrderScope,
  OrderDateFilterMode,
  OrderNumberFilterMode,
  OrderSelectFilterMode,
  OrdersSource,
  OrdersSqlFilters,
  OrderTextFilterMode,
  SqlOrderRow
} from '../db/ordersRepository';
import { ordersUseSqlServer } from '../db/sqlServer';
import { requireScreen } from '../middleware/requireScreen';
import {
  applySaudiWall,
  canSeeSaudiIb12,
  describeScope,
  requireAuthenticatedUser
} from '../lib/entitlements';
import { buildEnvelope, resolvePageSize } from '../lib/envelope';
import { inRange, resolveDateRange, ResolvedRange } from '../lib/dateRange';
import { cache, TtlCache, REPORTING_TTL_MS, REFERENCE_TTL_MS } from '../lib/cache';
import { AppError, badRequest, notFound } from '../lib/errors';
import { Order } from '../mockData/orders';
import { hubs, markets, orderSides, orderStatuses } from '../mockData/reference';
import { b2brokers } from '../mockData/b2brokers';
import { clientListGroupsState } from '../mockData/accessControl';
import { User } from '../mockData/users';
import { getEnabledDmaMarkets } from '../db/enabledMarketsRepository';

export const ordersRouter = Router();

const LIVE_ORDERS_MAX_DAYS = 7;
const HISTORICAL_ORDERS_MAX_DAYS = 31;
const EXPORT_CAP = 5_000;

interface OrderFilters {
  facet?:string; grid?:string;
  sortKey?: unknown;
  sortDirection?: unknown;
  source?: unknown;
  fromUtc?: unknown;
  toUtc?: unknown;
  hubId?: unknown;
  b2bBrokerId?: unknown;
  orderStatusId?: unknown;
  marketId?: unknown;
  marketMode?: unknown;
  orderSideId?: unknown;
  orderSideMode?: unknown;
  account?: unknown;
  accountMode?: unknown;
  clientName?: unknown;
  clientNameMode?: unknown;
  internationalBrokerSearch?: unknown;
  internationalBrokerSearchMode?: unknown;
  securityId?: unknown;
  securitySearch?: unknown;
  securitySearchMode?: unknown;
  status?: unknown;
  statusMode?: unknown;
  ib?: unknown;
  clientListScope?: unknown;
  search?: unknown;
  orderId?: unknown;
  orderIdMode?: unknown;
  orderDate?: unknown;
  orderDateMode?: unknown;
  quantity?: unknown;
  quantityMode?: unknown;
  executedQuantity?: unknown;
  executedQuantityMode?: unknown;
  price?: unknown;
  priceMode?: unknown;
  b2bBrokerSearch?: unknown;
  b2bBrokerSearchMode?: unknown;
  localBrokerSearch?: unknown;
  localBrokerSearchMode?: unknown;
  fixStatusSearch?: unknown;
  fixStatusSearchMode?: unknown;
  rejectionReasonSearch?: unknown;
  rejectionReasonSearchMode?: unknown;
  executionState?: unknown;
}

function toIntOrUndefined(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const converted = Number(value);
  return Number.isFinite(converted) ? converted : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const normalized=value.trim();
  if(normalized.length>256)throw badRequest('Order search values cannot exceed 256 characters.');
  return normalized;
}

function textFilterMode(value: unknown): OrderTextFilterMode {
  return value === 'in' || value === 'exclude' ? value : 'contains';
}

function numberFilterMode(value: unknown): OrderNumberFilterMode {
  return value === 'in' || value === 'exclude' || value === 'gte' || value === 'lte' ? value : 'equals';
}

function selectFilterMode(value: unknown): OrderSelectFilterMode {
  return value === 'exclude' ? 'exclude' : 'in';
}

function dateFilterMode(value: unknown): OrderDateFilterMode {
  return value === 'before' || value === 'after' ? value : 'on';
}

function listFilterValues(value: string): string[] {
  return [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))].slice(0, 50);
}

function matchesTextFilter(actual: string, expected: string, mode: OrderTextFilterMode): boolean {
  const normalized = actual.toLocaleLowerCase();
  const values = listFilterValues(expected).map((value) => value.toLocaleLowerCase());
  if (mode === 'in') return values.includes(normalized);
  if (mode === 'exclude') return values.every((value) => !normalized.includes(value));
  return normalized.includes(expected.toLocaleLowerCase());
}

function matchesNumberFilter(actual: number, expected: string, mode: OrderNumberFilterMode): boolean {
  const values = listFilterValues(expected).map(Number).filter(Number.isFinite);
  if (values.length === 0) return true;
  if (mode === 'gte') return actual >= values[0];
  if (mode === 'lte') return actual <= values[0];
  if (mode === 'in') return values.includes(actual);
  if (mode === 'exclude') return !values.includes(actual);
  return actual === values[0];
}

function ordersSource(query: OrderFilters): OrdersSource {
  return query.source === 'historical' ? 'historical' : 'today';
}

function resolveOrdersRange(query: OrderFilters): ResolvedRange {
  const source = ordersSource(query);
  const maxDays = source === 'historical' ? HISTORICAL_ORDERS_MAX_DAYS : LIVE_ORDERS_MAX_DAYS;
  return resolveDateRange(
    query.fromUtc,
    query.toUtc,
    maxDays,
    source === 'historical'
      ? 'Historical order searches cannot exceed 31 days.'
      : 'Live order searches cannot exceed seven days.'
  );
}

function mockExecutedQuantity(order: Order): number {
  return db.orders
    .executionsForOrder(order.orderId)
    .reduce((sum, execution) => sum + execution.lastShares, 0);
}

function effectiveMockOrderStatus(order: Order): string {
  return order.quantity > 0 && mockExecutedQuantity(order) >= order.quantity
    ? 'Completed'
    : order.orderStatus;
}

function toSqlFilters(
  query: OrderFilters,
  range: ResolvedRange,
  user: User,
  fetchLimit: number,
  offset = 0
): OrdersSqlFilters {
  const clientListScope = stringOrUndefined(query.clientListScope);
  const clientListGroup = clientListScope
    ? clientListGroupsState.find(
        (group) => group.id === clientListScope || group.name === clientListScope
      )
    : undefined;

  const automatic=!clientListGroup&&clientListScope?.startsWith('auto:')?clientListScope.match(/^auto:(ib|ibfm):(\d+)(?::(\d+))?$/):null;
  if(!clientListGroup&&clientListScope?.startsWith('auto:')&&(!automatic||(automatic[1]==='ibfm')!==!!automatic[3]||[automatic[2],automatic[3]].filter(Boolean).some(id=>Number(id)<1||Number(id)>2147483647)))throw badRequest('Choose a valid automatic broker group.');

  return {
    source: ordersSource(query),
    fromUtc: range.fromUtc,
    toUtc: range.toUtc,
    sortKey: typeof query.sortKey === "string" ? query.sortKey : undefined,
    sortDirection: typeof query.sortDirection === "string" ? query.sortDirection : undefined,
    fetchLimit,
    offset,
    hubId: toIntOrUndefined(query.hubId),
    b2bBrokerId: toIntOrUndefined(query.b2bBrokerId),
    orderStatusId: toIntOrUndefined(query.orderStatusId),
    marketId: toIntOrUndefined(query.marketId),
    marketMode: selectFilterMode(query.marketMode),
    orderSideId: toIntOrUndefined(query.orderSideId),
    orderSideMode: selectFilterMode(query.orderSideMode),
    account: stringOrUndefined(query.account),
    accountMode: textFilterMode(query.accountMode),
    clientName: stringOrUndefined(query.clientName),
    clientNameMode: textFilterMode(query.clientNameMode),
    internationalBrokerSearch: stringOrUndefined(query.internationalBrokerSearch),
    internationalBrokerSearchMode: textFilterMode(query.internationalBrokerSearchMode),
    securityId: toIntOrUndefined(query.securityId),
    securitySearch: stringOrUndefined(query.securitySearch),
    securitySearchMode: textFilterMode(query.securitySearchMode),
    status: stringOrUndefined(query.status),
    statusMode: selectFilterMode(query.statusMode),
    search: stringOrUndefined(query.search),
    orderId: stringOrUndefined(query.orderId),
    orderIdMode: textFilterMode(query.orderIdMode),
    orderDate: stringOrUndefined(query.orderDate),
    orderDateMode: dateFilterMode(query.orderDateMode),
    quantity: stringOrUndefined(query.quantity),
    quantityMode: numberFilterMode(query.quantityMode),
    executedQuantity: stringOrUndefined(query.executedQuantity),
    executedQuantityMode: numberFilterMode(query.executedQuantityMode),
    price: stringOrUndefined(query.price),
    priceMode: numberFilterMode(query.priceMode),
    b2bBrokerSearch: stringOrUndefined(query.b2bBrokerSearch),
    b2bBrokerSearchMode: textFilterMode(query.b2bBrokerSearchMode),
    localBrokerSearch: stringOrUndefined(query.localBrokerSearch),
    localBrokerSearchMode: textFilterMode(query.localBrokerSearchMode),
    fixStatusSearch: stringOrUndefined(query.fixStatusSearch),
    fixStatusSearchMode: textFilterMode(query.fixStatusSearchMode),
    rejectionReasonSearch: stringOrUndefined(query.rejectionReasonSearch),
    rejectionReasonSearchMode: textFilterMode(query.rejectionReasonSearchMode),
    executionState: query.executionState === 'unexecuted' || query.executionState === 'partial' || query.executionState === 'completed'
      ? query.executionState
      : undefined,
    brokerCodes: clientListGroup?.rawCodes,
    automaticBrokerId:automatic?Number(automatic[2]):undefined,automaticAdviserId:automatic?.[3]?Number(automatic[3]):undefined,
    facet:query.facet, grid:query.grid, reveal:user.entitlements.canRevealNin,
    // Preserve the existing conservative Saudi scope independently of the
    // optional ET parent lookup; missing mappings must never widen access.
    allowedMarkets:user.access&&!user.access.allMarkets?user.access.markets:undefined,
    excludeSaudiMarket: !canSeeSaudiIb12(user)
  };
}

function filterMockOrders(
  query: OrderFilters,
  user: User,
  enabledMarketIds: Set<number>
): { rows: Order[]; range: ResolvedRange } {
  const range = resolveOrdersRange(query);
  const hubId = toIntOrUndefined(query.hubId);
  const b2bBrokerId = toIntOrUndefined(query.b2bBrokerId);
  const orderStatusId = toIntOrUndefined(query.orderStatusId);
  const marketId = toIntOrUndefined(query.marketId);
  const orderSideId = toIntOrUndefined(query.orderSideId);
  const ib = toIntOrUndefined(query.ib);
  const account = stringOrUndefined(query.account);
  const clientName = stringOrUndefined(query.clientName)?.toLowerCase();
  const internationalBrokerSearch = stringOrUndefined(query.internationalBrokerSearch)?.toLowerCase();
  const securitySearch = stringOrUndefined(query.securitySearch);
  const status = stringOrUndefined(query.status);
  const clientListScope = stringOrUndefined(query.clientListScope);
  const search = stringOrUndefined(query.search)?.toLowerCase();
  const orderId = stringOrUndefined(query.orderId);
  const orderDate = stringOrUndefined(query.orderDate);
  const quantity = stringOrUndefined(query.quantity);
  const executedQuantity = stringOrUndefined(query.executedQuantity);
  const price = stringOrUndefined(query.price);
  const b2bBrokerSearch = stringOrUndefined(query.b2bBrokerSearch);
  const localBrokerSearch = stringOrUndefined(query.localBrokerSearch);
  const fixStatusSearch = stringOrUndefined(query.fixStatusSearch);
  const rejectionReasonSearch = stringOrUndefined(query.rejectionReasonSearch);
  const marketMode = selectFilterMode(query.marketMode);
  const orderSideMode = selectFilterMode(query.orderSideMode);
  const statusMode = selectFilterMode(query.statusMode);
  const accountMode = textFilterMode(query.accountMode);
  const securitySearchMode = textFilterMode(query.securitySearchMode);
  const orderIdMode = textFilterMode(query.orderIdMode);
  const orderDateMode = dateFilterMode(query.orderDateMode);
  const quantityMode = numberFilterMode(query.quantityMode);
  const executedQuantityMode = numberFilterMode(query.executedQuantityMode);
  const priceMode = numberFilterMode(query.priceMode);

  let rows = db.orders.orders.filter(
    (order) => enabledMarketIds.has(order.marketId) && inRange(order.orderTime, range)
  );
  if (hubId !== undefined) rows = rows.filter((order) => order.hubId === hubId);
  if (b2bBrokerId !== undefined) rows = rows.filter((order) => order.b2bBrokerId === b2bBrokerId);
  if (orderStatusId !== undefined) rows = rows.filter((order) => order.orderStatusId === orderStatusId);
  if (status) {
    rows = rows.filter(
      (order) => (effectiveMockOrderStatus(order).toLowerCase() === status.toLowerCase()) !== (statusMode === 'exclude')
    );
  }
  if (marketId !== undefined) rows = rows.filter((order) => (order.marketId === marketId) !== (marketMode === 'exclude'));
  if (orderSideId !== undefined) rows = rows.filter((order) => (order.orderSideId === orderSideId) !== (orderSideMode === 'exclude'));
  if (ib !== undefined) rows = rows.filter((order) => order.ib === ib);
  if (account) rows = rows.filter((order) => matchesTextFilter(order.account, account, accountMode));
  if (clientName) rows = rows.filter((order) => matchesTextFilter(order.clientName, clientName, textFilterMode(query.clientNameMode)));
  if (internationalBrokerSearch) rows = rows.filter((order) => matchesTextFilter(`IB ${order.ib}`,internationalBrokerSearch,textFilterMode(query.internationalBrokerSearchMode)));
  const securityId = toIntOrUndefined(query.securityId);
  if (securityId !== undefined) rows = rows.filter((order) => order.securityId === securityId);
  if (securitySearch) {
    rows = rows.filter((order) => matchesTextFilter(order.bloombergCode, securitySearch, securitySearchMode));
  }
  if (clientListScope) {
    const group = clientListGroupsState.find(
      (candidate) => candidate.id === clientListScope || candidate.name === clientListScope
    );
    if (group) rows = rows.filter((order) => group.rawCodes.includes(order.b2bBroker));
  }
  if (search) {
    rows = rows.filter(
      (order) =>
        String(order.orderId).includes(search) ||
        order.b2bBroker.toLowerCase().includes(search) ||
        order.clientName.toLowerCase().includes(search) ||
        order.account.toLowerCase().includes(search) ||
        order.stock.toLowerCase().includes(search) ||
        order.bloombergCode.toLowerCase().includes(search)
    );
  }
  if (orderId) rows = rows.filter((order) => matchesTextFilter(String(order.orderId), orderId, orderIdMode));
  if (orderDate) {
    rows = rows.filter((order) => {
      const actual = order.orderTime.slice(0, 10);
      if (orderDateMode === 'before') return actual < orderDate;
      if (orderDateMode === 'after') return actual > orderDate;
      return actual === orderDate;
    });
  }
  if (quantity) rows = rows.filter((order) => matchesNumberFilter(order.quantity, quantity, quantityMode));
  if (executedQuantity) rows = rows.filter((order) => matchesNumberFilter(mockExecutedQuantity(order), executedQuantity, executedQuantityMode));
  if (price) rows = rows.filter((order) => matchesNumberFilter(order.price, price, priceMode));
  if (b2bBrokerSearch) rows = rows.filter((order) => matchesTextFilter(order.b2bBroker, b2bBrokerSearch, textFilterMode(query.b2bBrokerSearchMode)));
  if (localBrokerSearch) rows = rows.filter(() => matchesTextFilter('', localBrokerSearch, textFilterMode(query.localBrokerSearchMode)));
  if (fixStatusSearch) rows = rows.filter((order) => matchesTextFilter(order.fixStatus, fixStatusSearch, textFilterMode(query.fixStatusSearchMode)));
  if (rejectionReasonSearch) rows = rows.filter((order) => matchesTextFilter(order.rejectReason ?? '', rejectionReasonSearch, textFilterMode(query.rejectionReasonSearchMode)));
  if (query.executionState === 'unexecuted') rows = rows.filter((order) => mockExecutedQuantity(order) === 0);
  if (query.executionState === 'partial') rows = rows.filter((order) => { const executed = mockExecutedQuantity(order); return executed > 0 && executed < order.quantity; });
  if (query.executionState === 'completed') rows = rows.filter((order) => order.quantity > 0 && mockExecutedQuantity(order) >= order.quantity);

  rows = applySaudiWall(rows, user, (order) => order.ib, (order) => order.marketId);
  return { rows: [...rows].sort((a, b) => b.orderId - a.orderId), range };
}

function toMockGridRow(order: Order): SqlOrderRow {
  const security = db.securities.findSecurity(order.securityId);
  const executions = db.orders.executionsForOrder(order.orderId);
  const executedQuantity = executions.reduce((sum, execution) => sum + execution.lastShares, 0);
  return {
    orderId: String(order.orderId),
    marketId: order.marketId,
    securityId: order.securityId,
    orderType: order.orderType,
    hubName: order.hubName,
    b2bBroker: order.b2bBroker,
    localBrokerCode: null,
    account: order.account,
    clientName: order.clientName,
    internationalBrokerId:order.ib,
    internationalBrokerName:`IB ${order.ib}`,
    adviserName:null,
    market: order.market,
    stock: order.stock,
    quantity: order.quantity,
    price: order.price,
    executedQuantity,
    executionCount: executions.length,
    orderStatus:
      order.quantity > 0 && executedQuantity >= order.quantity
        ? 'Completed'
        : order.orderStatus,
    fixStatus: order.fixStatus,
    orderExpiryTerm: order.orderExpiryTerm,
    expiryDate: order.expiryDate,
    executionTerm: order.executionTerm,
    ib: String(order.ib),
    orderTime: order.orderTime,
    bloombergCode: order.bloombergCode,
    reutersId: order.reutersId,
    sedol: security?.sedol ?? null,
    isin: security?.isin ?? null,
    exchangeSymbol: security?.exchangeSymbol ?? order.stock,
    rejectReason: order.rejectReason
  };
}

function summarizeOrders(rows: readonly SqlOrderRow[]) {
  return rows.reduce(
    (summary, row) => ({
      matchingOrders: summary.matchingOrders + 1,
      orderedQuantity: summary.orderedQuantity + row.quantity,
      executedQuantity: summary.executedQuantity + row.executedQuantity,
      executionCount: summary.executionCount + row.executionCount,
      completedOrders: summary.completedOrders + (['filled', 'completed'].includes(row.orderStatus.toLocaleLowerCase()) ? 1 : 0)
    }),
    { matchingOrders: 0, orderedQuantity: 0, executedQuantity: 0, executionCount: 0, completedOrders: 0 }
  );
}

function databaseAwareError(error: unknown): unknown {
  return ordersUseSqlServer() && !(error instanceof AppError)
    ? asOrdersDatabaseError(error)
    : error;
}

ordersRouter.get('/orders', requireScreen('orders'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if(user.access&&!user.access.allMarkets&&!ordersUseSqlServer())throw badRequest('Market restrictions require SQL reporting.');
    const query = req.query as OrderFilters;
    const pageSize = resolvePageSize(req.query.pageSize);
    const requestedPage = toIntOrUndefined(req.query.page);
    const pageNumber = Math.min(1_000_000, Math.max(1, Math.trunc(requestedPage ?? 1)));
    const offset = (pageNumber - 1) * pageSize;
    const forceRefresh = req.query.refresh !== undefined;
    const cacheQuery = { ...req.query };
    delete cacheQuery.refresh;
    const cacheKey = `orders:${ordersUseSqlServer() ? 'sql' : 'mock'}:${JSON.stringify([user.access,user.entitlements.canRevealNin])}:${user.role}:${user.entitlements.desks.join(',')}:${TtlCache.hashFilters(cacheQuery)}`;

    if (ordersUseSqlServer()) {
      const range = resolveOrdersRange(query);
      const source = ordersSource(query);
      const loadOrders = () => findOrders(toSqlFilters(query, range, user, pageSize, offset));
      const result = forceRefresh
        ? await loadOrders()
        : await cache.getOrSet(cacheKey, REPORTING_TTL_MS, loadOrders);
      if (forceRefresh) cache.set(cacheKey, result, REPORTING_TTL_MS);
      const hasMore = offset + result.rows.length < result.totalCount;
      res.json({
        ...buildEnvelope({
          data: result.rows.map(row=>({...row,clientName:user.entitlements.canRevealNin?row.clientName:'',clientId:user.entitlements.canRevealNin?row.clientId:null})),
          hasMore,
          totalCount: result.totalCount,
          appliedScope: {
            ...describeScope(user),
            dataSource: 'sqlserver',
            source,
            database: source === 'historical' ? 'Arch_dma' : 'DMA',
            fromUtc: range.fromUtc.toISOString(),
            toUtc: range.toUtc.toISOString()
          }
        }),
        values: result.values, summary: result.summary
      });
      return;
    }

    const loadMockOrders = async () => {
      const enabledMarkets = await getEnabledDmaMarkets();
      return filterMockOrders(query, user, enabledMarkets.ids);
    };
    const mockResult = forceRefresh
      ? await loadMockOrders()
      : await cache.getOrSet(cacheKey, REPORTING_TTL_MS, loadMockOrders);
    if (forceRefresh) cache.set(cacheKey, mockResult, REPORTING_TTL_MS);
    const { rows, range } = mockResult;
    const source = ordersSource(query);
    const sortColumns: Record<string, string> = { orderId: 'orderId', orderTime: 'orderTime', security: 'bloombergCode', market: 'market', side: 'orderType', quantity: 'quantity', executedQuantity: 'executedQuantity', price: 'price', account: 'account', broker: 'b2bBroker', localBroker: 'localBrokerCode', status: 'orderStatus' };
    const key = typeof query.sortKey === 'string' && Object.hasOwn(sortColumns, query.sortKey) ? sortColumns[query.sortKey] : 'orderId';
    const direction = query.sortDirection === 'asc' ? 1 : -1;
    const gridRows = rows.map(toMockGridRow).sort((a, b) => {
      const av = a[key as keyof typeof a] ?? '';
      const bv = b[key as keyof typeof b] ?? '';
      const comparison = key === 'orderId' ? Number(av) - Number(bv) : av === bv ? 0 : av > bv ? 1 : -1;
      return comparison * direction || Number(b.orderId) - Number(a.orderId);
    });
    const page = gridRows.slice(offset, offset + pageSize);
    const hasMore = offset + page.length < gridRows.length;
    res.json({
      ...buildEnvelope({
        data: page,
        hasMore,
        totalCount: gridRows.length,
        appliedScope: {
          ...describeScope(user),
          dataSource: 'mock',
          source,
          fromUtc: range.fromUtc.toISOString(),
          toUtc: range.toUtc.toISOString()
        }
      }),
      summary: summarizeOrders(gridRows)
    });
  } catch (error) {
    next(databaseAwareError(error));
  }
});

ordersRouter.get('/orders/scope', requireScreen('orders'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if(user.access&&!user.access.allMarkets&&!ordersUseSqlServer())throw badRequest('Market restrictions require SQL reporting.');
    const query = req.query as OrderFilters;
    const range = resolveOrdersRange(query);
    const source = ordersSource(query);
    const forceRefresh = req.query.refresh !== undefined;
    const scopeCacheKey = `orders:scope:${ordersUseSqlServer() ? 'sql' : 'mock'}:${source}:${JSON.stringify([user.access,user.entitlements.canRevealNin])}:${user.role}:${user.entitlements.desks.join(',')}:${range.fromUtc.toISOString()}:${range.toUtc.toISOString()}`;
    if (ordersUseSqlServer()) {
      const loadScope = () =>
        loadOrderScope({
          source,
          fromUtc: range.fromUtc,
          toUtc: range.toUtc,
          allowedMarkets:user.access&&!user.access.allMarkets?user.access.markets:undefined,
    excludeSaudiMarket: !canSeeSaudiIb12(user)
        });
      const bundle = forceRefresh
        ? await loadScope()
        : await cache.getOrSet(scopeCacheKey, REFERENCE_TTL_MS, loadScope);
      if (forceRefresh) cache.set(scopeCacheKey, bundle, REFERENCE_TTL_MS);
      res.json(
        buildEnvelope({
          data: [bundle],
          appliedScope: {
            ...describeScope(user),
            dataSource: 'sqlserver',
            source,
            database: source === 'historical' ? 'Arch_dma' : 'DMA',
            fromUtc: range.fromUtc.toISOString(),
            toUtc: range.toUtc.toISOString()
          }
        })
      );
      return;
    }

    const loadMockScope = async () => {
        const enabledMarkets = await getEnabledDmaMarkets();
        const availableOrders = filterMockOrders(query, user, enabledMarkets.ids).rows;
        const availableHubIds = new Set(availableOrders.map((order) => order.hubId));
        const availableBrokerIds = new Set(availableOrders.map((order) => order.b2bBrokerId));
        const availableMarketIds = new Set(availableOrders.map((order) => order.marketId));
        const availableSideIds = new Set(availableOrders.map((order) => order.orderSideId));
        const availableStatuses = [...new Set(availableOrders.map(effectiveMockOrderStatus))].sort();
        const scopedBrokers = applySaudiWall(
          b2brokers,
          user,
          (broker) => broker.accountsBrokerId,
          (broker) => (broker.b2bHubId === 4 ? 14 : null)
        );
        return {
          hubs: hubs.filter((hub) => availableHubIds.has(hub.b2bHubId)).map((hub) => ({
            hubId: String(hub.b2bHubId),
            hubName: hub.name,
            b2bBrokers: scopedBrokers
              .filter(
                (broker) =>
                  broker.b2bHubId === hub.b2bHubId &&
                  availableBrokerIds.has(broker.b2bBrokerId)
              )
              .map((broker) => ({
                b2bBrokerId: String(broker.b2bBrokerId),
                code: broker.code
              }))
          })),
          clientListGroups: clientListGroupsState.map((group) => ({
            groupId: group.id,
            name: group.name,
            side: group.side,
            rawCodes: group.rawCodes
          })),
          markets: markets.filter((market) => availableMarketIds.has(market.marketId)).map((market) => ({
            marketId: market.marketId,
            code: market.code,
            name: market.name
          })),
          statuses: availableStatuses.map((name, index) => ({
            orderStatusId:
              orderStatuses.find((status) => status.nameE === name)?.orderStatusId ?? -(index + 1),
            name
          })),
          sides: orderSides.filter((side) => availableSideIds.has(side.orderSideId)).map((side) => ({
            orderSideId: side.orderSideId,
            name: side.nameE
          }))
        };
    };
    const bundle = forceRefresh
      ? await loadMockScope()
      : await cache.getOrSet(scopeCacheKey, REFERENCE_TTL_MS, loadMockScope);
    if (forceRefresh) cache.set(scopeCacheKey, bundle, REFERENCE_TTL_MS);
    res.json(
      buildEnvelope({
        data: [bundle],
        appliedScope: {
          ...describeScope(user),
          dataSource: 'mock',
          source,
          fromUtc: range.fromUtc.toISOString(),
          toUtc: range.toUtc.toISOString()
        }
      })
    );
  } catch (error) {
    next(databaseAwareError(error));
  }
});

ordersRouter.get('/orders/:orderId/executions', requireScreen('orders'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if(user.access&&!user.access.allMarkets&&!ordersUseSqlServer())throw badRequest('Market restrictions require SQL reporting.');
    const orderId = Number(req.params.orderId);
    const source = ordersSource(req.query as OrderFilters);

    if (ordersUseSqlServer()) {
      const order = await findOrderAccess(orderId, source);
      if (!order || (user.access&&!user.access.allMarkets&&!user.access.markets.includes(order.marketId)) || (!canSeeSaudiIb12(user) && order.marketId === 14)) {
        throw notFound('Order was not found in your authorized DMA scope.');
      }
      const executions = await findOrderExecutions(orderId, source);
      const executedQuantity = executions.reduce(
        (sum, execution) => sum + execution.lastShares,
        0
      );
      res.json(
        buildEnvelope({
          data: executions,
          appliedScope: {
            ...describeScope(user),
            dataSource: 'sqlserver',
            source,
            database: source === 'historical' ? 'Arch_dma' : 'DMA',
            orderId,
            orderedQuantity: order.quantity,
            executedQuantity,
            executionCount: executions.length
          }
        })
      );
      return;
    }

    const enabledMarkets = await getEnabledDmaMarkets();
    const order = db.orders.orders.find(
      (candidate) =>
        candidate.orderId === orderId && enabledMarkets.ids.has(candidate.marketId)
    );
    const visibleOrder = order
      ? applySaudiWall(
          [order],
          user,
          (candidate) => candidate.ib,
          (candidate) => candidate.marketId
        )[0]
      : undefined;
    if (!visibleOrder) throw notFound('Order was not found in your authorized DMA scope.');

    let cumulativeQuantity = 0;
    const executions = db.orders
      .executionsForOrder(orderId)
      .sort((a, b) => (a.executedAtUtc < b.executedAtUtc ? -1 : 1))
      .map((execution, index) => {
        cumulativeQuantity += execution.lastShares;
        return {
          executionId: String(execution.executionId),
          operationNumber: String(execution.executionId),
          operationTime: execution.executedAtUtc,
          lastShares: execution.lastShares,
          price: execution.price,
          cumulativeQuantity,
          fillNumber: index + 1
        };
      });
    res.json(
      buildEnvelope({
        data: executions,
        appliedScope: {
          ...describeScope(user),
          dataSource: 'mock',
          source,
          orderId,
          orderedQuantity: visibleOrder.quantity,
          executedQuantity: cumulativeQuantity,
          executionCount: executions.length
        }
      })
    );
  } catch (error) {
    next(databaseAwareError(error));
  }
});

ordersRouter.get('/orders/export.csv', requireScreen('orders'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    if(user.access&&!user.access.allMarkets&&!ordersUseSqlServer())throw badRequest('Market restrictions require SQL reporting.');
    const query = req.query as OrderFilters;
    let rows: SqlOrderRow[];

    if (ordersUseSqlServer()) {
      const range = resolveOrdersRange(query);
      const result = await findOrders(toSqlFilters(query, range, user, EXPORT_CAP + 1));
      rows = result.rows;
    } else {
      const enabledMarkets = await getEnabledDmaMarkets();
      rows = filterMockOrders(query, user, enabledMarkets.ids)
        .rows.slice(0, EXPORT_CAP + 1)
        .map(toMockGridRow);
    }

    const truncated = rows.length > EXPORT_CAP;
    const exportRows = rows.slice(0, EXPORT_CAP);
    let headers: (keyof SqlOrderRow)[] = [
      'orderId',
      'marketId',
      'securityId',
      'orderType',
      'hubName',
      'b2bBroker',
      'localBrokerCode',
      'account',
      'clientName','internationalBrokerName','adviserName',
      'market',
      'stock',
      'quantity',
      'price',
      'executedQuantity',
      'executionCount',
      'orderStatus',
      'fixStatus',
      'orderExpiryTerm',
      'expiryDate',
      'executionTerm',
      'orderTime',
      'bloombergCode', 'reutersId', 'sedol', 'isin', 'exchangeSymbol', 'rejectReason'
    ];
    if(req.query.columns!==undefined) {
      const requested=typeof req.query.columns==='string'?req.query.columns.split(','):[];
      if(!requested.length||requested.length>headers.length||requested.some(key=>!headers.includes(key as keyof SqlOrderRow))||new Set(requested).size!==requested.length)throw badRequest('Choose valid export columns.');
      headers=requested as (keyof SqlOrderRow)[];
    }
    const lines = [
      headers.join(','),
      ...exportRows.map((row) => headers.map((header) => csvEscape(header==='clientName'&&!user.entitlements.canRevealNin?'':row[header])).join(','))
    ];

    if (truncated) {
      res.setHeader('X-Warnings', `Export capped at ${EXPORT_CAP} rows.`);
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="dma-orders-export.csv"');
    res.send(lines.join('\n'));
  } catch (error) {
    next(databaseAwareError(error));
  }
});
