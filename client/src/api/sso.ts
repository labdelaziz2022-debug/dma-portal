import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { apiRequest, getStoredToken, setStoredToken } from './client';
import type { SessionUser } from './types';
type AuthConfiguration = { mode: 'demo' | 'oidc' | 'windows' | 'local' | 'ldap'; authority?: string; clientId?: string; scopes?: string };
let manager: UserManager | null = null;
let initialization: Promise<{ mode: 'demo' | 'oidc' | 'windows' | 'local' | 'ldap'; user: SessionUser | null; token: string | null }> | null = null;
export function initializeAuthentication() {
  initialization ??= (async () => {
    const config = await apiRequest<AuthConfiguration>('/api/auth/config');
    if(getStoredToken()?.startsWith('local_') || ((config.mode==='windows'||config.mode==='ldap')&&getStoredToken()?.startsWith('windows_'))) {
      try {const response=await apiRequest<{user:SessionUser}>('/api/auth/me');return {mode:config.mode,user:response.user,token:getStoredToken()};} catch {setStoredToken(null);}
    }
    if(config.mode==='ldap'){setStoredToken(null);return {mode:'ldap' as const,user:null,token:null};}
    if(config.mode==='local'){setStoredToken(null);return {mode:'local' as const,user:null,token:null};}
    if(config.mode==='windows'){setStoredToken(null);return {mode:'windows' as const,user:null,token:null};}
    if (config.mode === 'demo') {
      if(getStoredToken()) {try {const res=await apiRequest<{user:SessionUser}>('/api/auth/me');return {mode:'demo' as const,user:res.user,token:getStoredToken()};}catch{setStoredToken(null);}}
      return {mode:'demo' as const,user:null,token:null};
    }
    if (!config.authority || !config.clientId) return {mode:'oidc' as const,user:null,token:null};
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
    try {
      const response = await apiRequest<{user: SessionUser}>('/api/auth/me');
      return { mode: 'oidc' as const, user: response.user, token: account.access_token };
    } catch(error) {setStoredToken(null);await manager.removeUser();throw error;}
  })().catch(error=>{initialization=null;throw error;});
  return initialization;
}
export async function signInCompany() {
  const config=await apiRequest<AuthConfiguration>('/api/auth/config');
  if(config.mode==='ldap'){document.getElementById('ldap-login')?.scrollIntoView({behavior:'smooth'});return;}
  if(config.mode==='windows') {
    const session=await apiRequest<{token:string;user:SessionUser}>('/api/auth/windows-login',{method:'POST',body:{},windowsLogin:true});
    setStoredToken(session.token);window.location.assign('/');return;
  }
  if(getStoredToken()?.startsWith('local_')){setStoredToken(null);initialization=null;}
  await initializeAuthentication();if(!manager)throw new Error('Company sign-in is unavailable.');await manager.signinRedirect();
}
export async function signOutCompany() {
  if(getStoredToken()?.startsWith('local_')||getStoredToken()?.startsWith('windows_')){
    await apiRequest('/api/auth/logout',{method:'POST'});setStoredToken(null);window.location.assign('/');return;
  }
  setStoredToken(null);if(manager)await manager.signoutRedirect();else window.location.assign('/');
}
