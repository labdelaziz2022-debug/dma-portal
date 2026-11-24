# DMA Portal backend

This folder builds and deploys the private Linux OpenShift backend. The .NET 10 API, Node reporting process and Kerberos ticket refresher share one pod. The Node listener stays on `127.0.0.1:4001`; the frontend reaches the API on `dma-portal-backend:8443`. The backend uses one replica and a private PVC for application state.

Reporting source is in `src/`, and the .NET API project is in `DmaPortal.Api/`. Both image builds and the private OpenShift deployment files are in `deploy/`.

## Configuration

| File | Purpose |
| --- | --- |
| [deploy/appsettings.Openshift.json](deploy/appsettings.Openshift.json) | Public .NET API profile for LDAPS, HTTPS, private state, reporting and the loopback bridge. |
| [deploy/inventory.example.json](deploy/inventory.example.json) | Namespace, public hostname, API and reporting image digests, AD/Kerberos settings, SQL listeners, egress and optional reporting database overrides. |
| [deploy/openshift.example.yaml](deploy/openshift.example.yaml) | Review template generated with placeholder values. |

Set the public hostname and directory values in the inventory. The renderer converts the public API settings to ConfigMap environment variables and applies the inventory values. Reporting uses the configured SQL and PostTrade listeners with Kerberos. Provision the native Reporting and Archive connection strings through `dma-portal-api-secrets`. The Portal connection is optional when the reviewed private JSON state path `/data/native` is configured. For SQL connections, use encrypted integrated authentication and certificate validation.

| OpenShift prerequisite | Values |
| --- | --- |
| `dma-portal-api-secrets` | Reporting, Archive and optional Portal connection strings under `ConnectionStrings__*`; `Authentication__DemoSecret`, `Legacy__GatewaySecret` and the first-time `Authentication__SuperAdmin__InitialPassword` if required. |
| `dma-portal-compat-secrets` | `SESSION_SIGNING_SECRET` and `GATEWAY_SIGNING_SECRET`, matching the corresponding API signing keys. Optional approved integration tokens also belong here. |
| `dma-portal-kerberos` | `principal` and `service.keytab`. |
| `dma-portal-tls`, `dma-portal-registry` | Portal certificate and key matching the public hostname, plus registry pull credentials. |
| `dma-portal-ad-ca`, `dma-portal-ca-bundle` | Public AD and company CA certificates. |

Apply the approved [reporting views](docs/sql/PORTAL_REPORTING_VIEWS.sql) and verify them with the DBA. Back up the existing private state PVC before replacing a deployment. Keep one running state owner.

## Build and deploy

Run from this folder, or from the root of the extracted backend package.

```sh
docker build --platform linux/amd64 -f deploy/Dockerfile -t YOUR_REGISTRY/dma-portal-backend:RELEASE .
docker build --platform linux/amd64 -f deploy/Dockerfile.compat -t YOUR_REGISTRY/dma-portal-compat:RELEASE .
docker push YOUR_REGISTRY/dma-portal-backend:RELEASE
docker push YOUR_REGISTRY/dma-portal-compat:RELEASE
cp deploy/inventory.example.json /protected/backend.inventory.json
```

Set the real values in the private inventory. Use the pushed image digests in `apiImage` and `compatImage`. Use the same namespace and public hostname as the frontend inventory.

```sh
node deploy/render.cjs /protected/backend.inventory.json > /protected/backend.release.json
node deploy/preflight.cjs /protected/backend.release.json
node deploy/preflight.cjs /protected/backend.release.json --cluster
oc apply --dry-run=server -f /protected/backend.release.json
oc apply -f /protected/backend.release.json
oc -n YOUR_NAMESPACE rollout status deployment/dma-portal-backend
```

Deploy the frontend after backend readiness. In staging, verify corporate LDAP sign-in, SQL access, current and archive Orders, PostTrade, and a compatibility screen. Remove the bootstrap password Secret key after first-time setup and restart the backend.

Use `DOTNET_SDK_IMAGE` and `DOTNET_RUNTIME_IMAGE` build arguments for approved .NET base-image mirrors. If required, pass the public proxy CA with `--secret id=proxy_ca,src=/protected/build-ca.pem`.

## Validation and release checks

Run `sh scripts/check.sh` for local backend checks. With both service folders present and dependencies installed, it also runs the integration suite. Run `python3 scripts/test-container-compat.py IMAGE` for the compatibility image smoke test.

The repository checks run through these scripts in the DevOps pipeline. Run `sh scripts/security-check.sh FRONTEND_IMAGE API_IMAGE COMPATIBILITY_IMAGE REPORT_DIRECTORY` with Trivy for image scans, SBOMs, redacted secret evidence and the severity gate. Use `sh scripts/codeql-check.sh OUTPUT_DIRECTORY` with an authorized CodeQL CLI for source analysis. From the repository root, `node backend/scripts/stage-service.cjs frontend|backend /path/to/output` stages an independent source package from a clean commit.

[Architecture](docs/architecture.pdf) · [Identity administration](docs/IDENTITY_ADMINISTRATION.md) · [Private JSON state](docs/JSON_STORAGE.md)
