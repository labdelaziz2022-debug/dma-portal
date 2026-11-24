# Frontend/backend split — OpenShift UAT

The selected UAT profile is **two deployments and two ClusterIP Services, with one public HTTPS Route**. The frontend uses one image. The backend pod retains the .NET image, Node reporting image and Kerberos helpers: **three distinct application images in total**, built from two source handoff packages. The helper containers reuse the reporting image. This is a frontend/backend deployment split; it preserves the existing private .NET-to-Node protocol.

```mermaid
flowchart LR
  Browser[Corporate browser] -->|HTTPS 443| Route[Frontend OpenShift Route]
  Route -->|TLS passthrough 8443| Frontend[Frontend service / Nginx pods]
  Frontend -->|Verified HTTPS 8443| Backend[Backend service / .NET pod]
  Backend -->|Same-pod loopback 4001| Reporting[Node reporting container]
  Backend --> State[Private JSON PVC]
  Reporting --> State
  Backend --> AD[LDAPS / SQL through Kerberos]
  Reporting --> SQL[SQL / approved operational APIs]
```

## Build ownership

| Handoff | Build context | Image build |
|---|---|---|
| Frontend ZIP | Extracted ZIP root | `docker build --platform linux/amd64 -f frontend/Dockerfile -t REGISTRY/efg-et-frontend:RELEASE .` |
| Backend ZIP | Extracted ZIP root | `docker build --platform linux/amd64 -f backend/Dockerfile -t REGISTRY/efg-et-backend:RELEASE .` |
| Backend ZIP | Same root | `docker build --platform linux/amd64 -f Dockerfile.compat -t REGISTRY/efg-et-reporting:RELEASE .` |

Both ZIPs include a source-commit/file-hash manifest and the public deployment instructions/templates. Installed dependencies, compiled local caches, `.git`, runtime JSON, keytabs and private TLS keys are excluded. The source packages build independently; the final release inventory requires the reviewed immutable digests of all three images. Scan each image and retain its SBOM before releasing to UAT. The root combined `Dockerfile` and `other/deploy/openshift.yaml` remain the previous profile; use the split files for this handoff.

## Release inventory and prerequisites

1. Copy `other/deploy/split/inventory.example.json` to a protected release location. Set the actual UAT namespace, public hostname, `frontendImage`, `apiImage` (backend-only .NET image), `compatImage`, registry Secret, SQL listeners/ports, AD/KDC values and approved egress destinations. Replace all placeholder digests. Keep `frontendReplicas` at 1–4 (default 2).
2. Provision the namespace, `dma-portal-registry` pull Secret (or inventory override), `dma-portal-api-secrets`, `dma-portal-compat-secrets`, `dma-portal-kerberos`, `dma-portal-tls`, public `dma-portal-ad-ca` and `dma-portal-ca-bundle` ConfigMaps, and the storage class. Exact backend Secret requirements remain in `other/docs/DEVOPS_DEPLOYMENT_REQUEST.md` and the existing OpenShift preflight. Production/UAT uses a strong administrator bootstrap Secret; existing account passwords are retained.
3. The portal certificate/key Secret is mounted read-only to frontend and backend. Its SAN must match the public hostname. The public CA bundle **must trust the issuing chain of that backend certificate**, in addition to required corporate API/SQL trust. Nginx connects to service DNS but verifies the backend certificate against `PORTAL_BACKEND_TLS_NAME` (the public hostname). Backend traffic never uses disabled certificate verification.
4. Allow ingress-router namespace -> frontend TCP 8443, frontend pods -> backend TCP 8443, and backend -> the reviewed SQL/LDAPS/Kerberos/DNS/operational API destinations. The frontend has only DNS/backend egress. The Node listener stays `127.0.0.1:4001`; do not expose that port or create a backend public Route.

## Render and deploy

The renderer uses `other/deploy/split/appsettings.Openshift.json` for public API settings and `other/deploy/split/app.config.json` for browser settings. Set hostnames and directory details in the release inventory. Supply connection strings and signing keys through the existing backend Secrets.

Run from either extracted source root, using Node 22 or newer:

```sh
node other/scripts/render-openshift-split.cjs /protected/uat.inventory.json > /protected/uat.release.json
node other/scripts/openshift-split-preflight.cjs /protected/uat.release.json
node other/scripts/openshift-split-preflight.cjs /protected/uat.release.json --cluster
node other/scripts/render-openshift-split.cjs /protected/uat.inventory.json --backend > /protected/backend.release.json
node other/scripts/render-openshift-split.cjs /protected/uat.inventory.json --frontend > /protected/frontend.release.json
oc apply -f /protected/backend.release.json
oc -n YOUR_UAT_NAMESPACE rollout status deployment/dma-portal-backend --timeout=600s
oc apply -f /protected/frontend.release.json
oc -n YOUR_UAT_NAMESPACE rollout status deployment/dma-portal-frontend --timeout=600s
```

Static `other/deploy/split/backend.yaml` / `frontend.yaml` files are review templates with intentionally nondeployable example digests. Render from the reviewed inventory and run preflight. There is no frontend build-time secret or browser API-base URL to configure; its API requests remain same-origin through the frontend proxy. Frontend liveness checks `/frontend-health`; readiness proxies `/health/ready` to the backend. Backend probes remain `/health/live` and `/health/ready`. Both workloads use restricted, non-root, read-only-root containers with writable temporary mounts. Frontend can roll independently; backend must remain one replica with Recreate because it owns JSON state and the scheduler.

## Existing installation / rollback

Take a verified private backup of the JSON PVC and record the previous image digests/inventory. Use a fresh UAT namespace if possible. For an in-place migration, stop the previous `dma-portal` deployment before attaching the shared `dma-portal-data` PVC to the new backend. Do not run both state writers/schedulers simultaneously. Existing secrets/PVC names are retained. Avoid two public Routes claiming the same hostname: after verifying backend readiness, remove the old Route as part of the planned cutover, then apply the new frontend Route. Coordinate the short cutover window with DevOps.

Rollback uses the previous reviewed inventory/digests. Reapply the previous ConfigMap and manifests as well as the images; an image-only rollback does not restore hosting configuration. Stop the new backend before restarting the previous state-owning deployment, restore the previous Route and frontend assets, and verify readiness/sign-in. Restore a PVC backup only when required by the approved data rollback plan; these changes introduce no state-format migration.

## UAT acceptance

- Check frontend HTTPS `/frontend-health` and proxied `/health/ready`; confirm the browser receives the expected hostname certificate and static security headers/CSP.
- Sign in using AD and the audited emergency administrator. Check wrong-password rejection, role/desk access, user approvals and shared settings. Confirm reload/pod restart retains account/settings JSON.
- Exercise Orders and historical broker filters, rejection refresh/alarms/links, monitoring cards, ATDL, large tables, exports and read-only reference screens using approved representative data. Exercise Force Cancel only under the existing UAT authorization/safeguards.
- Confirm native and compatibility signing keys match, Kerberos tickets refresh, SQL remains encrypted/integrated, LDAPS certificate validation succeeds and trading-table writes remain disabled.
- Confirm an unrelated pod cannot call backend 8443, no Service exposes Node 4001, frontend contains no backend secrets/PVC, and all images pass the release security gate.

Offline manifests/tests cannot prove cluster SCC admission, corporate firewall rules, live SQL views/rates, LDAPS connectivity or certificate-chain provisioning. Record those UAT results before promoting the release.
