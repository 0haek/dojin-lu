#!/usr/bin/env bash
# Validate the vault, then build the static site.
#
# Local:      ./scripts/build.sh
# Deploy:     ./scripts/deploy-cloudflare.sh (passes SITE_URL for canonical URLs).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Keep Hugo's cache inside the project unless the caller chooses another path.
export HUGO_CACHEDIR="${HUGO_CACHEDIR:-$PWD/.hugo-cache}"

python3 scripts/check_catalog.py

args=(--gc --minify --cleanDestinationDir)
base_url="${SITE_URL:-}"
if [[ -n "$base_url" ]]; then
  args+=(--baseURL "${base_url%/}/")
fi

exec "${HUGO_BIN:-hugo}" "${args[@]}"
