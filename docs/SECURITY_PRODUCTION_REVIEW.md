# Security production review

Historical review record. The current all-Linux OpenShift profile and review evidence are described in [Security review handoff](SECURITY_REVIEW_HANDOFF.md) and [OpenShift deployment](OPENSHIFT_DEPLOYMENT.md).

Review date: 9 November 2026 (Cairo). Scope: portal client, ASP.NET gateway, private Node compatibility service, authentication, SQL access, reporting views, API integrations and production configuration.

## Implemented controls

- Demo authentication is rejected outside Development; the production template explicitly disables it.
- LDAPS uses TLS 636, hostname/chain/EKU/date validation, revocation checking, fixed configured server, bounded search, escaped LDAP filters, no referral chasing and an eight-second timeout.
- AD passwords are transient and are not persisted or logged. SQL always uses the Windows service identity.
- Directory access is allowlisted in `portal.AccountRegistry` and bound to immutable SID after explicit super-admin approval.
- Directory claims cannot grant super-admin. The independent local super-admin is the only super-admin identity.
- Super-admin passwords use ASP.NET Identity PBKDF2 with 210,000 iterations, lock after five failures for 15 minutes, require 14–128 characters, and issue hashed opaque eight-hour sessions.
- Production requires SQL-backed Portal state. Disabling or deleting a portal user revokes portal sessions.
- Authentication endpoints are rate limited. LDAPS and super-admin credential login require HTTPS in production, exact same origin and separate custom request markers.
- Trading SQL maintenance is disabled by default at the server and hidden in the client. Force Cancel remains a separately controlled operational action with preview, scope revalidation, replay protection and audit metadata.
- SQL filters are parameterized, result limits are enforced and permission scope is applied server-side.
- Security response headers disable framing, MIME sniffing, referrers and unused browser device capabilities. Bounded request bodies, safe error responses and request IDs are applied centrally.
- Private API transports validate destination/TLS and do not follow unsafe redirects.
- Production rejects a compatibility bridge target outside the local host, keeping privileged gateway traffic on the application server.
- Client and server production dependency audits report zero known vulnerabilities on this review date.

## Production validation owned by infrastructure/security

- Validate the real DC certificate chain, CRL/OCSP reachability and a successful bind/search from the service host.
- Validate the company HTTPS certificate, supported TLS policy and reverse-proxy/IIS header handling.
- Confirm the service account has read access to CA files and reporting data, write access only to Portal persistence/audit tables, and no interactive logon where policy requires it.
- Confirm reporting-view definitions and execution plans against the production schemas before enabling view-backed queries.
- Confirm private API destinations, credentials, firewall rules and certificate chains.
- Configure centralized logs with access control, retention and alerting; verify no credentials or raw tokens appear.
- Perform SAST/CodeQL, secret scanning, dependency review, DAST and an authenticated penetration test in the deployment environment.
- Test backup/restore for `portal.AccountRegistry`, settings, schedules, readiness and audit data.

## Accepted operational constraints

- An AD disable does not continuously revoke an already-issued eight-hour portal session. Disable the portal account for immediate revocation or reduce the session lifetime by approved change.
- The compatibility service remains during migration and must stay loopback-only with a strong gateway secret.
- Reporting views do not enforce user entitlements. The API retains Saudi/IB12 scope, client masking, date bounds, paging and export limits.

## Deployment decision

The repository is ready for controlled non-production deployment and company-environment validation. Production approval remains conditional on the infrastructure checks above; live LDAPS, service-account SQL access and private integrations cannot be certified from an isolated development workspace.
