import {LoadingSkeleton} from './LoadingSkeleton';
import { LdapLogin } from "./LdapLogin";
import { AdminLogin } from "./AdminLogin";
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { canAccessScreen } from "../lib/permissions";
import { ScreenBoundary } from "./ScreenBoundary";
import type { ScreenKey } from "../api/types";

interface ProtectedRouteProps {
  screen: ScreenKey;
  children: ReactNode;
}

/** Client-side nav/route gate — cosmetic convenience only. The server is the
 * real enforcement point (screen middleware + independent data entitlement
 * checks); this just avoids rendering a screen the current demo role
 * shouldn't see. */
export function ProtectedRoute({ screen, children }: ProtectedRouteProps) {
  const location = useLocation();
  const { user, authMode, signIn, isSwitchingRole, switchRole } = useAuth();

  if(authMode==='loading')return <section className="portal-session-loading" aria-label="Restoring session" aria-busy="true"><p role="status">Restoring your workspace…</p><LoadingSkeleton rows={3}/></section>;

  if (!user) {
    return (
      <section className="welcome-state">
        <div className="welcome-state__visual" aria-hidden="true">
          <div className="welcome-state__orbit welcome-state__orbit--one" />
          <div className="welcome-state__orbit welcome-state__orbit--two" />
          <svg viewBox="0 0 64 64">
            <path d="M14 43V22l18-10 18 10v21L32 53z" />
            <path d="m20 37 8-8 7 5 10-13" />
            <circle cx="20" cy="37" r="2" /><circle cx="28" cy="29" r="2" /><circle cx="35" cy="34" r="2" /><circle cx="45" cy="21" r="2" />
          </svg>
        </div>
        <div className="welcome-state__content">
          <span className="welcome-state__eyebrow"><span aria-hidden="true" /> Secure operations workspace</span>
          <h1>One clear view across every DMA flow.</h1>
          <p>
            Monitor routing health, inspect orders, analyze broker flow, and keep execution
            performance under control from a single workspace.
          </p>
          {authMode !== "local" && authMode !== "ldap" && <div className="welcome-state__actions">
            <button
              type="button"
              className="btn btn--primary welcome-state__primary"
              disabled={isSwitchingRole}
              onClick={() => void (authMode === "demo" ? switchRole("admin@dma.local") : signIn())}
            >
              {isSwitchingRole ? <><span className="spinner" aria-hidden="true" /> Opening workspace…</> : <>{authMode === "demo" ? "Enter demo workspace" : "Sign in with Active Directory"} <span aria-hidden="true">→</span></>}
            </button>
            {authMode === "demo" && <span>Development demo only</span>}
          </div>}
          {authMode === "ldap" && <LdapLogin />}
          <AdminLogin />
          <div className="welcome-state__features">
            <span><i aria-hidden="true" /> 10 operational views</span>
            <span><i aria-hidden="true" /> Real-time monitoring</span>
            <span><i aria-hidden="true" /> Entitlement aware</span>
          </div>
        </div>
      </section>
    );
  }

  if (!canAccessScreen(user.role, screen)) {
    return <Navigate to="/" replace />;
  }

  return <ScreenBoundary key={location.pathname}>{children}</ScreenBoundary>;
}
