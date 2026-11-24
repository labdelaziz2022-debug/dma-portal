#!/bin/sh
set -eu
cd "$(dirname "$0")/../client"
lhci autorun --config=./lighthouserc.json
