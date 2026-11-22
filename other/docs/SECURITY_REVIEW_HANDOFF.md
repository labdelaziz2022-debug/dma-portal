# Security code-review handoff — OpenShift Linux profile

Current UAT packaging uses the [frontend/backend split](OPENSHIFT_SPLIT_UAT.md): two deployments/services, one public frontend Route and three application images. Review the split manifests/preflight, frontend TLS proxy and separate source package manifests in addition to the controls below. The previous single-pod frontend/API profile remains available separately.

Scope: ASP.NET frontend/auth gateway, Node compatibility/reporting service, Linux integrated SQL, LDAPS, private state, container builds and OpenShift manifests. This supersedes Windows-only hosting assumptions in earlier review records. It is a review package, not penetration-test certification or approval of company infrastructure.

## Trust boundaries and controls

| Boundary | Control / review location |
| --- | --- |
| Browser → application | TLS passthrough Route to Kestrel 8443, certificate hostname/key preflight, HTTPS/same-origin/marker checks on credential login; `Program.cs`, `CredentialTransport.cs`, `LdapSignIn.cs` |
| Application → AD | LDAPS 636, fixed backend/server/base DN, escaped search, no referral chasing, bounded bind/search, exact CA/hostname/expiry/EKU/revocation validation; portable bounded SID decoding preserves approval identity |
| Portal sessions | Separate super-admin, PBKDF2, lockout, hashed opaque sessions in Portal SQL; directory account approval and immutable SID binding; directory claims cannot grant super-admin |
| Native → compatibility | Same-pod loopback-only HTTP 4001, short-lived signed gateway identity; no public compatibility Service, no trusted browser identity headers; `LegacyBridge.cs`, `middleware/auth.ts` |
| Services → SQL | Kerberos AD service-account cache, Trusted Connection, TLS/certificate validation; no SQL credentials. Native and compatibility runtime guards reject unsafe authentication configuration |
| Keytab → app identity | Secret mounted only to init/refresher; ticket cache on memory emptyDir; no keytab in images, manifests, logs or application mounts; one namespace UID identity under restricted SCC |
| Private operational state | RWO PVC, one scheduler owner/Recreate; atomic existing JSON store/backup; role/group writes commit before publishing permission changes and invalid/empty permission state fails closed |
| Administrative actions | Fixed admin boundary on access-control routes independent of editable screen grants; SQL maintenance disabled; Force Cancel retains preview, server-side scope checks, attempt replay protection and unknown-outcome handling |
| Reporting/export | Screen/data scope before disclosure; Saudi wall and NIN masking remain server-side; bound filters/date/result limits, allowlisted sorting, spreadsheet-injection-safe exports |
| Private outbound APIs | Existing destination allowlists, TLS/DNS checks and redirect restrictions, plus explicit NetworkPolicy destinations; secret values remain in protected env/Secret references |
| Pod → cluster | No API token automount, non-root arbitrary UID, RuntimeDefault seccomp, no privilege escalation, read-only roots, dropped capabilities, no host access or privileged SCC; separate writable tmp mounts |
| Browser script/content | Production LDAPS CSP limits other/scripts/connect/font to self, denies objects/framing, permits required inline styles/data icons; HSTS on production HTTPS; existing MIME/referrer/device safeguards retained |
| Audit/logging | Bounded error classifications; PII disclosure and access-control changes emit metadata-only events for central collection. No passwords, keytabs, tokens, raw NIN/account values or raw SQL exceptions are intentionally logged |

## Security-relevant changes to review

1. `integratedAuthPolicy.ts` permits Linux only with explicit Kerberos mode and absolute config/FILE-cache paths. Existing Windows mode remains available on Windows. ODBC connection construction continues to force Trusted Connection and brace untrusted settings.
2. `LdapSignIn.DecodeSid` replaces the Windows-only binary SID conversion with exact-length/revision/count validation, 48-bit authority and unsigned little-endian subauthorities. No SID, username or role is accepted from browser claims as a substitute for the verified AD result.
3. Linux LDAPS uses the managed Novell LDAP transport because .NET's native LDAP certificate callback is unsupported on Linux. Startup requires an explicit AD CA folder; the shared callback retains full hostname/chain/EKU/date/revocation checks. Windows retains its existing transport. No certificate verification was disabled for portability or container builds.
4. Persisted permissions/groups load from the private volume. Malformed/empty state does not silently reset to broader defaults. Disk failures do not publish a grant. Retain one writer until distributed coordination is designed.
5. CodeQL now has Actions read permission needed by analysis/upload and retains SARIF artifacts. Trivy image/SBOM/secret evidence and a release severity gate were added; secret scan artifacts are redacted to rule/category/file/line metadata before upload.

## Automated evidence

