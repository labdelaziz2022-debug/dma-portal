/** Demo sessions only. SQL authentication remains the API host's Windows identity.
 * A real identity provider is required before exposing this portal to a network. */
import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { findUserById } from '../mockData/users';
const configuredSecret = process.env.SESSION_SIGNING_SECRET?.trim();
if (configuredSecret && configuredSecret.length < 32) throw new Error('SESSION_SIGNING_SECRET must contain at least 32 characters.');
const signingSecret = configuredSecret ?? crypto.randomBytes(32).toString('hex');
const rawTtl = Number(process.env.SESSION_TTL_MS ?? 12 * 60 * 60 * 1000);
const sessionTtl = Number.isSafeInteger(rawTtl) && rawTtl > 0 ? rawTtl : 12 * 60 * 60 * 1000;
interface TokenPayload { userId: string; issuedAtUtc: string }
export function assertDemoAuthConfiguration(): void {
  if (process.env.NODE_ENV === 'production' && (process.env.ALLOW_DEMO_AUTH !== 'true' || !configuredSecret)) {
    throw new Error('Production startup requires real authentication. For an isolated demo only, explicitly configure ALLOW_DEMO_AUTH=true and SESSION_SIGNING_SECRET.');
  }
}
function sign(payload: string): string { return crypto.createHmac('sha256', signingSecret).update(payload).digest('hex'); }
export function issueToken(userId: string): string {
  const payload: TokenPayload = { userId, issuedAtUtc: new Date().toISOString() };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${sign(encoded)}`;
}
export function verifyToken(token: string): TokenPayload | null {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!/^[a-f0-9]{64}$/.test(signature) || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(encoded), 'hex'))) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    const candidate = payload as Partial<TokenPayload>;
    if (typeof candidate.userId !== 'string' || !candidate.userId || candidate.userId.length > 128 || typeof candidate.issuedAtUtc !== 'string') return null;
    const age = Date.now() - Date.parse(candidate.issuedAtUtc);
    if (!Number.isFinite(age) || age < -60_000 || age > sessionTtl) return null;
    return candidate as TokenPayload;
  } catch { return null; }
}
export function attachUser(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (header?.startsWith('Bearer ')) {
    const payload = verifyToken(header.slice(7).trim());
    if (payload) { const user = findUserById(payload.userId); if (user) req.dmaUser = user; }
  }
  next();
}
