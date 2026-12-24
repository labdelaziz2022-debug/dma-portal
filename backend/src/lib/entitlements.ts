/**
 * Shared business-rule enforcement module. Every screen handler must call
 * through this file rather than reimplementing rules inline (SPEC.md
 * "Business rules"). Two independent checks compose here:
 *
 *  1. Screen permission — role -> screen boolean matrix (access-control).
 *  2. Data entitlement / scope — desk flags, Saudi IB12 wall, NIN masking.
 *
 * A user can have screen access and still receive zero/filtered rows
 * because of (2); the two are never conflated.
 */
import { Request } from 'express';
import { forbidden, unauthorized } from './errors';
import { User } from '../mockData/users';
import { roleMatrixState, ScreenKey } from '../mockData/accessControl';
import { SAUDI_INTERNATIONAL_BROKER_ID, KSA_MARKET_ID } from '../mockData/reference';
import { maskNin as maskNinValue } from '../mockData/clients';

export interface AuditLogEntry {
  userId: string;
  email: string;
  action: 'reveal_nin';
  screen: string;
  timestampUtc: string;
}

/** In-memory audit log — append-only, never persisted. Unmasked NIN values are never written here or to console logs. */
export const auditLog: AuditLogEntry[] = [];

// ---- Request -> authenticated user resolution (see routes/auth.ts for token issuance) ----
declare module 'express-serve-static-core' {
  interface Request {
    dmaUser?: User;
  }
}

export function requireAuthenticatedUser(req: Request): User {
  if (!req.dmaUser) {
    throw unauthorized('Missing or invalid session token. Call POST /api/auth/dev-login first.');
  }
  return req.dmaUser;
}

// ---- 1. Screen permission ----
export function hasScreenAccess(user: User, screen: ScreenKey): boolean {
  if(user.access)return user.access.screens.includes(screen);
  return user.isSuperAdmin === true || roleMatrixState[user.role]?.[screen] === true;
}

export function requireScreenAccess(user: User, screen: ScreenKey): void {
  if (!hasScreenAccess(user, screen)) {
    throw forbidden(`Role '${user.role}' does not have access to the '${screen}' screen.`);
  }
}

// ---- 2. Saudi IB12 wall ----
/**
 * Saudi local GCC flow under International Broker 12 is visible ONLY to
 * users whose entitlement profile includes the Saudi desk. Everyone else:
 * rows with AccountsBrokerID === 12 AND MarketID === 14 (KSA) are removed
 * server-side — never merely hidden client-side.
 */
export function canSeeSaudiIb12(user: User): boolean {
  return user.access ? user.access.allMarkets || user.access.markets.includes(14) : user.entitlements.desks.includes('saudi');
}

export function isSaudiIb12Row(accountsBrokerId: number | null | undefined, marketId: number | null | undefined): boolean {
  return accountsBrokerId === SAUDI_INTERNATIONAL_BROKER_ID && marketId === KSA_MARKET_ID;
}

/**
 * Filters an array of rows, applying the Saudi IB12 wall. Pass extractors
 * so this stays reusable across orders/analysis/securities/NIN-report
 * shapes without each route reimplementing the predicate.
 */
export function applySaudiWall<T>(
  rows: T[],
  user: User,
  getAccountsBrokerId: (row: T) => number | null | undefined,
  getMarketId: (row: T) => number | null | undefined
): T[] {
  if (canSeeSaudiIb12(user)) return rows;
  return rows.filter((row) => !isSaudiIb12Row(getAccountsBrokerId(row), getMarketId(row)));
}

// ---- Data scope descriptor returned to clients as `appliedScope` ----
export interface AppliedScope {
  role: string;
  desks: string[];
  saudiIb12Visible: boolean;
  canRevealNin: boolean;
  // Index signature so `{ ...describeScope(user), extraFilterEcho }` object literals built by
  // route handlers stay assignable to the envelope's `appliedScope: Record<string, unknown>`.
  [key: string]: unknown;
}

export function describeScope(user: User): AppliedScope {
  return {
    role: user.role,
    desks: user.entitlements.desks,
    saudiIb12Visible: canSeeSaudiIb12(user),
    canRevealNin: user.entitlements.canRevealNin
  };
}

// ---- NIN masking ----
export interface NinResolution {
  value: string;
  masked: boolean;
}

/**
 * Full NIN is PII: masked by default ("xxxxx" + last 3 chars). Reveal
 * requires `canRevealNin`; if the caller lacks it, the reveal request is
 * silently ignored (masked value returned) and the caller should push a
 * warning string onto the response's `warnings` array. Every successful
 * reveal is appended to `auditLog`.
 */
export function resolveNin(rawNin: string, user: User, revealRequested: boolean, screen: string): NinResolution {
  if (revealRequested && user.entitlements.canRevealNin) {
    auditLog.push({
      userId: user.userId,
      email: user.email,
      action: 'reveal_nin',
      screen,
      timestampUtc: new Date().toISOString()
    });
    if(process.env.NODE_ENV==='production')console.info(JSON.stringify({event:'pii_disclosure',userId:user.userId,action:'reveal_nin',screen,timestampUtc:auditLog[auditLog.length-1].timestampUtc}));
    return { value: rawNin, masked: false };
  }
  return { value: maskNinValue(rawNin), masked: true };
}

/** Report disclosure is one audit event, not one duplicate event per identifier.
 * Permissions are still checked for every value; the event never contains PII. */
export function reportNinResolver(user: User, revealRequested: boolean, screen: string): (raw: string) => NinResolution {
  let audited = false;
  return raw => {
    if (!revealRequested || !user.entitlements.canRevealNin) return { value: maskNinValue(raw), masked: true };
    if (!audited) {
      const result = resolveNin(raw, user, true, screen);
      audited = true;
      return result;
    }
    return { value: raw, masked: false };
  };
}
