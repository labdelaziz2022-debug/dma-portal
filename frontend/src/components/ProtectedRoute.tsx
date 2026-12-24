import {LoadingSkeleton} from './LoadingSkeleton';
import { LdapLogin } from "./LdapLogin";
import type { ReactNode } from "react";
import { ROUTE_DEFS } from "../routeConfig";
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
  const { user, authMode } = useAuth();

  if(authMode==='loading')return <section className="portal-session-loading" aria-label="Restoring session" aria-busy="true"><p role="status">Restoring your workspace…</p><LoadingSkeleton rows={3}/></section>;

  if (!user) {
    return (
      <section className="portal-signin"><LdapLogin/></section>
    );
  }

  if (!canAccessScreen(user, screen,location.pathname)) {
    const first=ROUTE_DEFS.find(r=>canAccessScreen(user,r.screen,r.path));
    return first?<Navigate to={first.path} replace />:<p>No pages assigned. Contact your portal administrator.</p>;
  }

  return <ScreenBoundary key={location.pathname}>{children}</ScreenBoundary>;
}
