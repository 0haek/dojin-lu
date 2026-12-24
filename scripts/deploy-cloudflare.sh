#!/usr/bin/env bash
# Build locally and deploy the static site to Cloudflare Workers.
#
# One-time login:
#   npx wrangler@4.177.0 login --scopes account:read --scopes user:read \
#     --scopes workers:write --scopes workers_scripts:write
#
# Deploy:
#   ./scripts/deploy-cloudflare.sh
#
# Pass `--dry-run` to validate the build and Wrangler config without uploading.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SITE_URL="${SITE_URL:-https://catalog.dojinlu.workers.dev}"
WRANGLER_VERSION="${WRANGLER_VERSION:-4.177.0}"

if ! command -v npx >/dev/null 2>&1; then
  echo "Node.js/npx is required to deploy with Wrangler." >&2
  exit 1
fi

echo "→ Building for ${SITE_URL}"
SITE_URL="$SITE_URL" ./scripts/build.sh

echo "→ Deploying static-assets Worker 'catalog'..."
exec npx --yes "wrangler@${WRANGLER_VERSION}" deploy --config wrangler.jsonc "$@"
