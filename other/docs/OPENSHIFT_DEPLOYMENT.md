# OpenShift deployment — all application services in cluster

This is the selected deployment target. No external Windows application host is required. The frontend/ASP.NET API, Node compatibility API and Kerberos ticket refresher run in one Linux/amd64 pod. Corporate SQL Server and Active Directory remain network dependencies. The Windows desktop/IIS launchers remain an alternative development/deployment profile, not a prerequisite for this one.

## Architecture

```mermaid
flowchart LR
 Browser -->|HTTPS| Router[OpenShift passthrough Route]
 Router -->|TLS 8443| API[ASP.NET + frontend]
 API -->|Signed loopback requests| Node[Node compatibility API]
 API -->|LDAPS 636| AD[Corporate AD]
 API -->|SQL TLS + Kerberos| PortalDB[Portal configuration database]
 Node -->|SQL TLS + Kerberos| Reports[Live / archive / PostTrade SQL]
 Ticket[Ticket init + refresher] -->|Kerberos TCP 88| AD
 Ticket --> Cache[Memory credential cache]
 Cache --> API
 Cache --> Node
 Node --> PVC[Private persistent state]
```

The keytab is mounted only in the ticket init/refresher containers. Application containers read the shared memory-only credential cache. This preserves the AD SQL service account using Kerberos integrated authentication without introducing SQL usernames/passwords. There is no privileged pod, Windows worker requirement, host networking or host-mounted credential directory.

One pod replica and Recreate upgrades are intentional: existing monitoring/task schedulers and private JSON state have one authoritative owner. Do not add replicas/HPA until distributed scheduling and shared-state concurrency are migrated and tested.

## Files and build

- `Dockerfile`: .NET 10 + compiled frontend + Linux LDAP/GSSAPI libraries.
- `Dockerfile.compat`: Node 22 + production dependencies + Microsoft ODBC 18 + Kerberos tools.
- `other/deploy/openshift.yaml`: generated, deliberately non-deployable example values, valid YAML/JSON resource List.
- `other/deploy/openshift.inventory.example.json`: public configuration inventory; copy outside Git and supply real values.
- `other/scripts/render-openshift.cjs`: validates inventory and requires immutable image digests.
- `other/scripts/openshift-preflight.cjs`: offline controls and optional private cluster-configuration checks; never prints secret values.

Build both images from the exact approved commit, scan them, and push to the approved private registry using DevOps registry credentials. Do not embed credentials in build arguments, Dockerfiles or source. The Microsoft ODBC package requires acceptance of its vendor EULA; the build uses the official signed Microsoft repository. Mirror reviewed base images/packages into the corporate registry if external downloads are prohibited.

```sh
podman build --pull=always -t REGISTRY/TEAM/dma-portal:COMMIT .
podman build --pull=always -f Dockerfile.compat -t REGISTRY/TEAM/dma-portal-compat:COMMIT .
podman push REGISTRY/TEAM/dma-portal:COMMIT
podman push REGISTRY/TEAM/dma-portal-compat:COMMIT
```

Record the resulting `@sha256:` digests, security scan results and commit. Tags alone are rejected by the renderer/preflight. No images are automatically published by the repository workflow. Do not deploy unreviewed scanner findings.

## Infrastructure preparation — DevOps/AD/DBA

1. Create the application namespace and registry pull access. Use standard restricted SCC/admission settings; do not grant privileged/anyuid access.
2. Provide corporate DNS forwarding and synchronized node clocks. Configure fixed KDC FQDNs and the AD realm. Have the AD team provision an AES-capable service-account keytab with rotation ownership. Do not enable weak Kerberos encryption to work around a bad keytab.
3. Verify SQL listener FQDN/port SPNs (`MSSQLSvc/listener:port`) under the correct SQL service identities. The client keytab principal needs read-only access to reporting/live/archive/BS/PostTrade data. The selected JSON profile keeps portal configuration on the private PVC; optional legacy Portal SQL needs SELECT only for first-time import. It must not be sysadmin or have trading maintenance permissions.
4. Apply required reporting views through the DBA deployment process. The Portal SQL schema is needed only for the optional legacy SQL-backed configuration profile. Application startup never creates schema. Verify every configured view/object and archive database against the actual schema.
5. Provision an RWO storage class, encrypted storage/backup policy and an off-pod restore procedure. The PVC holds accounts/desks/sessions, user preferences, market configuration, monitoring state, tasks, API configuration, permissions/groups and the encrypted report cache. Namespace UID allocation must remain compatible with private file ownership when restoring volumes.
6. Approve a network inventory for every SQL listener, KDC, LDAPS server, certificate revocation endpoint and configured private API/metrics endpoint. The manifest permits DNS plus only the supplied CIDRs/ports. `0.0.0.0/0`/`::/0` and unspecified ports are rejected. Hostnames in config do not automatically grant network access.

