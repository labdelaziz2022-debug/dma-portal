/**
 * Orders (`dma.Orders`) and executions (`dma.Executions`) — mock stand-in
 * for the row shape produced by `06-dma-orders-mapping-template.sql`
 * (order grid columns) and consumed by `03-dma-trade-analysis.sql` /
 * `05-security-nin-report.sql` (turnover, NIN report) and
 * `02-dma-securities.sql` (linked order counts).
 *
 * Quantity/Price/OrderExpiryTerm/ExpiryDate/ExecutionTerm were marked
 * `TODO_CONFIRM` in the source SQL (columns not present in the supplied
 * schema excerpt) — the mock generator fills them with realistic values so
 * every documented order-grid column has a value; swap in the confirmed
 * source columns in `db/index.ts` once schema confirmation lands.
 */
import { Rng } from '../lib/rng';
import { hubs, orderExpiryTerms, executionTerms, orderStatuses, fixStatuses, orderSides, KSA_MARKET_ID } from './reference';
import { b2brokers, hubName, normalizeBrokerLabel, B2BBroker } from './b2brokers';
import { securities, Security } from './securities';
import { accountCodes, clients, ACCOUNT_CODE_TYPE } from './clients';

export interface Order {
  orderId: number;
  orderSideId: number;
  orderType: 'Buy' | 'Sell';
  hubId: number;
  hubName: string;
  b2bBrokerId: number;
  b2bBroker: string; // raw code (Tag 115)
  account: string; // RequestAccountCode
  clientName: string;
  clientId: number | null;
  marketId: number;
  market: string;
  securityId: number;
  stock: string; // exchange symbol
  quantity: number;
  price: number;
  executedQuantity: number;
  orderStatusId: number;
  orderStatus: string;
  fixStatusId: number;
  fixStatus: string;
  orderExpiryTerm: string;
  expiryDate: string; // ISO
  executionTerm: string;
  ib: number; // AccountsBrokerID
  orderTime: string; // ISO OrderDateTime
  bloombergCode: string;
  reutersId: string;
  currencyCode: string;
  rejectReason: string | null;
}

export interface Execution {
  executionId: number;
  orderId: number;
  lastShares: number;
  price: number;
  executedAtUtc: string;
}

const DAYS_OF_HISTORY = 10;
const REJECT_REASONS = [
  'Price outside permitted range',
  'Insufficient account buying power',
  'Security is suspended',
  'Invalid account mapping',
  'Market session is closed'
];

function pickBrokerForMarket(rng: Rng, marketId: number): B2BBroker {
  const saudiHubId = hubs.find((h) => h.name === 'Saudi Local Hub')!.b2bHubId;
  if (marketId === KSA_MARKET_ID) {
    const pool = b2brokers.filter((b) => b.b2bHubId === saudiHubId && !b.isSuspended);
    return rng.pick(pool.length ? pool : b2brokers.filter((b) => b.b2bHubId === saudiHubId));
  }
  const pool = b2brokers.filter((b) => b.b2bHubId !== saudiHubId && !b.isSuspended);
  return rng.pick(pool.length ? pool : b2brokers.filter((b) => b.b2bHubId !== saudiHubId));
}

function pickAccountCode(rng: Rng, marketId: number): { value: string; clientId: number; clientName: string } {
  if (marketId === KSA_MARKET_ID) {
    const cpaCodes = accountCodes.filter((ac) => ac.accountCodeTypeId === ACCOUNT_CODE_TYPE.CPA);
    const chosen = rng.pick(cpaCodes);
    const client = clients.find((c) => c.clientId === chosen.accountId)!;
    return { value: chosen.value, clientId: client.clientId, clientName: client.nameE };
  }
  const ninCodes = accountCodes.filter((ac) => ac.accountCodeTypeId === ACCOUNT_CODE_TYPE.NIN);
  const chosen = rng.pick(ninCodes);
  const client = clients.find((c) => c.clientId === chosen.accountId)!;
  return { value: chosen.value, clientId: client.clientId, clientName: client.nameE };
}

function statusPair(rng: Rng): { orderStatusId: number; fixStatusId: number } {
  const weighted = rng.weightedPick([
    { value: 1, weight: 15 }, // New
    { value: 2, weight: 15 }, // PartiallyFilled
    { value: 3, weight: 40 }, // Filled
    { value: 4, weight: 15 }, // Cancelled
    { value: 5, weight: 10 }, // Rejected
    { value: 7, weight: 5 } // Expired
  ]);
  return { orderStatusId: weighted, fixStatusId: weighted === 6 ? 6 : weighted };
}

