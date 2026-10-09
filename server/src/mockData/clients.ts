/**
 * Clients (`BS.dbo.Clients`) and account codes
 * (`dma.AccountCodes`) — the booking-entity layer beneath client identity.
 *
 * Egypt account identity = NIN + Trading Code + Counterparty.
 * Saudi trading identity = CPA, not NIN — one NIN maps to many CPAs, so
 * several Saudi "clients" below intentionally share the same `ninRoot`
 * while each carries its own unique `cpa`.
 */
import { Rng } from '../lib/rng';

export type ClientCountry = 'Egypt' | 'Saudi' | 'GCC';

export interface Client {
  clientId: number;
  nameE: string;
  country: ClientCountry;
  nin: string | null; // Egypt investor NIN, or the shared NIN root for a Saudi CPA family
  cpa: string | null; // Saudi trading identity
  tradingCode: string | null;
  counterparty: string | null;
}

const ACCOUNT_CODE_TYPE = { NIN: 1, CPA: 2, TRADING_CODE: 3, CUSTODY: 4 } as const;
export { ACCOUNT_CODE_TYPE };

function buildClients(): { clients: Client[]; accountCodes: AccountCode[] } {
  const rng = new Rng(20260202);
  const clients: Client[] = [];
  const accountCodes: AccountCode[] = [];
  let clientId = 500000;
  let accountCodeId = 900000;

  const egyptNames = [
    'Nile Capital Partners', 'Cairo Asset Management', 'Delta Investment Group', 'Pharos Holding Clients',
    'Beltone Retail Desk', 'Pioneer Family Office', 'Sphinx Wealth Trust', 'Alexandria Trading Co',
    'Heliopolis Investors', 'Zamalek Capital', 'Maadi Fund Clients', 'Giza Portfolio Holdings',
    'Suez Canal Investors', 'Rosetta Asset Partners', 'Luxor Family Office'
  ];
  for (const name of egyptNames) {
    clientId += 1;
    const nin = String(rng.int(10000000000000, 29999999999999));
    const tradingCode = `TC${rng.int(10000, 99999)}`;
    const counterparty = `CP${rng.int(100, 999)}`;
    clients.push({ clientId, nameE: name, country: 'Egypt', nin, cpa: null, tradingCode, counterparty });
    accountCodes.push({ accountCodeId: accountCodeId++, accountId: clientId, value: nin, accountCodeTypeId: ACCOUNT_CODE_TYPE.NIN });
    accountCodes.push({ accountCodeId: accountCodeId++, accountId: clientId, value: tradingCode, accountCodeTypeId: ACCOUNT_CODE_TYPE.TRADING_CODE });
  }

  // Saudi: a handful of NIN roots, each fanning out into 1-3 CPAs (distinct clients/trading identities).
  const saudiFamilies = [
    { root: 'SAU-NIN-91001', names: ['Riyadh Family Office A', 'Riyadh Family Office B'] },
    { root: 'SAU-NIN-91002', names: ['Jeddah Capital Desk'] },
    { root: 'SAU-NIN-91003', names: ['Dammam Investors Pool', 'Dammam Investors Pool (Sub 2)', 'Dammam Investors Pool (Sub 3)'] },
    { root: 'SAU-NIN-91004', names: ['Al Khobar Trading Clients'] }
  ];
  for (const family of saudiFamilies) {
    for (const name of family.names) {
      clientId += 1;
      const cpa = `CPA-${rng.int(100000, 999999)}`;
      clients.push({ clientId, nameE: name, country: 'Saudi', nin: family.root, cpa, tradingCode: null, counterparty: null });
      accountCodes.push({ accountCodeId: accountCodeId++, accountId: clientId, value: cpa, accountCodeTypeId: ACCOUNT_CODE_TYPE.CPA });
    }
  }

  return { clients, accountCodes };
}

export interface AccountCode {
  accountCodeId: number;
  accountId: number; // -> Client.clientId
  value: string; // RequestAccountCode as it appears on Orders
  accountCodeTypeId: number;
}

const built = buildClients();
export const clients: Client[] = built.clients;
export const accountCodes: AccountCode[] = built.accountCodes;

export function findClientByAccountCode(value: string): Client | undefined {
  const match = accountCodes.find((ac) => ac.value === value);
  if (!match) return undefined;
  return clients.find((c) => c.clientId === match.accountId);
}

export function maskNin(nin: string): string {
  if (nin.length <= 3) return 'xxxxx' + nin;
  return 'xxxxx' + nin.slice(-3);
}
