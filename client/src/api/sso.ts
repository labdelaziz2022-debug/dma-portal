import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { apiRequest, setStoredToken } from './client';
import type { SessionUser } from './types';
type AuthConfiguration = { mode: 'demo' | 'oidc'; authority?: string; clientId?: string; scopes?: string };
let manager: UserManager | null = null;
let initialization: Promise<{ mode: 'demo' | 'oidc'; user: SessionUser | null; token: string | null }> | null = null;
export function initializeAuthentication() {
  initialization ??= (async () => {
    const config = await apiRequest<AuthConfiguration>('/api/auth/config');
    if (config.mode === 'demo') return { mode: 'demo' as const, user: null, token: null };
    if (!config.authority || !config.clientId) throw new Error('Company sign-in is not configured.');
    manager = new UserManager({ authority: config.authority, client_id: config.clientId,
      redirect_uri: `${window.location.origin}/auth/callback`, post_logout_redirect_uri: window.location.origin,
      response_type: 'code', scope: config.scopes ?? 'openid profile email', automaticSilentRenew: true,
      userStore: new WebStorageStateStore({ store: window.sessionStorage }) });
    manager.events.addUserLoaded(user => setStoredToken(user.access_token));
    manager.events.addAccessTokenExpired(() => { setStoredToken(null); window.dispatchEvent(new Event('dma-portal.session-expired')); });
    const callback = window.location.pathname === '/auth/callback';
    const account = callback ? await manager.signinRedirectCallback() : await manager.getUser();
    if (callback) window.history.replaceState({}, '', '/');
    if (!account || account.expired) { setStoredToken(null); return { mode: 'oidc' as const, user: null, token: null }; }
    setStoredToken(account.access_token);
    const response = await apiRequest<{user: SessionUser}>('/api/auth/me');
    return { mode: 'oidc' as const, user: response.user, token: account.access_token };
  })();
  return initialization;
}
export async function signInCompany() { await initializeAuthentication(); if (!manager) throw new Error('Company sign-in is unavailable.'); await manager.signinRedirect(); }
export async function signOutCompany() { setStoredToken(null); await manager?.signoutRedirect(); }