function buildOrdersAndExecutions(): { orders: Order[]; executions: Execution[] } {
  const rng = new Rng(20260303);
  const orders: Order[] = [];
  const executions: Execution[] = [];
  let orderId = 7000000;
  let executionId = 8000000;

  const now = new Date('2026-09-02T14:00:00.000Z');

  for (let dayOffset = DAYS_OF_HISTORY - 1; dayOffset >= 0; dayOffset--) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - dayOffset);
    day.setUTCHours(0, 0, 0, 0);
    // Skip Fri/Sat weekend for the GCC/Egypt trading calendar.
    const dow = day.getUTCDay();
    if (dow === 5 || dow === 6) continue;

    const ordersToday = rng.int(35, 55);
    for (let i = 0; i < ordersToday; i++) {
      const security: Security = rng.pick(securities);
      const broker = pickBrokerForMarket(rng, security.marketId);
      const side = rng.pick(orderSides);
      const { orderStatusId, fixStatusId } = statusPair(rng);
      const account = pickAccountCode(rng, security.marketId);

      const hourUtc = rng.int(6, 13); // trading-hours window in UTC
      const minute = rng.int(0, 59);
      const second = rng.int(0, 59);
      const orderTime = new Date(day);
      orderTime.setUTCHours(hourUtc, minute, second, rng.int(0, 999));

      const quantity = rng.int(1, 500) * 100;
      const priceVariance = security.price * rng.decimal(-0.01, 0.01, 4);
      const price = Math.max(0.01, Math.round((security.price + priceVariance) * 100) / 100);

      let executedQuantity = 0;
      if (orderStatusId === 3) executedQuantity = quantity;
      else if (orderStatusId === 2) executedQuantity = Math.round((quantity * rng.decimal(0.1, 0.9)) / 10) * 10;

      if (executedQuantity > 0) {
        let remaining = executedQuantity;
        const fills = rng.int(1, 3);
        for (let f = 0; f < fills && remaining > 0; f++) {
          const isLast = f === fills - 1;
          const fillQty = isLast ? remaining : Math.max(1, Math.round((remaining * rng.decimal(0.3, 0.7)) / 10) * 10);
          const fillPrice = Math.max(0.01, Math.round((price + security.price * rng.decimal(-0.002, 0.002, 4)) * 100) / 100);
          executions.push({
            executionId: executionId++,
            orderId,
            lastShares: fillQty,
            price: fillPrice,
            executedAtUtc: new Date(orderTime.getTime() + rng.int(200, 60000)).toISOString()
          });
          remaining -= fillQty;
        }
      }

      const expiryTerm = rng.pick(orderExpiryTerms);
      const expiryDate = new Date(orderTime);
      if (expiryTerm === 'GTC') expiryDate.setUTCDate(expiryDate.getUTCDate() + 90);
      else if (expiryTerm === 'GTD') expiryDate.setUTCDate(expiryDate.getUTCDate() + rng.int(2, 10));
      else expiryDate.setUTCHours(23, 59, 59, 0);

      orders.push({
        orderId,
        orderSideId: side.orderSideId,
        orderType: side.nameE,
        hubId: broker.b2bHubId,
        hubName: hubName(broker.b2bHubId),
        b2bBrokerId: broker.b2bBrokerId,
        b2bBroker: broker.code,
        account: account.value,
        clientName: account.clientName,
        clientId: account.clientId,
        marketId: security.marketId,
        market: marketCodeFor(security.marketId),
        securityId: security.securityId,
        stock: security.exchangeSymbol,
        quantity,
        price,
        executedQuantity,
        orderStatusId,
        orderStatus: orderStatuses.find((s) => s.orderStatusId === orderStatusId)!.nameE,
        fixStatusId,
        fixStatus: fixStatuses.find((s) => s.fixStatusId === fixStatusId)!.nameE,
        orderExpiryTerm: expiryTerm,
        expiryDate: expiryDate.toISOString(),
        executionTerm: rng.pick(executionTerms),
        ib: broker.accountsBrokerId,
        orderTime: orderTime.toISOString(),
        bloombergCode: security.bloomberg,
        reutersId: security.ric,
        currencyCode: security.currencyCode,
        rejectReason: orderStatusId === 5 ? rng.pick(REJECT_REASONS) : null
      });

      orderId++;
    }
  }

  return { orders, executions };
}

function marketCodeFor(marketId: number): string {
  const map: Record<number, string> = { 1: 'EGX', 2: 'GDR', 3: 'ADX', 4: 'DFM', 7: 'KWT', 9: 'NASDAQ', 10: 'OMAN', 11: 'QSE', 14: 'KSA', 18: 'Nile' };
  return map[marketId] ?? String(marketId);
}

const built = buildOrdersAndExecutions();
export const orders: Order[] = built.orders;
export const executions: Execution[] = built.executions;

export function executionsForOrder(orderId: number): Execution[] {
  return executions.filter((e) => e.orderId === orderId);
}

export function brokerLabelForOrder(order: Order): string {
  return normalizeBrokerLabel(order.b2bBroker);
}
