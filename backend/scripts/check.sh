#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm ci --prefix server --ignore-scripts
npm run build
npm run lint
npm run test:native
python3 scripts/test-native-http.py
python3 scripts/test-json-auth-http.py
python3 scripts/test-local-auth-http.py
python3 scripts/test-bridge-http.py
if [ -d ../frontend/client/node_modules ]; then
  npm run test:integration
fi
