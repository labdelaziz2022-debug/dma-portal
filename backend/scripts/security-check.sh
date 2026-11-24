#!/bin/sh
set -eu
if [ "$#" -ne 4 ]; then
  echo "Usage: $0 FRONTEND_IMAGE API_IMAGE COMPATIBILITY_IMAGE REPORT_DIRECTORY" >&2
  exit 2
fi
frontend_image=$1
api_image=$2
compatibility_image=$3
reports=$(realpath -m "$4")
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$reports"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
scan_image() {
  trivy image --scanners vuln --format json --output "$reports/$1-image.json" "$2"
  trivy image --format cyclonedx --output "$reports/$1-sbom.cdx.json" "$2"
}
scan_image frontend "$frontend_image"
scan_image api "$api_image"
scan_image compatibility "$compatibility_image"
trivy fs --scanners secret --format json --output "$tmp/source.json" \
  --skip-dirs .git,frontend/client/node_modules,frontend/client/dist,backend/server/node_modules,backend/server/dist,backend/DmaPortal.Api/bin,backend/DmaPortal.Api/obj,backend/DmaPortal.Tests/bin,backend/DmaPortal.Tests/obj \
  "$root"
node "$root/backend/scripts/redact-security-evidence.cjs" "$tmp/source.json"
cp "$tmp/source.json" "$reports/source-secrets.json"
node "$root/backend/scripts/security-report-gate.cjs" "$reports/frontend-image.json" "$reports/api-image.json" "$reports/compatibility-image.json" "$reports/source-secrets.json"
