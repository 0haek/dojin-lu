# Dojin Lu — a Hugo + Obsidian comic catalogue

![Dojin Lu catalogue](docs/screenshots/home.jpg)

A static, faceted catalogue for a personal doujinshi and fan-comic collection. The library lives in a folder of Markdown notes you can open in Obsidian; Hugo turns that same folder into a fast, free-to-host website. The front page is the catalogue itself: filters on the left, a dense cover grid on the right, no landing-page preamble.

This repository contains a working prototype with five demo records based on the sample covers. All five are flagged as **demo records** in both the vault and the site. The unedited originals in `MEDIA/` are kept local-only.

**Live site:** <https://0haek.github.io/dojin-lu/> · **Repository:** <https://github.com/0haek/dojin-lu>

## What is already here

- **Catalogue front page** with live search, a sticky facet rail, include/exclude logic, sort, grid/list views, empty state, and shareable URL state. `/comics/` renders the same catalogue as an alias for old links.
- **Tag system** with `group/slug` namespaced tags, per-group colours, descriptions, a searchable tag index, individual tag pages, and co-occurrence counts for related tags.
- **Author pages** at `/authors/` and `/authors/<slug>/`; author names on cards and records link to a page listing every work by that author.
- **Comic records** with a cover, readable metadata, grouped tags, an **Admin Review** section, an optional collection photograph, related records, and previous/next navigation.
- **18+ age gate** stored in the browser, with a working no-JavaScript fallback for entering; a static site cannot enforce age verification server-side.
- **Obsidian vault** in `catalogue/` with templates, property types, a vault guide, a tag workbook, and a paper-toned editor snippet.
- **Zero-dependency helpers** for scaffolding notes, validating the vault, ingesting images (and stripping EXIF where Pillow or ImageMagick is available), and building.
- **Deployment** ready for GitHub Pages and Cloudflare Pages, including a GitHub Actions workflow and subpath-safe URLs.
- **No webfonts.** Text uses the operating system's standard sans-serif stack, with a system monospace stack for keys and small labels. No CDN, analytics, database, or client framework.
- **Light and dark themes** with a persistent header toggle that works on every page; the first visit follows the reader's system preference.
- Fingerprinted CSS and JavaScript URLs, so a browser cache cannot mix an old stylesheet with new HTML.

## Screenshots

| Catalogue, filtered | Record |
| --- | --- |
| ![Catalogue with filters](docs/screenshots/catalogue.jpg) | ![Comic record](docs/screenshots/detail.jpg) |
| **Tags** | **Authors** |
| ![Tags](docs/screenshots/tags.jpg) | ![Authors index](docs/screenshots/authors.jpg) |
| **Mobile catalogue** | **Author page** |
| ![Mobile catalogue](docs/screenshots/mobile-catalogue.jpg) | ![Author page](docs/screenshots/author.jpg) |
| **Catalogue, dark mode** | **Record, dark mode** |
| ![Catalogue in dark mode](docs/screenshots/dark-home.jpg) | ![Comic record in dark mode](docs/screenshots/dark-record.jpg) |

## Quick start

Requirements: **Hugo 0.167.0** (the version this was built and tested with) and **Python 3.10+** for the validation/helper scripts. There is no Node build step and no theme to install.

```bash
# preview at http://localhost:1313/
./scripts/dev.sh

# or plain Hugo, without the pre-build catalog check
hugo server --baseURL http://localhost:1313/

# production build into public/
./scripts/build.sh
```

If the scripts are not executable after unzipping, run them with `bash scripts/dev.sh` and `bash scripts/build.sh`.

The first visit shows the age screen; after accepting, that choice is stored only in that browser. The age gate is a courtesy, not access control.

If a tab still shows an older layout, hard-reload it once (`Cmd+Shift+R` / `Ctrl+Shift+R`). CSS and JavaScript URLs are fingerprinted so this should not persist. Do not open `public/index.html` straight from Finder — serve the site over HTTP with `./scripts/dev.sh` (or `hugo server`), otherwise root-relative links cannot resolve.

