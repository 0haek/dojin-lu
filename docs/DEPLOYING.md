# Deploying Dojin Lu on NearlyFreeSpeech.NET

The public site is a plain static folder: `public/`. NearlyFreeSpeech.NET (NFS) hosts that folder, and no server-side runtime is needed. You build on your Mac and mirror the result over SSH with rsync. The catalogue's cover images are kept local and deployed with the site; they are never committed to GitHub.

This replaces the old GitHub Pages / Cloudflare setup. The migration branch removes the Pages workflow, and GitHub Pages is legacy until the cutover steps at the end of this guide are complete.

## How it fits together

```text
local Mac
  catalogue/ + covers/          local-only originals (ignored by Git)
  scripts/admin.py              local editor, 127.0.0.1 only
          │
          ▼
  ./scripts/deploy-nfs.sh       build with SITE_URL, then rsync public/
          │
          ▼
NFS  /home/public/              HTML, CSS, JS, generated cover sizes
     /home/protected/covers/    optional offsite backup of the originals
```

- **Hugo** renders the site locally. NFS does not need Hugo, Python, Node, or a build service.
- **The local editor** stays on `127.0.0.1:8765`. Never deploy `scripts/admin.py` to NFS.
- **Covers** in `catalogue/assets/covers/` are ignored by Git. The build needs them locally; without them `check_catalog.py` stops the build and records show the “No image yet” placeholder.
- **Deployment is manual and attended.** NFS allows SSH/rsync; for key access, add your public key to your NFS membership keychain. NFS restricts unattended SSH use, so don't turn this into a background auto-deploy.

## One-time NFS setup

1. **Create the site** in the NFS member interface. A personal, non-revenue catalogue normally fits the **Non-Production** plan; choose **Production** if you want the full plan. Record the site's **short name**.
2. On the site information panel, open **SSH/SFTP Information**. Note the username (`member_site`), hostname, and that the web root is **`/home/public/`**.
3. **Add a domain alias** (optional). You can use the free `shortname.nfshost.com` address; custom domains need a DNS setup. TLS is automatic for sites created since May 2024; allow a few minutes after adding an alias.
4. **Add an SSH key.** Make an Ed25519 key if you don't have one:

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_nfs -C "dojin-lu-nfs"
   cat ~/.ssh/id_ed25519_nfs.pub
   ```

   Paste the public key into the keychain on the NFS **Profile** tab. Test the login:

   ```bash
   ssh -i ~/.ssh/id_ed25519_nfs member_site@ssh.xyz1.nearlyfreespeech.net
   ```

   Use the actual hostname shown in your site panel. The web root should be `/home/public`. Type `exit` to return.
5. **Configure the deploy locally**:

   ```bash
   cp .env.nfs.example .env.nfs
   ```

   Fill in `SITE_URL` (the public URL, no trailing slash required) and `NFS_TARGET` (the SSH destination plus `/home/public/`). `.env.nfs` is gitignored. If your key isn't loaded in the SSH agent, set `RSYNC_RSH` as shown in the example.

## Deploying

```bash
# Build and preview the rsync changes without uploading
./scripts/deploy-nfs.sh --dry-run

