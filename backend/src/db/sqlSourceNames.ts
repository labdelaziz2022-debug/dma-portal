import { AppError, badRequest } from '../lib/errors';

const routerDefaults = {
  RorIn: 'OrderRouter_RorIn',
  BlpIn: 'OrderRouter_BlpIn',
  FdsIn: 'OrderRouter_FdsIn',
} as const;

export type RoutingRouter = keyof typeof routerDefaults;

const sqlIdentifier = /^[A-Za-z0-9_-]{1,128}$/;

function quoteIdentifier(value: string, setting: string): string {
  if (!sqlIdentifier.test(value)) {
    throw new AppError(503, `Invalid SQL identifier for ${setting}.`);
  }
  return `[${value}]`;
}

export function routerDatabase(router: unknown): string {
  if (typeof router !== 'string' || !Object.hasOwn(routerDefaults, router)) {
    throw badRequest('Choose RorIn, BlpIn or FdsIn.');
  }
  const setting = `SQL_DATABASE_ROUTER_${router.toUpperCase()}`;
  return quoteIdentifier(process.env[setting]?.trim() || routerDefaults[router as RoutingRouter], setting);
}

export function brokerageView(setting: string, defaultView: string): string {
  const override = process.env[setting]?.trim();
  if (!override) {
    const server = quoteIdentifier(process.env.SQL_BROKERAGE_LINKED_SERVER?.trim() || 'EGY-BROKDBN3', 'SQL_BROKERAGE_LINKED_SERVER');
    const database = quoteIdentifier(process.env.SQL_BROKERAGE_DATABASE?.trim() || 'Brok-H', 'SQL_BROKERAGE_DATABASE');
    return `${server}.${database}.[dbo].[${defaultView}]`;
  }

  const parts = override.split('.').map(part => part.startsWith('[') && part.endsWith(']') ? part.slice(1, -1) : part);
  if (parts.length < 2 || parts.length > 4 || parts.some(part => !sqlIdentifier.test(part))) {
    throw new AppError(503, `${setting} must be a two-, three- or four-part SQL view name.`);
  }
  return parts.map(part => `[${part}]`).join('.');
}
