#!/usr/bin/env bash
# Build locally and deploy the static site to Cloudflare Workers.
#
# One-time login:
#   ./scripts/wrangler-login.sh
#
# Deploy:
#   ./scripts/deploy-cloudflare.sh
#
# Pass `--dry-run` to validate the build and Wrangler config without uploading.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SITE_URL="${SITE_URL:-https://catalog.dojinlu.workers.dev}"
WRANGLER_VERSION="${WRANGLER_VERSION:-4.177.0}"

# Keep the editor's Wrangler login separate from any global CLI state and inside
# this gitignored project directory, so "Publish" from the local editor works
# with the same credentials as a manual terminal deploy.
export WRANGLER_HOME="${WRANGLER_HOME:-$PWD/.wrangler-home}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$PWD/.wrangler-home/config}"
export WRANGLER_SEND_METRICS="${WRANGLER_SEND_METRICS:-false}"

if ! command -v npx >/dev/null 2>&1; then
  echo "Node.js/npx is required to deploy with Wrangler." >&2
  exit 1
fi

echo "→ Building for ${SITE_URL}"
SITE_URL="$SITE_URL" ./scripts/build.sh

echo "→ Deploying static-assets Worker 'catalog'..."
exec npx --yes "wrangler@${WRANGLER_VERSION}" deploy --config wrangler.jsonc "$@"
