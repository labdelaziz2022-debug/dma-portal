/** Demo sessions only. SQL authentication remains the API host's Windows identity.
 * A real identity provider is required before exposing this portal to a network. */
import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { findUserById, type User } from '../mockData/users';
const configuredSecret = process.env.SESSION_SIGNING_SECRET?.trim();
if (configuredSecret && configuredSecret.length < 32) throw new Error('SESSION_SIGNING_SECRET must contain at least 32 characters.');
const signingSecret = configuredSecret ?? crypto.randomBytes(32).toString('hex');
const rawTtl = Number(process.env.SESSION_TTL_MS ?? 12 * 60 * 60 * 1000);
const sessionTtl = Number.isSafeInteger(rawTtl) && rawTtl > 0 ? rawTtl : 12 * 60 * 60 * 1000;
interface TokenPayload { userId: string; issuedAtUtc: string }
export function assertDemoAuthConfiguration(): void {
  if(process.env.NODE_ENV==='production'&&process.env.GATEWAY_SIGNING_SECRET?.trim()){
    if(process.env.GATEWAY_SIGNING_SECRET.trim().length<32||!configuredSecret)throw new Error('Production gateway requires strong signing secrets.');
    if(process.env.ALLOW_DEMO_AUTH==='true')throw new Error('Production gateway must disable demo authentication.');
    return;
  }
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
// Accepted only from the private ASP.NET gateway using a separate server-only secret.
export function verifyGatewayToken(token: string): User | null {
  const secret=process.env.GATEWAY_SIGNING_SECRET;
  if (!secret || secret.length<32 || !token.startsWith('gateway_') || token.length>4096) return null;
  const parts=token.slice(8).split('.'); if(parts.length!==2 || !/^[a-f0-9]{64}$/.test(parts[1]) || !/^[A-Za-z0-9_-]+$/.test(parts[0])) return null;
  const expected=crypto.createHmac('sha256',secret).update('gateway:'+parts[0]).digest();
  if(!crypto.timingSafeEqual(expected,Buffer.from(parts[1],'hex')))return null;
  try {
    const p=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    const age=Date.now()-Date.parse(p.issuedAtUtc);
    if((p.reminderTarget!=null && (typeof p.reminderTarget!=='string'||p.reminderTarget.length>128)) || p.aud!=='dma-legacy' || !Number.isFinite(age) || age < -5000 || age > 60000 || typeof p.userId!=='string' || p.userId.length>128 || typeof p.email!=='string' || typeof p.displayName!=='string' || !['admin','et_member','brokerage_support'].includes(p.role) || !Array.isArray(p.desks) || p.desks.length>3 || p.desks.some((d:unknown)=>!['egypt','saudi','gcc'].includes(String(d))) || typeof p.canRevealNin!=='boolean' || typeof p.isSuperAdmin!=='boolean' || (p.isSuperAdmin && (p.role!=='admin'||p.userId!=='local-superadmin')))return null;
    return {access:p.access,managedIdentity:true,approvedReminderTarget:p.reminderTarget??undefined,userId:p.userId,email:p.email,displayName:p.displayName,role:p.role,isSuperAdmin:p.isSuperAdmin,entitlements:{desks:p.desks,canRevealNin:p.canRevealNin,scope:'full'}};
  } catch {return null;}
}
export function attachUser(req: Request, _res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (header?.startsWith('Bearer ')) {
    const token=header.slice(7).trim();
    const gateway=verifyGatewayToken(token);
    if(gateway){req.dmaUser=gateway;next();return;}
    const payload = verifyToken(token);
    if (payload) { const user = findUserById(payload.userId); if (user) req.dmaUser = user; }
  }
  next();
}
