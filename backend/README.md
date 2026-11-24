# EFG ET Portal — backend UAT package

This package contains the .NET 10 API (`backend/DmaPortal.Api`), the Node 22 reporting/monitoring API (`backend/server/`), and the shared split-deployment release files. It contains no React application source or generated frontend assets.

Build both backend images from this package's root (or the repository root):

```sh
docker build --platform linux/amd64 -f backend/Dockerfile -t YOUR_REGISTRY/efg-et-backend:UAT_RELEASE .
docker build --platform linux/amd64 -f Dockerfile.compat -t YOUR_REGISTRY/efg-et-reporting:UAT_RELEASE .
```

The backend is **one deployment/service**. Its pod keeps .NET HTTPS 8443, the Node API on private loopback 4001, and the existing Kerberos init/refresher helpers. This preserves the gateway's loopback/signature security boundary and existing monitoring scheduler. It uses one replica, Recreate rollout and the private `/data` persistent volume for JSON configuration, audited account state and encrypted short-lived cache.

`Portal__ServeFrontend=false` disables static SPA hosting in this image. `/api/*`, `/health/live` and `/health/ready` remain available. Only the frontend workload can reach backend HTTPS under the supplied NetworkPolicies; no public backend Route is created.

DevOps must provision SQL/AD/Kerberos connectivity, existing Secrets, public trust bundles and persistent storage. Authentication/signing credentials and the service keytab stay in the backend workload. Keep the reviewed strong emergency-admin Secret and existing account registry; no reset or weak production password is introduced.

See `../../other/docs/OPENSHIFT_SPLIT_UAT.md` for the complete release and migration procedure, exact Secret names and UAT checks.

For approved .NET base-image mirrors/digests, pass `--build-arg DOTNET_SDK_IMAGE=... --build-arg DOTNET_RUNTIME_IMAGE=...` to `backend/Dockerfile`. Corporate package access is required for NuGet, npm, OS packages and the reporting ODBC driver; retain certificate validation and use the public build CA secret where necessary.

The backend handoff also includes the reporting-view definitions/verification scripts under `../../other/docs/sql/` for DBA review. Runtime never applies that DDL; use the approved DBA deployment identity.

## OpenShift API settings

The split renderer uses `other/deploy/split/appsettings.Openshift.json` for public ASP.NET Core settings and combines them with the deployment inventory. The inventory supplies the public hostname, CORS origin and LDAP directory details. The .NET application receives the resulting ConfigMap environment variables. Provision the Portal, Reporting and Archive connection strings and bridge credentials in the existing API Secret. The empty fields in the JSON document are references for DevOps.