## The easiest way to update the catalogue

The short version: **edit the vault in Obsidian, then commit and push.**

1. Open the **`catalogue/` folder** — not the repository root — as a vault in Obsidian.
2. Read [Start Here](catalogue/Start%20Here.md) once. It is the in-vault walkthrough.
3. Create a note in `content/comics/` using the **Comic** template (`Templates/Comic.md`).
   - Name the file in lowercase-with-hyphens. `my-new-comic.md` becomes `/comics/my-new-comic/`.
   - Fill in `title`, `date`, `authors`, `summary`, and `tags`.
   - Add a cover to `assets/covers/` and set the `cover` property to `covers/<filename>` (relative to `catalogue/assets/`, not including `assets/`).
   - Write the note text below the frontmatter. That text becomes the **Admin Review** section on the site.
4. Preview locally with `./scripts/dev.sh` if you want to check it before pushing.
5. Commit the changed files and push to `main`. The included GitHub Actions workflow — or a connected Cloudflare Pages project — rebuilds and publishes the site.

**Even faster for a new work with a cover photo already on disk:**

```bash
python3 scripts/new_comic.py "My New Comic" \
  --author "Circle Name" \
  --cover "/path/to/cover.jpg" \
  --tags "format/doujinshi,content/r18"
```

That creates the note and converts/copies the cover into `assets/covers/`. Then open the vault in Obsidian to add tags, summary, and the Admin Review text. Use `--help` for all flags and `--dry-run` to see what it would write.

For pushing without a terminal, use **GitHub Desktop** (or the community Obsidian Git plugin). You do not need to touch `public/` — it is generated output and is ignored by Git.

> **Three things that trip people up**
> - Only the `tags` **property** counts for the catalogue. A `#tag` typed into the note body is just text.
> - Use `release_date` for a comic’s publication date. Do **not** create a `published:` field: Hugo reserves it and silently treats the page as a draft. `date` is the day you filed the record.
> - A tag key is `group/slug` — lowercase, hyphens instead of spaces, one slash. Keep slugs stable; they are in the URL.

The build runs `scripts/check_catalog.py` first. It stops on malformed tags, missing cover files, reserved fields, bad dates, and ratings outside 0–5, and warns about undescribed tags and other things worth fixing.

## Record fields

Everything is plain YAML frontmatter. Blank is a valid value: the site prints “Not recorded” rather than inventing a detail.

| Property | Required | Purpose |
| --- | --- | --- |
| `title` | yes | Display title and page title. |
| `date` | yes | Filed/catalogued date, `YYYY-MM-DD`. Used for “Newest filed”. |
| `tags` | yes | List of `group/slug` keys. |
| `authors` | recommended | List of artists, circles, or credits as printed. Each name gets an author page. |
| `cover` | recommended | Image path relative to `catalogue/assets/`, e.g. `covers/my-cover.jpg`. |
| `photo` | no | Optional collection photograph, e.g. `photos/my-photo.jpg`. |
| `summary` | no | One or two sentences for the record page and meta description. |
| `series`, `series_index` | no | Series name and position. |
| `release_date` | no | Publication date of the work, `YYYY-MM-DD`. |
| `pages`, `language`, `condition` | no | Physical-copy details. |
| `read_status`, `rating` | no | e.g. `unread`, `read`, `reading`; rating 0–5. |
| `catalog_id` | no | Human-facing record number, shown as “Record 003”. |
| `adult` | no | `true`/`false`; controls the 18+ badge and age line. Defaults to `true` in the template. |
| `sample` | no | `true` adds the “Demo record” notices. Remove or set false for real entries. |
| `weight` | no | Shelf order, lower first. Defaults to 100. |
| `body` | no | Markdown below the frontmatter becomes the Admin Review section. |