The main build workflow builds both images, verifies Linux ODBC module loading with an arbitrary UID/read-only filesystem, runs regression/native/HTTP checks, generates CycloneDX SBOMs and Trivy JSON reports, and blocks HIGH/CRITICAL image vulnerabilities or any detected source secret. There is no blanket CVE suppression or automatic acceptance of unfixed findings. Scanner/download failures are failures, not a passing security result.

CodeQL runs JavaScript/TypeScript and C# analysis and retains private SARIF. Review findings and triage false positives explicitly; an uploaded SARIF or green build alone does not establish security approval. Source artifacts, SBOMs, scan results and deployment manifests must identify the same commit/image digests. The private evidence artifact is retained for seven days; copy approved evidence to the controlled release record before expiry.

Local verification covers Linux ODBC module loading under restricted settings, native compilation/unit checks, malformed SID cases, integrated SQL policy, manifest safeguards, persistence/restart/disk failure and existing authentication/privacy/export/trading regressions. Actual AD/KDC/SQL sessions require staging credentials/network access that are not available in the isolated runner. The API image build in this runner was initially blocked by the allowed-domain policy for Microsoft's image CDN; GitHub CI/approved registry build must supply the complete image evidence. Do not treat that blocked local check as success.

## Reviewer acceptance checklist

- Inspect authentication/session/permission changes and the attached test evidence; review all CodeQL, dependency, container and secret findings. Confirm zero unaccepted release-blocking findings for the exact digests.
- Confirm ODBC redistribution/EULA, base-image/package license policy and SBOM inventory. Pin approved runtime image digests in the deployment inventory and use the approved private registry/pull credentials.
- Verify service-account privileges, keytab scope/rotation, KDC/SQL SPNs, Linux credential-cache behavior, namespace UID/secret-volume permissions and database-reported identity in staging. Validate ticket refresh and restart; do not grant sysadmin or enable SQL passwords as a workaround.
- Exercise valid/invalid/unapproved/disabled login, SID approval, super-admin isolation, session revocation, foreign-origin/insecure-transport rejection, untrusted/expired/hostname-mismatched certificates and unreachable revocation endpoints.
- Verify user/screen/desk scope and masked/unmasked exports, report limits, zero-result handling and approved Force Cancel test cases, including duplicate IDs and unknown outcomes. No live cancellation is part of automated smoke tests.
- Verify NetworkPolicy/admission behavior on the target OpenShift version, DNS/corporate egress inventory, TLS renewal, PVC full/read-only/restart/restore behavior, centralized audit retention and alerts.
- Review the remaining operational constraints below and record explicit release approval. Repository preparation cannot replace those checks.

## Remaining constraints / required decisions

- Corporate SQL/AD and OpenShift admission/network checks are not reproducible without the target environment. Linux driver loading is verified; a live Kerberos SQL/LDAPS acceptance run is still mandatory.
- An AD disable does not continuously invalidate an existing eight-hour portal session. Portal-account disable revokes portal access. Security must approve the session policy and AD offboarding procedure.
- The compatibility scheduler/state is single-owner. Multiple active replicas are unsupported. Permission-state schema changes require a reviewed migration/backup; invalid stored state intentionally blocks startup.
- Unknown Force Cancel outcomes must be investigated before resubmission. Per-order submission membership and historical FIX evidence are not reconstructed from incomplete source data.
- The earlier Lighthouse run failed a network-dependency-tree performance assertion. This is tracked separately from security/code correctness; it has not been hidden by lowering thresholds. Load/performance approval still requires representative production data and report execution plans.
- Private hostnames/configuration and signed scan/report artifacts must remain within approved access/retention controls. Security approval and production change authorization remain with the company teams; no cluster or database deployment was performed by this preparation.


## JSON configuration and unified sign-in update

The selected OpenShift profile now mounts the private PVC in the native container as well as Node. Native accounts/desks/hashed sessions, settings and market configuration use private versioned/checksummed JSON with atomic commits, previous-version backups and file locking. Optional Portal SQL is a one-time read-only migration source; reporting SQL remains read-only. Review the migration and backup/restore procedures before production.

The common credential form dispatches the reserved administrator name to the existing password-verified local account; other credential logins use LDAPS only when configured. Failed administrator credentials do not fall through to AD. The `admin` alias does not skip hashing, lockout, transport validation, role/scope checks or audit. A Development-only `admin123` bootstrap is not a production credential: production bootstrap validation rejects it and a JSON registry marked local-test cannot be used in Production. Local weak-default launchers disable LAN sharing and keep API listeners loopback-only.

The report-cache JSON contains authenticated AES-256-GCM ciphertext rather than plaintext filters, accounts or rows; entry scope-key hashes and expiry are authenticated as associated data. A domain-separated derived key uses the existing random session secret. TTLs are not extended on restart. Cache corruption, expired data and key rotation fail to a source reload. Native configuration corruption instead fails closed and requires backup recovery.
