import {PortalSelect} from './PortalSelect';
import { useAuth } from "../context/AuthContext";

const DEMO_USERS = [
  { email: "admin@dma.local", label: "Admin" },
  { email: "et.member@dma.local", label: "ET Member" },
  { email: "brokerage.support@dma.local", label: "Brokerage Support" },
  { email: "saudi.desk@dma.local", label: "Brokerage Support · Saudi desk" },
] as const;

/** Dev-only demo-user switcher: re-issues a mock session token via
 * /api/auth/dev-login and re-renders nav for the returned role/entitlements.
 * Cosmetic only — the server is the real gate on both screens and data. */
export function RoleSwitcher() {
  const { authMode, signIn, signOut, user, isSwitchingRole, switchError, switchRole } = useAuth();

  if (authMode === "loading") return <span role="status">{switchError ?? "Loading sign-in…"}</span>;
  if (authMode === "oidc" || authMode === "windows" || authMode === "local" || authMode === "ldap" || user?.isSuperAdmin) return <div className="role-switcher">
    {user ? <><span>{user.displayName || user.email}{user.isSuperAdmin ? " · Super admin" : ""}</span><button className="btn btn--secondary" onClick={() => void signOut()}>Sign out</button></>
      : authMode === "local" ? <span>Local SQL test · super administrator sign-in</span> : <button className="btn btn--secondary" disabled={isSwitchingRole} onClick={() => void signIn()}>{authMode === "windows" ? "Sign in with Windows" : "Company sign-in"}</button>}
    {switchError && <span role="alert">{switchError}</span>}
  </div>;
  return (
    <div className="role-switcher">
      <label className="role-switcher__label" htmlFor="role-switcher-select">
        Dev user
      </label>
      <PortalSelect
        id="role-switcher-select"
        className="role-switcher__select"
        value={user?.email ?? ""}
        disabled={isSwitchingRole}
        onChange={(e) => void switchRole(e.target.value)}
      >
        <option value="" disabled>
          Select demo user…
        </option>
        {DEMO_USERS.map((u) => (
          <option key={u.email} value={u.email}>
            {u.label}
          </option>
        ))}
      </PortalSelect>
      {user && (
        <span className="role-switcher__current mono" title={user.email}>
          {user.role}
        </span>
      )}
      {switchError && (
        <span className="role-switcher__error" role="alert">
          {switchError}
        </span>
      )}
    </div>
  );
}