## How the tags work

The starter vocabulary has **44 tags across seven groups**:

| Group | Count | Examples |
| --- | ---: | --- |
| `fandom` | 3 | `fandom/arknights`, `fandom/love-and-deepspace`, `fandom/original` |
| `character` | 6 | `character/silverash`, `character/zayne`, `character/teacher` |
| `pairing` | 2 | `pairing/silverash-x-doctor`, `pairing/zayne-x-mc-x-caleb` |
| `theme` | 4 | `theme/fantasy`, `theme/romance`, `theme/school-life` |
| `trait` | 21 | `trait/glasses`, `trait/animal-ears`, `trait/hijab` |
| `content` | 4 | `content/r18`, `content/hetero`, `content/solo-female` |
| `format` | 4 | `format/doujinshi`, `format/fanbook`, `format/series` |

On the catalogue page:

- tags **within the same group** combine with **OR** (Arknights *or* Love and Deepspace);
- **different groups** combine with **AND** (Arknights *and* Fantasy);
- the small **`not`** button excludes a tag;
- filters, search, sort, and layout are written to the URL so a filtered view can be bookmarked or shared.

Tag definitions live in [catalogue/data/taxonomy.yaml](catalogue/data/taxonomy.yaml): label, one-sentence description, group, and order. The human-friendly map is [Tag Workbook](catalogue/Tag%20Workbook.md). To add a tag, use its key in a note and add a matching entry under `tags:` in the YAML. The filter rail, chip colour, Tags index row, and `/tags/group/slug/` page appear on the next build. Unknown tags still work, but fall into the “Other tags” group until described.

New groups need one entry in `groups:` in that YAML plus matching `.group-bar--<key>` and `.tag-chip--<key>` colour rules in `catalogue/assets/css/main.css`. The vault guide covers this.

### Authors

Authors are a separate taxonomy from tags and use the same name-matching idea: put the printed credit in the `authors` list, using the same spelling for every work by that person or circle.

```yaml
authors:
  - "Sarasenia"
```

That creates `/authors/sarasenia/`, containing every catalogue record whose `authors` list includes “Sarasenia”. The index at `/authors/` lists all authors and their work counts. Author names on cover cards and record pages link there. For multiple credits on one work, add more list items and repeat `--author` in the helper.

## Project map

```text
catalogue/                    Obsidian vault + Hugo source for content
├── Start Here.md             in-vault update guide
├── Tag Workbook.md           human-readable tag cheat sheet
├── Templates/Comic.md        Obsidian template
├── .obsidian/                app settings, property types, CSS snippet
├── content/
│   ├── _index.md             site description for the home page
│   ├── about.md              public-facing About page
│   ├── comics/               5 demo records + catalogue-alias intro
│   ├── tags/_index.md        Tags page description
│   └── authors/_index.md     Authors page description
├── data/taxonomy.yaml        groups, labels, descriptions
└── assets/
    ├── covers/               rectified catalogue covers
    ├── photos/               optimised collection photographs
    ├── css/main.css          source stylesheet (minified + fingerprinted by Hugo)
    └── js/app.js             age gate, search, facets, URL state, tag search

layouts/                      Hugo templates (no theme)
static/og-card.png            social share card
scripts/
├── check_catalog.py          no-dependency vault validation
├── new_comic.py              scaffold a record + ingest a cover
├── build.sh                  validate, then build with the right base URL
└── dev.sh                    validate, then run the local Hugo server
.github/workflows/deploy-pages.yml
hugo.toml                     site settings (Obsidian path, labels, options)
MEDIA/                        original camera samples, local only (ignored by Git)
```

The about page and section descriptions are Markdown notes in the vault. The catalogue interface lives in `layouts/_partials/catalog-browser.html`; its labels and controls are in the templates.

## Deployment

Both free hosts work with the same repository and the same build script. No secrets, server, or database are needed.

