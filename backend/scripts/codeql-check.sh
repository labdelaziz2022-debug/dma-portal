#!/bin/sh
set -eu
if [ "$#" -ne 1 ]; then
  echo "Usage: $0 OUTPUT_DIRECTORY" >&2
  exit 2
fi
out=$(realpath -m "$1")
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$out"
cd "$root"
codeql database create "$out/javascript-typescript" --language=javascript-typescript --source-root="$root"
codeql database create "$out/csharp" --language=csharp --source-root="$root" \
  --command="dotnet build backend/DmaPortal.Api/DmaPortal.Api.csproj -c Release --no-incremental"
for language in javascript-typescript csharp; do
  case "$language" in csharp) suite=csharp ;; *) suite=javascript ;; esac
  codeql database analyze "$out/$language" "codeql/$suite-queries:codeql-suites/$suite-security-extended.qls" \
    --format=sarif-latest --output="$out/$language.sarif" --download
done
