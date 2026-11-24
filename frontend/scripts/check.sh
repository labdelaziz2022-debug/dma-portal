#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm ci --prefix client
npm run build --prefix client
npm run lint --prefix client
(cd client && npm run test:e2e -- e2e/runtime-config.spec.ts e2e/portal-shell.spec.ts)
if [ -d ../backend/server/node_modules ]; then
  (cd client && npm run test:e2e -- e2e/portal-all-screens.spec.ts)
fi
