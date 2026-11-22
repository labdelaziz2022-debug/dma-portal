# EFG-ET.Portal — Pipeline & Release request

Prepared 16 November 2026 from the current reviewed repository revision (record the release SHA in the pipeline). Target: all application services in Linux OpenShift. This document contains no credentials. Company infrastructure values marked TBC must be supplied by DevOps/AD/DBA.

| Form field | Copy-ready value |
|---|---|
| Requester | Ibrahim Ahmed Sayed <iasayed@efg-hermes.com> |
| Cc | Add the responsible DevOps, DBA, AD and security reviewers. Names TBC. |
| Request for someone else | No, if submitted by Ibrahim; otherwise select Yes and retain Ibrahim as requester. |
| Service Name | EFG-ET.Portal |
| Service Description | Internal trading-operations portal for DMA live/historical orders, FIX investigation, trade and broker/client analysis, rejection alerts, API/session service monitoring, tasks and controlled force-cancel workflows. Uses corporate LDAPS sign-in, a separate local super administrator, role/desk access controls and audit records. |
| SLN / CS Project path | Solution: backend/DmaPortal.sln. Deployable project: backend/DmaPortal.Api/DmaPortal.Api.csproj. |
| Development Framework | ASP.NET Core Web API/gateway with React 19 + TypeScript + Vite frontend; Node.js 22 compatibility/reporting/monitoring API. Microsoft SQL Server with integrated AD authentication. |
| dotNet Core Version | .NET 10 / ASP.NET Core 10; target framework net10.0. Use the approved patched 10.0 runtime image, pinned by digest. |
| Deployment Platform | Red Hat OpenShift, Linux amd64, restricted non-root containers. Two deployments/services: frontend (default two rolling replicas) and backend (one replica, Recreate, private RWO PVC). Three images: frontend/Dockerfile, backend/Dockerfile and Dockerfile.compat. Backend pod retains .NET API, Node API and Kerberos init/refresher helpers. |
| Incoming Calls | Corporate browsers -> HTTPS 443 on frontend Route -> TLS frontend 8443 -> verified private backend HTTPS 8443 -> same-pod Node 127.0.0.1:4001. Only the frontend has a public Route. Portal FQDN and UAT namespace TBC. |
| Outgoing Calls | SQL listeners over encrypted TCP on DBA-confirmed fixed ports (example inventory uses 1433); AD LDAPS TCP 636; Kerberos KDC TCP 88; cluster DNS UDP/TCP 53/5353 per namespace DNS configuration; corporate certificate revocation/OCSP destinations as required (HTTP/HTTPS). Approved FIX/rejection/service-monitor APIs use their actual HTTP(S) ports; Force Cancel uses a separate approved POST endpoint when enabled. All destination hostnames, CIDRs and ports TBC in the deployment inventory. |
| Database name if exists | DMA; Arch_dma; DMAstream; Arch_dmastream; PostTrade; BS. Portal configuration is private JSON on the persistent volume. A separate legacy portal SQL database is optional for migration. FX dependency by default: [EGY-BROKDBN3].[Brok-H].dbo.VW_BS_LatestCurrencyRates via the reporting SQL server's linked-server configuration. Additional reporting-view overrides, listeners and archive availability must be confirmed by DBA. |
| Permissions of service account | Dedicated AD service principal using an AES-capable Kerberos keytab and refreshed memory-only ticket cache. Normal domain account; no domain-admin rights or impersonation/delegation rights required by this design. Restricted OpenShift service account: no Kubernetes API token automount, privileged/anyuid SCC or cluster-admin grants. Application UID needs read/write only to its private /data PVC and designated temp/cache mounts. Keytab is mounted only to ticket init/refresher containers. |
| Permissions needed on Database | Reporting databases: SELECT on the reviewed reporting views and referenced read-only objects; no trading-table INSERT/UPDATE/DELETE, db_owner or sysadmin. Selected JSON profile: no portal-settings SQL writes. Optional legacy Portal DB import needs SELECT on portal.UserSettings, portal.MarketReadiness, portal.MarketSchedules and portal.AccountRegistry. The alternative SQL-backed profile retains its narrowly scoped settings/audit grants. DBA deploys schemas/views using a separate deployment identity; runtime does not create schema. SQL maintenance/routing writes remain disabled. |
| Health Check API | Liveness: GET https://<portal-host>/health/live. Readiness: GET https://<portal-host>/health/ready. Pod probes use HTTPS 8443. Node private check: GET http://127.0.0.1:4001/api/health. |
| Dependencies | OpenShift Route/TLS, corporate DNS/NTP, AD LDAPS/Kerberos, SQL Server and required reporting views/linked server, Microsoft ODBC Driver 18, Kerberos tools/GSSAPI, corporate CA/revocation access, private registry and persistent storage/backups. Configured operational HTTP APIs as applicable. No RabbitMQ, MSMQ or Dapr dependency in the current deployment profile. |
| Repository Name | dma-portal — ibrahimahegazy-ET/dma-portal |
| Source code project | https://github.com/ibrahimahegazy-ET/dma-portal. If the form requires an Azure DevOps project rather than a source URL, the company project/mirror name is TBC. |
| Default branch | main. Deploy to Staging first. Override the form's staging-branch default; a separate staging branch must be explicitly agreed/provisioned if company policy requires it. |
| Hashed Variable | Yes — use masked pipeline variables / OpenShift Secrets. Required names and matching pairs are listed below. Do not enter secret values into this request or attach them. |
| Upload service Architecture | Attach EFG-ET-Portal-Split-UAT-Architecture.pdf for the selected two-deployment UAT profile. |

