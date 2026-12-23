#!/usr/bin/env bash
# Validate the vault, then build the static site.
#
# Local:        ./scripts/build.sh
# GitHub Pages: SITE_URL is set by the workflow from configure-pages.
# Cloudflare:   CF_PAGES_URL is provided automatically; set SITE_URL for a
#               custom domain.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

python3 scripts/check_catalog.py

args=(--gc --minify --cleanDestinationDir)
base_url="${SITE_URL:-${CF_PAGES_URL:-}}"
if [[ -n "$base_url" ]]; then
  args+=(--baseURL "${base_url%/}/")
fi

exec "${HUGO_BIN:-hugo}" "${args[@]}"
