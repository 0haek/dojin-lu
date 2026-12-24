#!/usr/bin/env bash
# Back up the local-only original covers to NFS protected storage.
#
# Usage:
#   ./scripts/backup-covers.sh [--dry-run]
#
# Reads NFS_BACKUP_TARGET from .env.nfs or the environment. This is a manual,
# attended upload; NFS restricts unattended SSH activity.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

usage() {
  cat <<'EOF'
Usage: ./scripts/backup-covers.sh [--dry-run]

Mirrors catalogue/assets/covers/ to NFS_BACKUP_TARGET. Set a destination in
NFS protected storage, e.g.
  NFS_BACKUP_TARGET="yourlogin_yoursite@ssh.xyz1.nearlyfreespeech.net:/home/protected/covers/"

  --dry-run   show what rsync would change without uploading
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

if [[ -f .env.nfs ]]; then
  env_backup_target="${NFS_BACKUP_TARGET-}"
  set -a
  # shellcheck disable=SC1091
  source ./.env.nfs
  set +a
  [[ -n "$env_backup_target" ]] && NFS_BACKUP_TARGET="$env_backup_target"
fi

if [[ -z "${NFS_BACKUP_TARGET:-}" ]]; then
  echo "NFS_BACKUP_TARGET is not set. Add it to .env.nfs or the environment." >&2
  exit 2
fi
target="$NFS_BACKUP_TARGET"
[[ "$target" == */ ]] || target="${target}/"
if [[ "$target" == *:* && "$target" != *:/home/protected/* ]]; then
  echo "NFS_BACKUP_TARGET must point inside NFS protected storage, e.g. ...:/home/protected/covers/" >&2
  exit 2
fi
if [[ ! -d catalogue/assets/covers ]]; then
  echo "catalogue/assets/covers/ does not exist." >&2
  exit 1
fi

rsync_args=(-az --delete --human-readable --itemize-changes --exclude=.DS_Store --exclude=.gitkeep)
if [[ "$dry_run" -eq 1 ]]; then
  rsync_args+=(--dry-run)
fi

echo "→ Backing up catalogue/assets/covers/ to $target"
rsync "${rsync_args[@]}" catalogue/assets/covers/ "$target"
if [[ "$dry_run" -eq 1 ]]; then
  echo "Dry run complete; nothing was uploaded."
else
  echo "Cover backup complete."
fi