## Masked variables / secret inventory

If “Hashed Variable” refers to protected pipeline variables, configure these references; they are not all literal hashes:

- `ConnectionStrings__Portal` (optional legacy import) and `ConnectionStrings__Reporting` (reporting): SQL integrated-security connection strings; encryption enabled and certificate validation required. No SQL User ID/Password.
- `Authentication__DemoSecret` = `SESSION_SIGNING_SECRET`: one matching random signing-secret pair, at least 32 characters.
- `Legacy__GatewaySecret` = `GATEWAY_SIGNING_SECRET`: a different matching random signing-secret pair, at least 32 characters.
- `Authentication__SuperAdmin__InitialPassword`: optional one-time strong bootstrap passphrase, 14–128 characters; remove after initial provisioning. Never use a shared default password.
- Kerberos `principal` and binary `service.keytab`, TLS `tls.crt`/`tls.key`, and private registry pull credentials: provision through the approved secret manager/OpenShift Secret resources, not public form attachments.
- Optional external credentials: only dedicated `SERVICE_MONITOR_TOKEN_*`, `PORTAL_API_TOKEN_*`, `FORCE_CANCEL_TOKEN_*` references when an endpoint actually requires authentication. Unauthenticated service APIs need no token.

## Release notes for DevOps

- Build both images from the same approved commit; scan and pin the resulting immutable digests. The example OpenShift inventory is intentionally not deployable until real values are supplied.
- Apply the DBA-reviewed portal schema and reporting views separately. Native Orders remains disabled in this profile so existing reporting/filter contracts use the compatibility API.
- Configure exact destination CIDRs/ports and private TLS/CA resources. Portal-managed API URL approval does not change the OpenShift firewall/NetworkPolicy.
- Preserve one active pod/scheduler owner. No HPA/multiple active replicas until shared-state/distributed scheduler support is implemented.
- Keep Staging and Production secrets, PVCs and destination approvals separate. Run live LDAPS/Kerberos/SQL/API acceptance checks in Staging before production approval. No production cluster deployment is implied by this request.

Reference runbooks:
- https://github.com/ibrahimahegazy-ET/dma-portal/blob/main/other/docs/OPENSHIFT_DEPLOYMENT.md
- https://github.com/ibrahimahegazy-ET/dma-portal/blob/main/other/docs/SECURITY_REVIEW_HANDOFF.md
- https://github.com/ibrahimahegazy-ET/dma-portal/blob/main/backend/DmaPortal.Api/Sql/PortalSchema.sql


## Requested JSON and administrator behavior

Configuration is saved in private JSON, including accounts/desks/hashed sessions, user settings and layout/filter state, schedules/readiness, API/card/permission configuration, monitoring state and tasks. Report-cache JSON is encrypted and TTL-bound; source queries remain authoritative. Both containers need read/write access to the protected PVC, while the image/root filesystem remains read-only.

All versions use one sign-in form headed “Sign in with Active Directory”. `admin` is the audited emergency administrator, using normal password verification and lockout. `admin123` is supported only for fresh local Development profiles, with LAN sharing disabled. Production uses a strong Secret-managed passphrase. Existing passwords are preserved during import. No hidden bypass or shared weak production password is deployed.

## Selected UAT deployment update — frontend/backend split

Use `other/docs/OPENSHIFT_SPLIT_UAT.md` and `other/deploy/split/` for the current UAT handoff. There are two Deployments and two Services, one public frontend Route, and three distinct application images: Nginx/React frontend, .NET backend and Node reporting. The backend keeps one replica/Recreate plus its existing Kerberos helpers and JSON PVC; the frontend defaults to two stateless rolling replicas. Public HTTPS 443 -> frontend TLS 8443 -> private backend HTTPS 8443 -> loopback Node 4001. SQL/AD/keytab/signing Secrets and persistent state remain backend-only. Attach `EFG-ET-Portal-Split-UAT-Architecture.pdf` for this profile; the earlier one-pod architecture describes the previous deployment.