# Build and upload
./scripts/deploy-nfs.sh
```

The script runs `scripts/build.sh` with `SITE_URL`, then rsyncs `public/` to `NFS_TARGET` with `--delete`. That removes stale pages and old image variants from the NFS web root. It does **not** touch `/home/protected/`.

It deliberately refuses a missing/localhost `SITE_URL` or a remote target that doesn't include `/home/public/`. If the build fails, nothing is uploaded.

After the first upload, open `SITE_URL` in a browser. A new alias or certificate can take a few minutes to become active.

## Cover images and backups

`catalogue/assets/covers/` is **local-only**:

- It is listed in `.gitignore`; only `.gitkeep` is tracked.
- Covers still live in that folder on this Mac and are used by the editor, `new_comic.py`, and Hugo builds.
- `git push` never includes them. A fresh clone starts without covers; restore them from backup before building.
- The built site's processed images are in `public/` and are uploaded by `deploy-nfs.sh`.

NFS's `/home/protected/` directory is not web-accessible and is a good offsite copy for the originals. Add this line to `.env.nfs`:

```bash
NFS_BACKUP_TARGET="member_site@ssh.xyz1.nearlyfreespeech.net:/home/protected/covers/"
```

Then run:

```bash
./scripts/backup-covers.sh --dry-run
./scripts/backup-covers.sh
```

Also keep a local backup if the photos matter to you: once covers are out of Git, losing this Mac's `assets/covers/` folder would mean re-importing every original.

## Cutover checklist

The migration branch is local. Do not merge or push it until the NFS site has been tested and you're ready to stop using GitHub Pages.

1. **Deploy to NFS** and verify the site at its `*.nfshost.com` address (or custom domain).
2. **Verify the content**: catalogue pages, covers, tag/author pages, display fonts, light/dark mode, and the 18+ gate.
3. **Move the site out of GitHub's public history.** The covers are still in old commits in `0haek/dojin-lu`; removing them from the current tree does not erase history. Pick one:
   - **Clean repository (recommended):** create a fresh GitHub repository from a clean tree with no cover images, push that, and retire the old repository/Pages site. This also removes the old Git history that contained the covers.
   - **Rewrite history:** if you must keep the existing repo, remove `catalogue/assets/covers` from all commits with a history-rewrite tool such as `git filter-repo`, force-push the rewritten `main`, and ask GitHub to purge cached views of the old commits. Commit hashes will change.
4. **Stop GitHub Pages.** Removing the workflow stops new deployments, but the last Pages deployment can remain live. In the repository, open **Settings → Pages → Unpublish site** (or retire the repository entirely). Confirm the old `github.io` URL no longer serves the catalogue.
5. **Merge the migration branch into `main`** (or use the clean repo as the new source of truth) and make the GitHub repository private if you want the catalogue metadata kept out of public view. GitHub's adult-content rules apply to the repository as well as Pages; a private repo is not a free pass, so a code-only repository is the safest split.
6. **Update the live link** in `README.md` and `docs/` to the NFS address.

The migration branch keeps the site source and deployment script. Keeping `main` and the old Pages site alive until the NFS version is verified avoids a broken cutover.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `Permission denied (publickey)` | Is the public key added to the NFS Profile keychain? Is the username the site username (`member_site`), not the member login? |
| `Host key verification failed` | Confirm the SSH hostname from the NFS site panel and accept its fingerprint on first connection. |
| `NFS_TARGET must point at the site web root` | Use the full destination, e.g. `member_site@ssh.xyz1.nearlyfreespeech.net:/home/public/`. |
| `Missing SITE_URL or NFS_TARGET` | Copy `.env.nfs.example` to `.env.nfs` and fill in the values; environment variables override the file. |
| `ERROR` from the build | Fix the vault check first: `python3 scripts/check_catalog.py`; a missing local cover stops the deploy. |
| Site loads but links point to `localhost` | `SITE_URL` was missing or wrong. Re-run `./scripts/deploy-nfs.sh`. |
| Images 404 or show “No image yet” | Covers must exist locally in `catalogue/assets/covers/`; restore from backup and redeploy. |
| Changes don't appear | Confirm rsync succeeded, then hard-refresh. NFS may cache briefly. |
| Pages still up after removing the workflow | The old deployment persists until you unpublish Pages or retire the repository. |

## Post-deploy checklist

- [ ] Home page loads at the NFS public URL as the catalogue itself.
- [ ] All covers load, including generated responsive images; no “No image yet” placeholders.
- [ ] Filter, search, sort, and the tag/author pages work; `/tags/` and `/authors/` load.
- [ ] A record page opens, with the current humanist sans field labels and only the adult caption where `content/r18` is set.
- [ ] Light/dark toggle works; age gate appears for a fresh browser profile.
- [ ] An unknown URL shows the custom `404.html` page.
- [ ] `/home/protected/covers/` has the original covers if you enabled backups.
- [ ] `0haek.github.io/dojin-lu/` no longer serves the catalogue after cutover.
- [ ] `README.md` and `docs/` point to the NFS URL.

## Notes about hosting

NFS is shared, pay-as-you-go hosting: the site is billed by the day plus storage. For this small static catalogue the non-production plan is about $0.01/day plus roughly a cent a month for storage; bandwidth is currently not billed beyond the daily base allowance. See [NFS website pricing](https://www.nearlyfreespeech.net/services/hosting) for current rates and site type rules.

NFS permits adult content, but you are responsible for complying with applicable laws and age restrictions and for having the right to distribute the images. The catalogue's browser-side age gate is a courtesy, not legal age verification.
