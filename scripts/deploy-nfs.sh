#!/usr/bin/env bash
# Build the catalogue locally and rsync public/ to NearlyFreeSpeech.NET.
#
# Usage:
#   cp .env.nfs.example .env.nfs   # fill in SITE_URL and NFS_TARGET
#   ./scripts/deploy-nfs.sh --dry-run
#   ./scripts/deploy-nfs.sh
#
# This is a manual, attended deploy. NFS requires SSH key authentication for
# automated access; add your public key to the NFS membership keychain.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

usage() {
  cat <<'EOF'
Usage: ./scripts/deploy-nfs.sh [--dry-run]

Builds the site for SITE_URL, then mirrors public/ to NFS_TARGET with rsync
--delete. Settings come from .env.nfs or the current environment; exported
environment variables take precedence over the file.

  --dry-run   build, then show what rsync would change without uploading
  -h, --help  show this help
EOF
}

dry_run=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage >&2; exit 2 ;;
  esac
done

if ! command -v rsync >/dev/null 2>&1; then
  echo "rsync is required to deploy." >&2
  exit 1
fi

# Load local settings without overriding anything explicitly exported.
if [[ -f .env.nfs ]]; then
  env_site_url="${SITE_URL-}"
  env_nfs_target="${NFS_TARGET-}"
  set -a
  # shellcheck disable=SC1091
  source ./.env.nfs
  set +a
  [[ -n "$env_site_url" ]] && SITE_URL="$env_site_url"
  [[ -n "$env_nfs_target" ]] && NFS_TARGET="$env_nfs_target"
fi

if [[ -z "${SITE_URL:-}" || -z "${NFS_TARGET:-}" ]]; then
  echo "Missing SITE_URL or NFS_TARGET. Copy .env.nfs.example to .env.nfs and fill it in." >&2
  exit 2
fi
if [[ "$SITE_URL" != https://* ]]; then
  echo "SITE_URL must start with https:// (got: $SITE_URL)." >&2
  exit 2
fi
case "$SITE_URL" in
  https://localhost*|https://127.*|https://\[::1\]*)
    echo "SITE_URL must be the public URL, not localhost." >&2
    exit 2
    ;;
esac

target="$NFS_TARGET"
[[ "$target" == */ ]] || target="${target}/"

# Safety: a remote destination must include the NFS web root path.
if [[ "$target" == *:* && "$target" != *:/home/public/* ]]; then
  echo "NFS_TARGET must point at the site web root, e.g. user_site@ssh.xyz1.nearlyfreespeech.net:/home/public/" >&2
  exit 2
fi

echo "→ Building for $SITE_URL"
SITE_URL="$SITE_URL" ./scripts/build.sh
if [[ ! -f public/index.html ]]; then
  echo "Build did not produce public/index.html; refusing to deploy." >&2
  exit 1
fi

rsync_args=(-az --delete --human-readable --itemize-changes --exclude=.DS_Store)
if [[ "$dry_run" -eq 1 ]]; then
  rsync_args+=(--dry-run)
fi

echo "→ Syncing public/ to $target"
rsync "${rsync_args[@]}" public/ "$target"

if [[ "$dry_run" -eq 1 ]]; then
  echo "Dry run complete; nothing was uploaded."
else
  echo "Deployed. Check $SITE_URL in a browser."
fi
