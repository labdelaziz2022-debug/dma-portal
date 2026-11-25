# DMA Portal frontend

This folder builds and deploys the V2 React interface as its own Linux OpenShift workload. Nginx serves the public HTTPS Route and forwards `/api/*` and `/health/*` to the private backend Service.

The React source is in `src/`. The image build, proxy configuration, runtime settings and OpenShift files are all in `deploy/`.

## Configuration

| File | Purpose |
| --- | --- |
| [deploy/app.config.json](deploy/app.config.json) | Public runtime template. Keep `apiBaseUrl` empty for same-origin requests. Replace `##{RequestTimeoutMs}##` with the default HTTP timeout in milliseconds, between 1 and 310,000. |
| [deploy/app.config.defaults.json](deploy/app.config.defaults.json) | Public defaults baked into the image. OpenShift mounts the resolved browser settings over this file. |
| [deploy/inventory.example.json](deploy/inventory.example.json) | OpenShift namespace, public hostname, immutable frontend image digest and replica count. |
| [deploy/openshift.example.yaml](deploy/openshift.example.yaml) | Rendered example for review. It uses placeholder hosts and image digests. |
| [deploy/nginx.conf.template](deploy/nginx.conf.template) | HTTPS SPA hosting and verified HTTPS proxy to `dma-portal-backend:8443`. |

Use the same namespace and public hostname in both service inventories. The frontend needs `dma-portal-registry` for image pulls, `dma-portal-tls` for the portal certificate and key, and `dma-portal-ca-bundle` for the public CA chain that validates the backend certificate. Provision these separately in OpenShift. SQL, AD and signing credentials belong in backend Secrets.

## Build and deploy

Run from this folder, or from the root of the extracted frontend package.

```sh
docker build --platform linux/amd64 -f deploy/Dockerfile -t YOUR_REGISTRY/dma-portal-frontend:RELEASE .
docker push YOUR_REGISTRY/dma-portal-frontend:RELEASE
cp deploy/inventory.example.json /protected/frontend.inventory.json
```

Prepare the UAT inventory and a copy of `deploy/app.config.json` for the pipeline to substitute. Keep the token quotes in the template. The renderer converts the substituted timeout to a JSON number before mounting the file. Use the pushed image's digest in `frontendImage`. Once the private backend Service is ready, render and deploy the frontend in UAT.

```sh
node deploy/render.cjs /protected/frontend.inventory.json /protected/app.config.json > /protected/frontend.release.json
node deploy/preflight.cjs /protected/frontend.release.json
oc apply --dry-run=server -f /protected/frontend.release.json
oc apply -f /protected/frontend.release.json
oc -n YOUR_NAMESPACE rollout status deployment/dma-portal-frontend
```

Check the UAT Route, `/app.config.json` and `/health/ready`. The last endpoint verifies the HTTPS path to the backend. After UAT approval, use the same image digest with the production inventory and token values. A change to the resolved settings triggers an OpenShift rollout using the existing image. The browser configuration is public.

Use `BUILD_NODE_IMAGE` and `FRONTEND_RUNTIME_IMAGE` build arguments for approved registry mirrors. Supply a build proxy CA with `--secret id=proxy_ca,src=/protected/build-ca.pem` when required. Run the portable frontend checks with `sh scripts/check.sh` after installing Playwright Chromium. Run `sh scripts/lighthouse-check.sh` with Lighthouse CI installed to check the built browser bundle. Run the container smoke test with `python3 scripts/test-container.py IMAGE`.

[User guide](docs/USER_GUIDE.md) · [Architecture](docs/architecture.pdf)