## Private resources

Provision secrets through the company's approved secret manager or protected local files. Never send their values in chat, commit them, or use `oc get ... -o yaml` in shared logs.

| Resource | Required content |
| --- | --- |
| Secret `dma-portal-api-secrets` | `ConnectionStrings__Reporting`; optional legacy-import `ConnectionStrings__Portal`, `Authentication__DemoSecret`, `Legacy__GatewaySecret`; optional one-time `Authentication__SuperAdmin__InitialPassword` |
| Secret `dma-portal-registry` | `.dockerconfigjson` for the approved private image registry; optional alternate name through inventory `imagePullSecret` |
| Secret `dma-portal-compat-secrets` | `SESSION_SIGNING_SECRET`, `GATEWAY_SIGNING_SECRET`; approved private API tokens as needed |
| Secret `dma-portal-kerberos` | `principal` and binary `service.keytab` |
| TLS Secret `dma-portal-tls` | `tls.crt` and `tls.key`, certificate matching the public portal hostname |
| ConfigMap `dma-portal-ad-ca` | Public AD root/intermediate CA files only; no private keys |
| ConfigMap `dma-portal-ca-bundle` | `ca-bundle.crt`, system/public trust roots plus approved corporate SQL/API CA roots |

`Authentication__DemoSecret` must match `SESSION_SIGNING_SECRET`. `Legacy__GatewaySecret` must match `GATEWAY_SIGNING_SECRET`. Each signing value must have at least 32 random characters; preferably use separate values for the two pairs. Despite its historical name, DemoSecret signs compatibility tokens; demo login stays disabled.

Native connection strings use `Integrated Security=true;Encrypt=true;TrustServerCertificate=false`, with explicit listener FQDN/port and the correct database. Do not supply User ID/Password. Keep native Orders disabled during this migration so all existing Orders filters/contracts use the same compatibility adapter. Native Reporting is still used by readiness checks. Native JSON readiness also checks the private directory and initialized administrator. When supplied for legacy import, the Portal connection points to the separate configuration database. It is optional in the JSON profile.

Examples of resource creation using protected files (no credential values on the command line):

```sh
oc -n NAMESPACE create secret generic dma-portal-api-secrets --from-env-file=/protected/api.env
oc -n NAMESPACE create secret generic dma-portal-compat-secrets --from-env-file=/protected/compat.env
oc -n NAMESPACE create secret generic dma-portal-kerberos --from-file=service.keytab=/protected/service.keytab --from-file=principal=/protected/principal
oc -n NAMESPACE create secret tls dma-portal-tls --cert=/protected/portal.crt --key=/protected/portal.key
oc -n NAMESPACE create configmap dma-portal-ad-ca --from-file=/protected/ad-ca/
oc -n NAMESPACE create configmap dma-portal-ca-bundle --from-file=ca-bundle.crt=/protected/ca-bundle.crt
```

The principal file must contain exactly the principal, without a trailing newline. Supply a 14–128-character bootstrap passphrase only for first-time super-admin provisioning, verify the account is persisted in private JSON, then remove that bootstrap value. Directory identities cannot become super-admin. Use managed rotation procedures for existing resources rather than recreating secrets blindly.

## Render, validate and deploy

Copy the example inventory to a protected location and set real FQDNs, ports, realm/KDCs, namespace, image digests, storage class if needed, and the complete network inventory. Optional reporting overrides are restricted to reporting database/view settings. The examples intentionally fail validation until replaced.

```sh
node other/scripts/render-openshift.cjs /protected/deployment.json > /protected/release.json
node other/scripts/openshift-preflight.cjs /protected/release.json
node other/scripts/openshift-preflight.cjs /protected/release.json --cluster
oc -n NAMESPACE apply --dry-run=server -f /protected/release.json
oc -n NAMESPACE apply -f /protected/release.json
oc -n NAMESPACE rollout status deployment/dma-portal
```

The cluster preflight requires an authorized DevOps identity to read the named secret/configuration resources. It checks structure, key pairing and TLS key/hostname validity in memory; it does not log secret values and does not authenticate to AD/SQL. KDC authentication, SQL permissions and LDAPS certificate/revocation behavior still require staging verification. Cluster server-side dry-run is authoritative for the target OpenShift version/admission policy.

The TLS passthrough Route terminates only in Kestrel on 8443. Requests reach credential endpoints as HTTPS with the original Host/Origin; the app does not blindly trust caller-supplied forwarded headers. The certificate belongs to the application and must be renewed before expiry. Only the ingress-router namespace can enter port 8443. Node remains loopback-only at 4001 in the shared pod network; there is no compatibility Service or public Node route.