### GitHub Pages

1. Create a repository and push this folder to `main`.
2. In **Settings → Pages → Build and deployment**, choose **Source: GitHub Actions**.
3. Pushing to `main` (or running **Deploy to GitHub Pages** from the Actions tab) builds and deploys the site.

The workflow runs `./scripts/build.sh`, passing `configure-pages`’s base URL so links work under `https://<user>.github.io/<repo>/`. A custom domain set in Pages settings is picked up on the next run.

### Cloudflare Pages

Connect the repository and use:

| Setting | Value |
| --- | --- |
| Build command | `./scripts/build.sh` |
| Output directory | `public` |
| Environment variable | `HUGO_VERSION=0.167.0` |

Cloudflare supplies `CF_PAGES_URL`, which `build.sh` uses automatically for production and preview URLs. If you attach a custom domain, add `SITE_URL=https://your.domain` as an environment variable so canonical/social URLs use it.

Full checklists, custom-domain notes, and troubleshooting are in [docs/DEPLOYING.md](docs/DEPLOYING.md). A subpath build was also verified locally against the live site URLs used by GitHub Pages project sites.

## Before you go public

- **Pick the real name.** “Dojin Lu” is the working name from the folder. Change `title`, `description`, `tagline`, `author`, and the footer wording in `hugo.toml`; update the brand text in `layouts/_partials/header.html` and `layouts/_partials/footer.html`. The header icon is the supplied image (`static/apple-touch-icon.png`); the share card has its own `DL` mark.
- **Refresh the share card.** `static/og-card.png` is a static 1200×630 image. Replace it with any image of the same size (and filename) when your name or branding changes.
- **Replace or complete the five demo records** and set `sample: false` in each, or delete them and their covers. The tag vocabulary is a light demo set drawn from the covers plus a couple of creator/fandom lookups — not a deep bibliographic backfill. Treat creator credits and the partly obscured `BATORY` title as provisional and check colophons. The `Good Teacher 4` creator “Nodo” is from public listings rather than the photographed cover.
- **Review the content and legal position.** The sample covers belong to their respective creators. No downloads are hosted; the site is a catalogue with commentary. Decide whether a license and a takedown/contact route suit your public instance. No licence has been chosen for this code.
- **Remember the gate is not security.** Everything in the published site can be read by anyone with its URL.
- **Keep private information out of the vault.** Anything written in a note is published. Images copied by `new_comic.py` are converted and stripped of EXIF when Pillow or ImageMagick is available; the demo assets were processed the same way. The original camera files stay local-only in `MEDIA/`, which is excluded from Git via `.gitignore`.

## Prototype notes and limits

- The five records are **demo data**; all use `sample: true`.
- Search and facets are client-side over the rendered cards. That stays smooth for a personal shelf of a few hundred works. For a very large collection, move the same `data-*` contract to a JSON search index or add server-side pagination.
- The age gate is enforced visually and by localStorage only. It is not suitable as a compliance or access-control mechanism.
- There is no in-browser editor or write API by design: Obsidian/Markdown + Git is the source of truth. There is no PDF/archive reader and no file downloads.
- There are no webfonts or runtime third-party requests; the interface uses standard system sans-serif and monospace stacks.
- The site was tested locally in current Chromium (headless) at desktop and mobile sizes, including keyboard search, facet combinations, exclusion, URL hydration, author pages and links, light/dark theme switching and persistence, mobile filter drawer, mobile menu, tag search, the no-JavaScript age fallback, and a GitHub-Pages-style subpath build. It is deployed at GitHub Pages.

## Credits and licences

- Built with [Hugo](https://gohugo.io/) and [Obsidian](https://obsidian.md/).
- Typography: the operating system’s standard sans-serif and monospace stacks; no webfonts are loaded.
- Interface copy, layout, and code were created for this prototype.
- Sample cover art and characters remain the property of their respective creators.
