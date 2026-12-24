# Deploying Dojin Lu for free

The output in `public/` is a plain static site. Both recipes below use the same build command, so you can add preview deployments on one host and production on the other without changing the catalogue.

## Before the first deploy

1. Install **Hugo 0.167.0** locally and run `./scripts/build.sh` once. It should print `Catalog OK` and finish with a normal Hugo summary.
2. Preview with `./scripts/dev.sh` and visit `http://localhost:1313/`.
3. Read [catalogue/Start Here.md](../catalogue/Start%20Here.md), replace the demo records when ready, and choose your real site name.
4. Put the repository on GitHub (or GitLab; Cloudflare Pages supports both).

`scripts/build.sh` uses `SITE_URL` if set, then `CF_PAGES_URL`, otherwise the `baseURL` in `hugo.toml` (`http://localhost:1313/`). It strips any trailing slash and adds one. This is what makes GitHub project sites work.

## GitHub Pages

### One-time setup

1. Create an empty repository on GitHub.
2. From this folder, put the project on the `main` branch:

   ```bash
   git init -b main
   git add -A
   git commit -m "Initial comic catalogue"
   git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
   git push -u origin main
   ```

   The folder may already be a Git repository; if so, skip `git init` and add your remote.

3. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
4. Open the **Actions** tab and check that **Deploy to GitHub Pages** ran after the push. If it did not start, click **Deploy to GitHub Pages → Run workflow**.

The deployed URL will look like `https://YOUR-NAME.github.io/YOUR-REPO/`.

### What the workflow does

`.github/workflows/deploy-pages.yml`:

1. checks out the repository;
2. installs Python 3.12 and Hugo 0.167.0;
3. asks `actions/configure-pages` for the correct origin and any repository subpath;
4. runs `./scripts/build.sh` with `SITE_URL` set to that base URL;
5. uploads `public/` and deploys it with the official Pages actions.

All site URLs are built with Hugo’s `relURL` without a leading slash (or with `.RelPermalink`), so navigation, CSS, JavaScript, tag pages, and cover images stay inside `/YOUR-REPO/`. This was verified with a local subpath build at `/repo/`.

### Custom domain

After the first successful deploy, add the domain under **Settings → Pages → Custom domain**, follow GitHub’s DNS instructions, and enable **Enforce HTTPS**. The workflow’s next run uses the configured Pages base URL. If you keep using the default `github.io` address, no base-URL variable is needed.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Workflow never runs | The push must go to `main`; otherwise start it manually from the Actions tab. |
| “Get Pages site failed” / 404 deployment | **Settings → Pages → Source** must be **GitHub Actions**. |
| Links point to `localhost:1313` | `SITE_URL` was not passed. Use the included workflow rather than running plain `hugo` for deployment. |
| Build stops before finishing | The script exits non-zero on validation errors. Read the first `ERROR` lines, or run `python3 scripts/check_catalog.py` locally. |
| Images missing | Confirm they live under `catalogue/assets/`, and that Git LFS is not hiding large files. |
| Image added in Obsidian or the local editor but not shown | The `cover` property is relative to `catalogue/assets/` (`covers/file.jpg`, not `assets/covers/file.jpg`). Re-run `python3 scripts/check_catalog.py`. |
| Pages still show an old version | Actions deploys are near-instant but the browser/CDN can cache briefly. Try a hard refresh; confirm the latest workflow run succeeded. |

## Cloudflare Pages

### Connect the repository

1. In the Cloudflare dashboard go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Pick the repository containing the catalogue.
3. Configure the build:

   | Field | Value |
   | --- | --- |
   | Framework preset | None |
   | Build command | `./scripts/build.sh` |
   | Build output directory | `public` |
   | Environment variable | `HUGO_VERSION` = `0.167.0` |

4. Save and deploy. Cloudflare runs the build from the repository root and serves `public/`.

No Node version, package install, or `wrangler.toml` is needed. The helper scripts use Python 3, which is present in Cloudflare’s Pages build image.

### Previews, production, and custom domains

- Cloudflare sets `CF_PAGES_URL` for every deployment, including preview URLs. `build.sh` uses it automatically, so preview links and canonical URLs point at the right deployment.
- When you attach a custom domain, add a `SITE_URL` environment variable for the production branch and set it to `https://your-domain.example` (no trailing slash is fine). Redeploy after changing it.
- A build command of `bash scripts/build.sh` is a safe alternative if your Git client ever drops the executable bit.

### Cloudflare-specific extras

- `static/_headers` sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and long-lived caching for the fingerprinted CSS/JS. GitHub Pages ignores this file; both hosts are fine with it.
- If the build log says `hugo: command not found`, add the `HUGO_VERSION` variable (or use the build image’s pinned version by setting it to the version the log reports).
- If the build log stops at `Catalog OK` followed by an `ERROR`, fix the validation message and push again.

## Any other static host

Run:

```bash
SITE_URL=https://your-domain.example ./scripts/build.sh
```

Then upload **the contents of `public/`** to any static host (Netlify, Render, an object bucket, or a local web root). Set the host to serve `404.html` for missing paths so the custom “Page not found” page is used. A generic Python file server will not do that automatically.

## Post-deploy checklist

- [ ] Home page loads at the public URL as the catalogue itself, with the filter rail and five sample cover cards.
- [ ] A record page opens from a card title or cover.
- [ ] Cover images and the fingerprinted CSS/JS load (check the Network panel for 404s). Each demo record shows the full-frame original photograph, with no “View collection photograph” panel.
- [ ] On the catalogue, `fandom/arknights` returns two sample records; adding `theme/fantasy` keeps two; clicking `not` on `trait/blindfold` leaves one (`Second Chance`).
- [ ] The filtered URL reloads with the same filters and counts.
- [ ] `/tags/` lists 43 sample tags and the search box filters them; `B5` appears under **Format** on `/tags/` and the catalogue filter.
- [ ] `/authors/` lists four authors; opening **Sarasenia** shows the two Sarasenia records, and author names on cards and record pages link there.
- [ ] The header’s theme button switches every page between light and dark; the choice survives navigation, and the age gate stays readable in both.
- [ ] On a narrow window, **Filters** opens the drawer and **Menu** opens the navigation panel.
- [ ] A record’s **Admin Review** section shows the note text.
- [ ] An unknown URL shows the custom “Page not found” 404 on GitHub Pages/Cloudflare.
- [ ] The old sample notices are gone after you set `sample: false` on real records.

## A note about static hosting limits

Cloudflare Pages and GitHub Pages services change occasionally. The build itself does not depend on any platform API: it only needs Hugo and a folder of files. If a host changes its dashboard labels, keep the same build command/output directory and you can move between hosts without touching the catalogue.