Route timeout annotations allow 310 seconds to accommodate the existing five-minute report HTTP budget. Verify the ingress-controller's effective tunnel/timeout policy on the target cluster; a stricter infrastructure timeout can still terminate an archive request.

## Staging acceptance and rollback

- Verify ticket init succeeds and refresher stays ready. Check SQL-reported service identity through the protected database diagnostic, each configured live/archive/PostTrade source and linked-server currency rates. Never log tickets, keytabs or passwords.
- Verify LDAPS bind for a valid enrolled user, incorrect credentials, an unapproved user, disabled portal account, and separate super-admin login. Confirm certificate hostname/expiry/untrusted-CA failures are rejected. Test LDAP/SQL after ticket refresh and keytab rotation.
- Test permissions and NIN masking, then change a permission/group and restart the pod: the saved values must survive. Check backup/restore and failure behavior on a read-only/full/unavailable PVC.
- Test Orders Today/Historical, lifecycle evidence, reports/exports, monitoring polling/acknowledgement and private integrations with representative data. Do not issue Force Cancel against live orders as a smoke test; use an isolated approved test endpoint/order set.
- Send stdout audit/operational logs to the approved OpenShift logging pipeline with retention/access controls. PII-disclosure/configuration events contain metadata, not account/NIN/token values. Alert on ticket expiry, readiness failures, API errors, failed logins and unknown cancellation outcomes.
- Confirm security scans, private SARIF/SBOM evidence, performance/load testing and security approval for the exact image digests. Repo preparation is not production certification.

Keep the previous rendered manifest/digests and volume/database backups. Recreate rollouts deliberately have a maintenance window. Roll back the previous reviewed digests without replacing the PVC or Portal database; run health/auth/permission checks again. Do not scale a second compatibility scheduler during rollback.

## Known boundaries

Live corporate SQL/AD, SPNs, network policy behavior and the OpenShift admission controller cannot be certified in an isolated runner. Existing eight-hour portal sessions are not continuously revoked by an AD disable; disable the portal account for immediate portal revocation. Keytab rotation and centralized log/backup operation are infrastructure responsibilities. Broad reports still have volume/time bounds and require production execution-plan/load validation. Historical FIX and per-order Force Cancel submission membership remain unavailable from the existing source contracts.

### Service-monitor endpoint access

Populate `serviceMonitorAllowedHosts` with the exact API hostnames or IPs used by Manage Services, then include their explicit destination CIDR/port entries in `egress`. An empty list intentionally blocks new outbound service probes. Tokens, if needed, remain Secret references; this host list contains no credentials. See `SERVICE_MONITORING.md` for JSON array auto-detection, session selectors and alert rules.


## Selected JSON-backed configuration profile

Both application containers mount the private `/data` PVC. Native state uses `/data/native` (`Portal__StateDirectory`); Node uses `PORTAL_DATA_DIR=/data`. Accounts, desk catalog, hashed sessions, per-user preferences, readiness and schedules are atomic versioned JSON with checksums, prior-version backups, private permissions and serialized writes. Node configuration/task/monitoring stores retain their existing JSON persistence. No plaintext AD or local administrator password is stored.

If a legacy `ConnectionStrings__Portal` is supplied, native stores import existing SQL state once when the matching JSON file does not exist. Failed imports block the operation; empty defaults do not replace an inaccessible registry. Stop old writers, back up the old state, verify the first import in Staging and preserve the imported administrator password. Later starts use JSON. Do not delete JSON and backups to reset access. The SQL-backed profile remains available when no JSON directory is configured.

The administrator login is `admin` (also an alias for the existing single administrator during migration), through the same **Sign in with Active Directory** form. The administrator remains password-verified, rate-limited, locked out after failed attempts and audited. OpenShift must use a secret-managed bootstrap passphrase of 14–128 characters. `admin123` is an explicit Development-only test credential; it is rejected for Production provisioning and a JSON registry marked as a local test administrator cannot run in Production. There is no hidden password bypass.

Local launchers read saved SQL/AD settings, choose a private per-user state directory and can initialize a fresh local `admin/admin123` profile. Such profiles remain loopback-only; set a strong passphrase explicitly before enabling LAN sharing. Existing administrator passwords are never overwritten by bootstrap defaults.

Reporting cache snapshots are encrypted JSON under `/data/report-cache.json`, with a purpose-separated key derived from the configured session signing secret. Existing TTLs and scope keys remain authoritative. Cache encryption-key rotation or malformed/unavailable cache files causes source reload, not login/config loss. Dates/maps/sets survive valid restart round-trips. The ATDL reference cache remains versioned JSON. Back up configuration files and Secrets; the report cache is recomputable and not a durable record of orders.
