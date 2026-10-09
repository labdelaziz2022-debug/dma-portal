/**
 * Inbound router messages + routing mappings.
 *
 * Mappings mirror result set 6 of `01-b2broker-workspace.sql` (BlpIn/FdsIn/
 * RorIn `RoutingConfigurations`, joined to `dma.B2BBrokers` and
 * `dma.MarketCodes` for match validation). Messages are a lighter mock
 * (`Inbound router` screen's "recent messages" list) — no equivalent SQL
 * file was supplied for that table, so shape mirrors the SPEC.md field
 * list exactly.
 */
import { Rng } from '../lib/rng';
import { b2brokers } from './b2brokers';
import { markets, marketCodeTypes } from './reference';
import { securities } from './securities';

export type RouterName = 'BlpIn' | 'FdsIn' | 'RorIn';
export const ROUTERS: RouterName[] = ['BlpIn', 'FdsIn', 'RorIn'];

export interface RouterMapping {
  router: RouterName;
  b2bBrokerCode: string;
  b2bBrokerId: number;
  marketCode: string;
  marketId: number;
  marketCodeType: string;
  securityCode: string;
  handleInstruction: 'DMA' | 'Care';
  accountCode: string;
  targetSystem: string;
  marketCodeValidationWithB2BBroker: 'valid' | 'mismatch';
}

const targetSystems = ['SSnC BlpIn', 'SSnC FdsIn', 'SSnC RorIn', 'Brokerage System', 'DMA System', 'Care System'];

function buildMappings(): RouterMapping[] {
  const rng = new Rng(20260404);
  const mappings: RouterMapping[] = [];
  for (const broker of b2brokers) {
    const marketCodeType = marketCodeTypes.find((mct) => mct.marketCodeTypeId === broker.marketCodeTypeId)!;
    const marketsForBroker = rng.int(1, 3);
    const chosenMarkets = new Set<number>();
    while (chosenMarkets.size < marketsForBroker) chosenMarkets.add(rng.pick(markets).marketId);

    for (const marketId of chosenMarkets) {
      const market = markets.find((m) => m.marketId === marketId)!;
      const secForMarket = securities.filter((s) => s.marketId === marketId);
      const securitiesForMapping = Math.min(2, secForMarket.length);
      for (let i = 0; i < securitiesForMapping; i++) {
        const security = rng.pick(secForMarket);
        const router = rng.pick(ROUTERS);
        const matched = rng.bool(0.85);
        mappings.push({
          router,
          b2bBrokerCode: broker.code,
          b2bBrokerId: broker.b2bBrokerId,
          marketCode: market.code,
          marketId,
          marketCodeType: marketCodeType.name,
          securityCode: security.exchangeSymbol,
          handleInstruction: rng.bool(0.7) ? 'DMA' : 'Care',
          accountCode: `ACC-${broker.accountsBrokerId}-${rng.int(100, 999)}`,
          targetSystem: matched ? rng.pick(targetSystems) : rng.pick(targetSystems),
          marketCodeValidationWithB2BBroker: matched ? 'valid' : 'mismatch'
        });
      }
    }
  }
  return mappings;
}

export const routerMappings: RouterMapping[] = buildMappings();

export interface RouterMessage {
  messageId: string;
  source: RouterName;
  messageType: string;
  b2bBroker: string;
  routeStatus: 'Routed' | 'Rejected' | 'Pending' | 'Failed';
  latencyMs: number;
  receivedAtUtc: string;
}

const messageTypes = ['NewOrderSingle', 'OrderCancelRequest', 'OrderCancelReplaceRequest', 'ExecutionReport', 'OrderStatusRequest'];

function buildMessages(): RouterMessage[] {
  const rng = new Rng(20260505);
  const now = new Date('2026-09-02T14:00:00.000Z');
  const messages: RouterMessage[] = [];
  for (let i = 0; i < 250; i++) {
    const broker = rng.pick(b2brokers);
    const status = rng.weightedPick([
      { value: 'Routed' as const, weight: 78 },
      { value: 'Pending' as const, weight: 8 },
      { value: 'Rejected' as const, weight: 9 },
      { value: 'Failed' as const, weight: 5 }
    ]);
    messages.push({
      messageId: `MSG-${900000 + i}`,
      source: rng.pick(ROUTERS),
      messageType: rng.pick(messageTypes),
      b2bBroker: broker.code,
      routeStatus: status,
      latencyMs: rng.int(4, 1800),
      receivedAtUtc: new Date(now.getTime() - rng.int(0, 6 * 60 * 60 * 1000)).toISOString()
    });
  }
  return messages.sort((a, b) => (a.receivedAtUtc < b.receivedAtUtc ? 1 : -1));
}

export const routerMessages: RouterMessage[] = buildMessages();
