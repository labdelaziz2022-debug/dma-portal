/**
 * Dev-only auth: no real login. `/api/auth/dev-login` re-issues a signed
 * mock session token for one of the four seeded users; `/api/auth/me`
 * re-resolves the current token. This is the role switcher described in
 * SPEC.md's "Roles" section.
 */
import { Router } from 'express';
import { badRequest, unauthorized } from '../lib/errors';
import { issueToken } from '../middleware/auth';
import { findUserById, findUserByEmail, users } from '../mockData/users';
import { describeScope, requireAuthenticatedUser } from '../lib/entitlements';

export const authRouter = Router();

// Shape matches client's SessionUser exactly (client/src/api/types.ts):
// { id, email, role, desks, canRevealNin }. displayName/full entitlements are kept in a
// non-breaking extra field for API callers that want them, but the client destructures the
// top-level fields directly, so those must be present exactly as named.
function publicUser(user: ReturnType<typeof findUserById>) {
  if (!user) return null;
  return {
    id: user.userId,
    email: user.email,
    role: user.role,
    desks: user.entitlements.desks,
    canRevealNin: user.entitlements.canRevealNin,
    displayName: user.displayName
  };
}

authRouter.get('/users', (_req, res) => {
  res.json({ users: users.map(publicUser) });
});

authRouter.post('/dev-login', (req, res, next) => {
  try {
    const { userId, email } = req.body ?? {};
    const user = userId ? findUserById(String(userId)) : email ? findUserByEmail(String(email)) : undefined;
    if (!user) {
      throw badRequest('Provide a valid userId (or email) from the seeded demo users — see GET /api/auth/users.');
    }
    const token = issueToken(user.userId);
    res.json({
      token,
      user: publicUser(user),
      appliedScope: describeScope(user)
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json({
      user: publicUser(user),
      appliedScope: describeScope(user)
    });
  } catch (err) {
    next(err instanceof Error ? err : unauthorized('Not authenticated.'));
  }
});
