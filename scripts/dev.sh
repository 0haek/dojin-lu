#!/usr/bin/env bash
# Local preview: ./scripts/dev.sh (http://localhost:1313/)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Keep Hugo's cache inside the project unless the caller chooses another path.
export HUGO_CACHEDIR="${HUGO_CACHEDIR:-$PWD/.hugo-cache}"

python3 scripts/check_catalog.py
port="${PORT:-1313}"
exec "${HUGO_BIN:-hugo}" server \
  --buildDrafts \
  --disableFastRender \
  --bind 127.0.0.1 \
  --port "$port" \
  --baseURL "${SITE_URL:-http://localhost:${port}/}"
