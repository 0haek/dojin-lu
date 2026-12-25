# Deploying Dojin Lu on Cloudflare Workers

The public site is live at **<https://catalog.dojinlu.workers.dev/>**. It is a **static-assets Worker**: Hugo builds `public/` locally, and Cloudflare stores and serves those files from its global network. There is no server runtime, database, or Worker application code.

## How the hosting is set up

- **Cloudflare account workers.dev subdomain:** `dojinlu`
- **Worker name:** `catalog`
- **Worker URL:** `https://catalog.dojinlu.workers.dev/`
- **Source of the Worker config:** [`wrangler.jsonc`](../wrangler.jsonc)

Cloudflare workers.dev URLs always have the form `<worker-name>.<account-subdomain>.workers.dev`. That is why the address is **`catalog.dojinlu.workers.dev`**; the bare `dojinlu.workers.dev` cannot be assigned and does not resolve. The account subdomain is shared by all Workers in the account.

The former `www.dojinlu.workers.dev` Worker is kept as a small 301 redirect to `catalog.dojinlu.workers.dev`, preserving paths and query strings, so previously shared links continue to work.

The Worker config tells Cloudflare to:

- serve `public/` as static assets
- use `auto-trailing-slash` HTML handling, so `/comics/second-chance` redirects to `/comics/second-chance/`
- serve the top-level `404.html` with a 404 status for missing paths
- use the repository's `static/_headers` file for security and cache headers

There is no GitHub Pages workflow anymore. **GitHub Pages is not used for this site.** The old GitHub Pages deployment has been unpublished, and the previous Pages workflow was removed from the repository.

## Requirements

- **Hugo 0.167.0**
- **Python 3.10+**
- **Node.js with `npx`** (Wrangler is fetched through `npx`; the deploy script pins Wrangler `4.177.0`)
- A Cloudflare login that has access to the account holding the `dojinlu` workers.dev subdomain

## One-time Wrangler login

Wrangler keeps its own login, separate from the Cloudflare MCP connection used by DSH. From the repository root, run the helper once:

```bash
./scripts/wrangler-login.sh
```

The login opens a browser on this computer. Approve the Workers scopes. If the login times out, run it again and approve it while the command is waiting. Pass `--device` if the browser callback cannot reach this computer.

The helper stores credentials in the gitignored `.wrangler-home/` directory, and `deploy-cloudflare.sh` uses the same project-local state. That is why a login done in Terminal also lets the local editor's **Publish to Cloudflare** button work without a separate login. To confirm the session:

```bash
WRANGLER_HOME="$PWD/.wrangler-home" XDG_CONFIG_HOME="$PWD/.wrangler-home/config" \
  npx wrangler@4.177.0 whoami
```

Alternatively, provide a Cloudflare API token with **Workers Scripts: Edit** clearance as `CLOUDFLARE_API_TOKEN`; do not commit tokens to this repository. For the editor button, start the editor with that variable in its environment.

## Deploying

```bash
# Optional: confirm the build and show what Wrangler would do
./scripts/deploy-cloudflare.sh --dry-run

# Build and deploy
./scripts/deploy-cloudflare.sh
```

The script:

1. runs `scripts/build.sh` with `SITE_URL` set to `https://catalog.dojinlu.workers.dev` (override with `SITE_URL=...`);
2. runs `npx wrangler@4.177.0 deploy --config wrangler.jsonc`.

Wrangler uploads the assets, updates the Worker, and enables the workers.dev route. The site's HTML, CSS, JavaScript, images, sitemap, robots file, and headers are all part of `public/`. There is no separate image host.

You can also run the steps directly:

```bash
SITE_URL=https://catalog.dojinlu.workers.dev ./scripts/build.sh
npx wrangler@4.177.0 deploy --config wrangler.jsonc
```

Cloudflare's static-asset requests are free and unlimited on Workers, so this small catalog fits comfortably on the Workers Free plan. See [Workers static assets pricing](https://developers.cloudflare.com/workers/static-assets/) for the current limits.

## Covers and backups

`catalogue/assets/covers/` is **local-only**:

- It is listed in `.gitignore`; only `.gitkeep` is tracked.
- Covers stay in that folder on this Mac and are used by the editor, `new_comic.py`, and Hugo builds.
- `public/` contains the processed cover sizes and is uploaded by the deploy script.
- The full-size original cover files are **not** stored in Cloudflare Storage and are **not** in GitHub. Keep your own backup (Time Machine, encrypted external drive, or another private location) of `catalogue/assets/covers/` and `MEDIA/`.
- A fresh clone starts without covers; restore them from your backup before building or editing. The site will show cover placeholders if they are missing.

The old NFS backup script and deploy scripts have been removed from the repository.

## GitHub state after the hosting migration

