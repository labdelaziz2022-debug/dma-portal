# DMA Portal V2 application

The React and TypeScript app uses Vite. Run `npm ci` and `npm run dev` in this folder for local frontend development. Vite serves port 5173 and proxies `/api` to port 4000. From a full checkout, install dependencies in `backend/server` as well and run `npm run dev` from `backend/` to start both APIs and the frontend together. That launcher defaults to loopback.

Use `npm run build` for a production browser bundle and `npm run lint` for static checks. The runtime file is [app.config.json](../deploy/app.config.json). Vite environment values are fallback defaults for local development.

See the [frontend service instructions](../README.md) for OpenShift builds and deployment.
