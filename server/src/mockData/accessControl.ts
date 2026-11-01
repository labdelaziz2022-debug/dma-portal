/**
 * Access control — role-to-screen permission matrix and B2Broker
 * groups/client lists. Admin-only, in-memory writes only (never persisted
 * to "SQL" — this is the one screen that's inherently config, per the
 * product brief).
 */
import { Role } from './users';

// Screen key literals match client's ScreenKey exactly (client/src/api/types.ts) — including
// the kebab-case 'business-logic'/'access-control' spellings. Getting this wrong breaks the
// Access control screen two ways: the matrix payload's keys wouldn't match what the client reads
// (those two columns would render blank), and a PUT echoing the client's kebab-case keys back
// would be rejected as "unknown screen" by the SCREEN_KEYS check below.
export type ScreenKey =
  | 'overview'
  | 'orders'
  | 'analysis'
  | 'broker-client-analysis'
  | 'atdl-analysis'
  | 'performance'
  | 'monitoring'
  | 'service-monitoring'
  | 'service-management'
  | 'tasks'
  | 'investigation'
  | 'codes'
  | 'fix-parser'
  | 'router'
  | 'b2broker'
  | 'local-brokers'
  | 'securities'
  | 'business-logic'
  | 'access-control';

export const SCREEN_KEYS: ScreenKey[] = [
  'overview',
  'orders',
  'analysis',
  'broker-client-analysis',
  'atdl-analysis',
  'performance',
  'monitoring',
  'service-monitoring',
  'service-management',
  'tasks',
  'investigation',
  'codes',
  'fix-parser',
  'router',
  'b2broker',
  'local-brokers',
  'securities',
  'business-logic',
  'access-control'
];

export type RoleMatrix = Record<Role, Record<ScreenKey, boolean>>;

/** Default matrix mirrors SPEC.md "Roles" exactly. */
export function defaultRoleMatrix(): RoleMatrix {
  return {
    admin: {
      overview: true,
      orders: true,
      analysis: true,
      'broker-client-analysis': true,
      'atdl-analysis': true,
      performance: true,
      monitoring: true,
      'service-monitoring': true,
      'service-management': true,
      tasks: true,
      investigation: true,
      codes: true,
      'fix-parser': true,
      router: true,
      b2broker: true,
      'local-brokers': true,
      securities: true,
      'business-logic': true,
      'access-control': true
    },
    et_member: {
      overview: true,
      orders: true,
      analysis: true,
      'broker-client-analysis': true,
      'atdl-analysis': true,
      performance: true,
      monitoring: true,
      'service-monitoring': true,
      'service-management': false,
      tasks: true,
      investigation: true,
      codes: false,
      'fix-parser': true,
      router: true,
      b2broker: false,
      'local-brokers': true,
      securities: true,
      'business-logic': true,
      'access-control': false
    },
    brokerage_support: {
      overview: true,
      orders: false,
      analysis: true,
      'broker-client-analysis': true,
      'atdl-analysis': true,
      performance: true,
      monitoring: true,
      'service-monitoring': true,
      'service-management': false,
      tasks: true,
      investigation: true,
      codes: false,
      'fix-parser': true,
      router: true,
      b2broker: true,
      'local-brokers': true,
      securities: true,
      'business-logic': true,
      'access-control': false
    }
  };
}

// Mutable in-memory state (reset on server restart).
export const roleMatrixState: RoleMatrix = defaultRoleMatrix();

export interface ClientListGroup {
  automatic?: boolean;
  id: string;
  name: string;
  side: 'buy' | 'sell';
  groupingKey: 'IB' | 'IB+FM';
  rawCodes: string[];
}

export const clientListGroupsState: ClientListGroup[] = [
  { id: 'clg-1', name: 'JPMO Sell-Side Coverage', side: 'sell', groupingKey: 'IB', rawCodes: ['JPMO1EG', 'JPMO2AE', 'JPMOKSA1'] },
  { id: 'clg-2', name: 'Morgan Stanley Buy-Side Desk', side: 'buy', groupingKey: 'IB+FM', rawCodes: ['MS1EG', 'MSGLOBAL01', 'MSKSA01'] },
  { id: 'clg-3', name: 'BNP Paribas Coverage', side: 'sell', groupingKey: 'IB', rawCodes: ['BNPEG1', 'BNPKSA1'] },
  { id: 'clg-4', name: 'Saudi NCB Local Flow', side: 'sell', groupingKey: 'IB', rawCodes: ['SAUDINCB1', 'SAUDINCB2', 'ALRAJHIDMA1'] },
  { id: 'clg-5', name: 'Brokerage Internal Desk', side: 'sell', groupingKey: 'IB', rawCodes: ['EFGDMAOUT1', 'EFGDMAOUT2'] }
];
