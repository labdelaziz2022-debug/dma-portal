import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { initializeAuthentication, signInCompany, signOutCompany } from "../api/sso";
import { devLogin } from "../api/auth";
import { apiRequest, getStoredToken, setStoredToken } from "../api/client";
import type { SessionUser } from "../api/types";
import { queryKeys } from "../api/queryKeys";
import { fetchUserSettings } from "../api/screens/userSettings";
import { saveAutoRefreshConfigs } from "../lib/autoRefresh";

const USER_STORAGE_KEY = "dma-portal.user";

function readStoredUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

function writeStoredUser(user: SessionUser | null): void {
  try {
    if (user) localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

interface AuthContextValue {
  authMode: "loading" | "demo" | "oidc" | "windows" | "local" | "ldap";
  signIn: () => Promise<void>;
  signInWithCredentials: (username:string,password:string)=>Promise<void>;
  signInAdmin: (username:string,password:string)=>Promise<void>;
  signOut: () => Promise<void>;
  user: SessionUser | null;
  token: string | null;
  isSwitchingRole: boolean;
  switchError: string | null;
  switchRole: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [authMode, setAuthMode] = useState<"loading" | "demo" | "oidc" | "windows" | "local" | "ldap">("loading");
  const [user, setUser] = useState<SessionUser | null>(() => readStoredUser());
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void initializeAuthentication().then(result => {
      if (!active) return;
      setAuthMode(result.mode);
      { setUser(result.user); setToken(result.token); writeStoredUser(result.user); queryClient.clear(); }
    }).catch(error => { if (active) {setAuthMode("oidc");setUser(null);setToken(null);writeStoredUser(null);setSwitchError(error instanceof Error ? error.message : "Sign-in initialization failed.");} });
    return () => { active = false; };
  }, [queryClient]);

  useEffect(() => {
    if (!user || !token) return;
    let cancelled = false;
    void queryClient.fetchQuery({ queryKey:queryKeys.userSettings(user.id), queryFn:({signal})=>fetchUserSettings(signal), staleTime:300000 })
      .then((response) => {
        if (!cancelled && response.data[0]) saveAutoRefreshConfigs(response.data[0].autoRefresh);
      })
      .catch(() => {
        // Keep the last locally cached schedules when the settings service is unavailable.
      });
    return () => { cancelled = true; };
  }, [token, user, queryClient]);

  useEffect(() => {
    const expire = () => { writeStoredUser(null);setToken(null);setUser(null);void queryClient.cancelQueries();queryClient.clear(); };
    window.addEventListener('dma-portal.session-expired',expire);
    return () => window.removeEventListener('dma-portal.session-expired',expire);
  }, [queryClient]);

  const switchRole = useCallback(
    async (email: string) => {
      if (authMode !== "demo") throw new Error("Demo role switching is disabled.");
      setIsSwitchingRole(true);
      setSwitchError(null);
      try {
        const res = await devLogin(email);
        await queryClient.cancelQueries();
        setStoredToken(res.token);
        writeStoredUser(res.user);
        queryClient.clear();
        setToken(res.token);
        setUser(res.user);
        // Every screen's data may now be scoped differently under the new
        // role — drop all cached screen data so nothing stale from the
        // previous role lingers on screen.
        // New observers now fetch with the new identity; old data has been removed.
      } catch (err) {
        setSwitchError(err instanceof Error ? err.message : "Failed to switch role");
      } finally {
        setIsSwitchingRole(false);
      }
    },
    [queryClient, authMode],
  );

  const signIn=useCallback(async()=>{
    setSwitchError(null);setIsSwitchingRole(true);
    try{await signInCompany();}catch(error){setSwitchError(error instanceof Error?error.message:'Company sign-in failed.');}
    finally{setIsSwitchingRole(false);}
  },[]);

  const signInAdmin=useCallback(async(username:string,password:string)=>{
    setSwitchError(null);
    const response=await apiRequest<{token:string;user:SessionUser}>('/api/auth/admin-login',{method:'POST',adminLogin:true,body:{username,password}});
    await queryClient.cancelQueries();setStoredToken(response.token);writeStoredUser(response.user);queryClient.clear();setToken(response.token);setUser(response.user);
  },[queryClient]);

  const signInWithCredentials=useCallback(async(username:string,password:string)=>{
    const response=await apiRequest<{token:string;user:SessionUser}>('/api/auth/portal-login',{method:'POST',portalLogin:true,body:{username,password}});
    await queryClient.cancelQueries();setStoredToken(response.token);writeStoredUser(response.user);queryClient.clear();setToken(response.token);setUser(response.user);
  },[queryClient]);

  const value = useMemo<AuthContextValue>(
    // Do not mount screen queries from cached identity before /auth/me restores
    // the session and clears the previous cache. Otherwise an active query can
    // lose its cache entry during restoration and remain in a pending state.
    () => ({ authMode, signInWithCredentials, signInAdmin, signIn, signOut: signOutCompany, user:authMode==='loading'?null:user, token:authMode==='loading'?null:token, isSwitchingRole, switchError, switchRole }),
    [authMode, user, token, isSwitchingRole, switchError, switchRole, signInWithCredentials, signInAdmin, signIn],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
