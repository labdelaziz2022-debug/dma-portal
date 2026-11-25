# DMA Portal V2 application

The React and TypeScript app uses Vite. Run `npm ci` and `npm run dev` from `frontend/` for local frontend development. Vite serves port 5173 and proxies `/api` to port 4000. From a full checkout, install dependencies in `backend` as well and run `npm run dev` from `backend/` to start both APIs and the frontend together. That launcher defaults to loopback.

Use `npm run build` for a production browser bundle and `npm run lint` for static checks. OpenShift resolves the [app.config.json template](../deploy/app.config.json) and serves it at `/app.config.json`. Vite environment values are fallback defaults for local development.

See the [frontend service instructions](../README.md) for OpenShift builds and deployment.
