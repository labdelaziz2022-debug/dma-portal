#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm ci
npm run build
npm run lint
npm run test:e2e -- e2e/runtime-config.spec.ts e2e/portal-shell.spec.ts
if [ -d ../backend/node_modules ]; then
  npm run test:e2e -- e2e/portal-all-screens.spec.ts
fi