- Cover images are no longer tracked in the repository; only `catalogue/assets/covers/.gitkeep` remains.
- The old cover files were removed from the repository's reachable Git history with a history rewrite; `main` was force-pushed. The old GitHub Pages deployment was unpublished and its old Actions artifacts were removed.
- The repository itself remains public and contains the code and Markdown catalog metadata. GitHub's own content policies still apply to that content and to any new uploads. Do not add cover files back to Git.
- The old `https://0haek.github.io/dojin-lu/` address is retired. The canonical public address is `https://catalog.dojinlu.workers.dev/`.

A history rewrite cannot guarantee that GitHub's internal storage has already garbage-collected every unreachable object. For maximum assurance, GitHub Support can purge old cached views/objects, or the repository can be recreated fresh from the current clean `main`.

## Updating content

1. Edit the catalog locally with the local editor (records, the About page, rich-text Admin Review with spoilers) or Obsidian; add covers locally under `catalogue/assets/covers/`.
2. Preview with `./scripts/dev.sh` and check changes.
3. Click **Publish to Cloudflare** in the local editor, or build and publish with `./scripts/deploy-cloudflare.sh`.
4. Commit and push only the Markdown/code changes — never the covers.

The local editor stays on `127.0.0.1:8765`. It is not deployed to Cloudflare.

### Publish from the local editor

With the local editor running (`python3 scripts/admin.py`), use the **Publish to Cloudflare** button in its top bar. It runs the same `scripts/deploy-cloudflare.sh` flow as a terminal deploy: validate, build for `https://catalog.dojinlu.workers.dev/`, and upload through Wrangler.

- If the open record or About page has unsaved changes, the editor saves it first; a validation error stops the publish.
- A dialog shows progress, the live URL on success, and the deployment log on failure.
- Publish is serialized, and it holds the vault write lock while the build snapshot is taken.
- It requires the one-time Wrangler login above. If Wrangler is not logged in, the dialog tells you to run `./scripts/wrangler-login.sh`.
- It publishes only to Cloudflare; it does not commit or push to Git.

See [EDITOR.md](EDITOR.md#publishing-from-the-editor) for the editor-side description.

## Optional custom domain

The site currently uses the workers.dev address. To use a custom domain later, add the domain to Cloudflare and attach it as a Worker custom domain in the Cloudflare dashboard (or with Wrangler); then set `SITE_URL` to that domain and redeploy. No custom domain is configured now.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Wrangler asks you to log in | Run `./scripts/wrangler-login.sh` and approve the Workers scopes. |
| The editor's Publish button says Wrangler is not logged in | Run `./scripts/wrangler-login.sh` in Terminal, then click Publish again. The editor's deploy uses the same project-local login. |
| Wrangler login times out | Run it again and complete the browser prompt while it waits; make sure the browser is on the same computer. |
| `Missing entry-point` or a config error | Keep `wrangler.jsonc` at the repository root; it deliberately has no `main` entry because this is an assets-only Worker. |
| Build fails on a missing cover | Restore `catalogue/assets/covers/` from your backup; covers are local-only and required for a build. |
| Links point to `localhost:1313` | Build through `./scripts/deploy-cloudflare.sh` (or pass `SITE_URL=https://catalog.dojinlu.workers.dev` to `build.sh`). |
| A record URL is 404 | Make sure the deploy finished after the last build, and use the trailing slash URL; `catalog.dojinlu.workers.dev` cannot be shortened to `dojinlu.workers.dev`. |
| Old GitHub Pages URL still loads | It should be unpublished; use `https://catalog.dojinlu.workers.dev/` as the canonical site. |
| New content does not appear | Confirm the upload succeeded, then hard-reload. Static assets are versioned/fingerprinted; HTML should revalidate. |
| Custom 404 or headers missing | Check that `404.html` and `_headers` exist in `public/` after the build; Workers handles them from `wrangler.jsonc`'s assets config. |

## Post-deploy checklist

- [ ] `https://catalog.dojinlu.workers.dev/` loads with the catalog.
- [ ] `https://www.dojinlu.workers.dev/` returns a 301 redirect to the `catalog` URL and keeps the path.
- [ ] All five cover images load.
- [ ] A record opens; `/comics/second-chance/` loads and `/comics/second-chance` redirects to it.
- [ ] An unknown path shows the custom 404 page.
- [ ] `/tags/`, `/authors/`, and the age gate/theme toggle work.
- [ ] CSS/JS load with long-lived cache headers; security headers are present.
- [ ] `https://0haek.github.io/dojin-lu/` no longer serves the catalog.
- [ ] `git ls-files catalogue/assets/covers` shows only `.gitkeep`.
- [ ] The editor's **Publish to Cloudflare** button reports success and links to the live site.

## Notes on adult content and hosting

Cloudflare's terms allow lawful content, and Cloudflare's community guidance states that legal adult content is permitted; you remain responsible for complying with applicable laws and age restrictions and for having the rights to distribute the images. The site's browser-side age gate is a courtesy, not legal age verification. Cloudflare's current policy on adult content is less explicit than some hosts, so re-check its terms if that changes.
