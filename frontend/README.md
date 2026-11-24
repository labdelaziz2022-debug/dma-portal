# EFG ET Portal — frontend UAT package

This package contains the React/TypeScript source under `frontend/client/`, an independent Nginx Dockerfile under `frontend/`, and the shared split-deployment release files. It contains no backend source or database/authentication secrets.

Build from this package's root (or the repository root):

```sh
docker build --platform linux/amd64 -f frontend/Dockerfile -t YOUR_REGISTRY/efg-et-frontend:UAT_RELEASE .
```

Use an approved Node 22 mirror/digest for `BUILD_NODE_IMAGE` and a reviewed digest for `FRONTEND_RUNTIME_IMAGE` via `--build-arg`. The default is the maintained upstream unprivileged Nginx stable Alpine tag. If a corporate build proxy is required, use the public CA with `--secret id=proxy_ca,src=/protected/build-ca.pem`; the existing build helper uses it without copying it into the release. Keep TLS verification enabled.

The frontend serves HTTPS 8443. Relative `/api/*` and `/health/*` calls proxy to the private backend service over verified HTTPS. There is no browser-facing second API hostname and no frontend-held SQL, AD or signing credential. The frontend requires the portal TLS Secret and public backend-issuer CA bundle. Its proxy configuration contains `PORTAL_PUBLIC_HOST`, `PORTAL_BACKEND_HOST` and `PORTAL_BACKEND_TLS_NAME`.

DevOps must coordinate image digests with the backend team. Follow `other/docs/OPENSHIFT_SPLIT_UAT.md` to render, check and apply the two workloads. Default frontend deployment: two replicas, RollingUpdate, no persistent volume. The readiness probe also checks backend readiness.

## Runtime settings

Edit `other/deploy/split/app.config.json` and render the split manifest. After the frontend rolls out, browsers load its ConfigMap at `/app.config.json` before the first API request. Leave `apiBaseUrl` empty to use the same public Route. Set `requestTimeoutMs` for browser requests and CSV exports, up to 310,000 milliseconds. The file is public and can contain browser settings only.
