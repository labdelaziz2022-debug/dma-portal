#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
lhci autorun --config=./lighthouserc.json
