/**
 * Access control — role-to-screen permission matrix and B2Broker
 * groups/client lists. Configured production storage commits changes to the
 * private data volume before publishing them to the permission checks.
 */
import { Role } from './users';
import {JsonFileStore} from '../lib/jsonFile';
import {privateDataFile} from '../lib/jsonBackup';
import {existsSync,readFileSync} from 'node:fs';

// Screen key literals match client's ScreenKey exactly (frontend/src/api/types.ts) — including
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

// Stable references used by permission checks; persisted state is loaded below.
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

interface AccessState {version:1;matrix:RoleMatrix;groups:ClientListGroup[]}
function parseAccessState(raw:unknown):AccessState {
 const state=raw as AccessState;
 if(!state||state.version!==1||!state.matrix||Object.keys(state.matrix).length!==3||!Array.isArray(state.groups)||state.groups.length>1000)throw Error('Invalid persisted access-control state.');
 for(const role of ['admin','et_member','brokerage_support'] as Role[]){if(!state.matrix[role]||Object.keys(state.matrix[role]).length!==SCREEN_KEYS.length||SCREEN_KEYS.some(screen=>typeof state.matrix[role][screen]!=='boolean'))throw Error('Invalid persisted role permissions.');}
 if(state.matrix.admin['access-control']!==true||new Set(state.groups.map(group=>group.id)).size!==state.groups.length||state.groups.some(group=>!group||typeof group.id!=='string'||!group.id||group.id.length>200||typeof group.name!=='string'||!group.name.trim()||group.name.length>200||!['buy','sell'].includes(group.side)||!['IB','IB+FM'].includes(group.groupingKey)||!Array.isArray(group.rawCodes)||group.rawCodes.length>500||group.rawCodes.some(code=>typeof code!=='string'||code.length>256)))throw Error('Invalid persisted broker groups.');
 return state;
}
const accessFile=process.env.ACCESS_CONTROL_STATE_FILE||(process.env.PORTAL_DATA_DIR?privateDataFile(undefined,'access-control.json'):undefined);
// Never recover empty permission state into broader compiled defaults.
if(accessFile&&existsSync(accessFile)){const bytes=readFileSync(accessFile);if(bytes[0]===255||bytes[0]===254||/^[\u0000\s]*$/.test(bytes.toString('utf8')))throw Error('Invalid/empty access-control state; restore a verified UTF-8 backup before starting.');}
const accessStore=accessFile?new JsonFileStore<AccessState>(accessFile,()=>({version:1,matrix:structuredClone(roleMatrixState),groups:structuredClone(clientListGroupsState)}),parseAccessState):null;
function publishAccess(state:AccessState){for(const role of Object.keys(state.matrix) as Role[])Object.assign(roleMatrixState[role],state.matrix[role]);clientListGroupsState.splice(0,clientListGroupsState.length,...state.groups);}
if(accessStore)publishAccess(accessStore.read(state=>state));
export async function changeAccessControl<T>(mutate:(state:AccessState)=>T):Promise<T>{
 if(accessStore){const result=await accessStore.update(mutate);publishAccess(accessStore.read(state=>state));return result;}
 const draft={version:1 as const,matrix:structuredClone(roleMatrixState),groups:structuredClone(clientListGroupsState)};
 const result=mutate(draft);publishAccess(parseAccessState(draft));return result;
}
