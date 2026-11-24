# Super administrator and Active Directory users

The portal has **one local super administrator**. Its default username is `superadmin`; the installer chooses its password. There is no built-in/default password and no public registration or password-reset endpoint. Directory users have individual named accounts and use company sign-in; the portal never collects their AD passwords.

## First deployment

1. Provision the private Portal state PVC and the existing production Secrets. The split profile runs LDAP over TLS and stores native account state under `/data/native`. For SQL-backed Portal state, use the separate Portal database schema. [Backend deployment instructions](../README.md)
2. Supply the configured bootstrap username and a unique 14–128-character passphrase through `dma-portal-api-secrets`. The application stores a password hash when the account is first created.
3. After the first successful sign-in, remove the initial-password key, restart the backend and verify the persisted account. Protect the state and its backups.

## Register a colleague
1. **Add AD user**: enter their full name and exact AD username/UPN, for example `person@company.example`. Choose ET member or Brokerage support, desk access, and whether NIN reveal is allowed. The UI cannot create another administrator.
2. Ask the colleague to use **Sign in with Active Directory**. Company sign-in authenticates them, but portal access remains denied until you approve their directory identity.
3. Refresh the Users list. Verify the displayed directory name, issuer and immutable subject with your directory administrator, then choose **Approve directory identity**. Username matching only creates a pending request; it never grants access by itself. Delete and recreate the pending entry if the wrong identity requested it.
4. The colleague signs in again. Each API request checks the current enabled status and permissions from the registry. Provider-supplied role/super-admin claims are ignored.

`Authentication:DirectoryUsernameClaim` defaults to `preferred_username`. Use the actual claim emitted in your validated **access token** (such as `upn` for AD FS), and register its exact value. A bare `DOMAIN\\username` is only supported when your configured identity-provider claim actually contains that value. `Authentication:DirectorySubjectClaim` defaults to `sub`; Entra deployments may use `oid`. Select this before approving users and keep it stable. Access tokens must have a validated issuer, audience, signature and expiry. For Entra configure a tenant-specific authority and API audience/scope, not the generic common endpoint or an ID token as the API token.

Once approved, access is keyed by issuer plus immutable subject, not by mutable username/email. Renaming a registry entry updates display metadata while preserving the binding. To replace the identity, remove the old entry and register/approve a new one. Disable or remove revokes portal access on the next request; neither operation changes or deletes the actual AD account. Directory-side disabling is subject to the provider's access-token lifetime; use the portal disable control for immediate portal revocation.

Approved enabled users populate task assignee/reminder choices under their registered names. Their own immutable portal ID is retained for settings, audit and task ownership. Super-admin access covers every existing portal screen, including when a role's screen matrix is disabled; normal users still follow role and data-entitlement checks. Existing role-matrix configuration remains on the compatibility service during the staged migration. The super admin can edit all portal configuration exposed in the app; this does not confer domain-administrator or database-server privileges.

## Compatibility service
For remaining Node-backed screens, configure a new random server-only shared secret, at least 32 characters:
- API: `Legacy__GatewaySecret`
- Node: `GATEWAY_SIGNING_SECRET`

Keep Node bound to loopback/private networking and unavailable to browsers; the ASP.NET gateway must be the public entry point. Gateway assertions last 60 seconds, preserve the actual user ID, roles and desk/NIN scope, and are signed separately from demo tokens. Demo identity mapping is not used for managed accounts. The local development launcher supplies an ephemeral gateway key automatically. Retain the existing private compatibility service settings and shared demo secret used for its permission-matrix probe until that service is fully migrated. Never expose demo login on a production-facing service; `Authentication:DemoEnabled` must be false in production.

## Recovery and operational controls
Use **Users & sign-in → Change super administrator password** with the current password. Keep the initial credential in your organization's approved password vault. There is no anonymous reset/backdoor. Lost-credential recovery requires your authorized backend/server/database administrator and a controlled recovery procedure; startup bootstrap does not override an existing hash. Do not delete the account registry to reset a password, as it also contains directory bindings. Preserve normal backup/recovery controls.

Registry changes, binding approval, password-change attempts and login attempts are recorded in `portal.AuditLog`; password values and bearer tokens are not included in audit entries. SQL registry mutations and their audit rows commit in one transaction. The single registry row serializes rare account edits/logins across instances; authenticated reads reload current state. Demo/in-memory tests do not establish SQL deployment connectivity or validate your actual directory claims.

## Implementation and validation
`PortalAccounts.cs` stores account state, verifies password hashes with ASP.NET Core Identity's PasswordHasher, and enforces approvals. `LocalAuthentication.cs` validates opaque local sessions. `Program.cs` validates company JWTs before resolving registry identities. `/api/admin/users` and its edit/approve/delete routes require the local super administrator; ordinary demo administrators cannot access them.

References: [ASP.NET Core Identity options](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/identity-configuration?view=aspnetcore-10.0), [Microsoft access-token claims](https://learn.microsoft.com/en-us/entra/identity-platform/access-token-claims-reference), [Microsoft claims validation](https://learn.microsoft.com/en-us/entra/identity-platform/claims-validation).


LDAPS can use an application-specific CA folder via `Authentication:Ldap:CertificateFolder`, suitable for a service-account deployment without modifying Windows root trust. See [backend certificate configuration](../README.md).
