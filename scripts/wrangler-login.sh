#!/usr/bin/env bash
# One-time Cloudflare login for local publishing.
#
# Uses the same project-local WRANGLER_HOME as deploy-cloudflare.sh, so the
# credentials are available to both terminal deploys and the editor's Publish
# button. Pass --device if the browser callback cannot reach this computer.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

WRANGLER_VERSION="${WRANGLER_VERSION:-4.177.0}"
export WRANGLER_HOME="${WRANGLER_HOME:-$PWD/.wrangler-home}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$PWD/.wrangler-home/config}"
export WRANGLER_SEND_METRICS="${WRANGLER_SEND_METRICS:-false}"

if ! command -v npx >/dev/null 2>&1; then
  echo "Node.js/npx is required to log in to Wrangler." >&2
  exit 1
fi

exec npx --yes "wrangler@${WRANGLER_VERSION}" login \
  --scopes account:read \
  --scopes user:read \
  --scopes workers:write \
  --scopes workers_scripts:write \
  "$@"
