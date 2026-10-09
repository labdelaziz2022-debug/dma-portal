import { badRequest } from './errors';
import { RoleMatrix, SCREEN_KEYS, ScreenKey } from '../mockData/accessControl';
import { Role } from '../mockData/users';
const ROLES: Role[] = ['admin', 'et_member', 'brokerage_support'];
/** Validate a complete patch before mutating shared permission state. */
export function roleMatrixPatch(raw: unknown): Partial<RoleMatrix> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw badRequest('Request body must be a role -> screen -> boolean matrix.');
  const patch: Partial<RoleMatrix> = {};
  for (const [name, rawScreens] of Object.entries(raw)) {
    if (!ROLES.includes(name as Role)) throw badRequest(`Unknown role '${name}'.`);
    if (!rawScreens || typeof rawScreens !== 'object' || Array.isArray(rawScreens)) throw badRequest(`Screen permissions for ${name} must be an object.`);
    const screens: Partial<Record<ScreenKey, boolean>> = {};
    for (const [screen, value] of Object.entries(rawScreens)) {
      if (!SCREEN_KEYS.includes(screen as ScreenKey)) throw badRequest(`Unknown screen '${screen}'.`);
      if (typeof value !== 'boolean') throw badRequest(`Value for ${name}.${screen} must be a boolean.`);
      screens[screen as ScreenKey] = value;
    }
    patch[name as Role] = screens as RoleMatrix[Role];
  }
  return patch;
}
