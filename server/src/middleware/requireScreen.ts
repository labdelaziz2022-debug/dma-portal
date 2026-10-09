/**
 * Express middleware factory: checks screen permission BEFORE any query
 * executes (SPEC.md "Screen permission is checked in Express middleware
 * BEFORE any query executes"). Data entitlement/scope is enforced
 * separately, inside each handler, via `lib/entitlements.ts`.
 */
import { NextFunction, Request, Response } from 'express';
import { requireAuthenticatedUser, requireScreenAccess } from '../lib/entitlements';
import { ScreenKey } from '../mockData/accessControl';

export function requireScreen(screen: ScreenKey) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const user = requireAuthenticatedUser(req);
      requireScreenAccess(user, screen);
      next();
    } catch (err) {
      next(err);
    }
  };
}
