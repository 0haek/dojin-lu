# Dojin Lu — a Hugo + Obsidian comic catalog

![Dojin Lu catalog](docs/screenshots/home.jpg)

A static, faceted catalog for a personal doujinshi and fan-comic collection. The library lives in a folder of Markdown notes you can open in Obsidian; Hugo turns that same folder into a fast static website. The front page is the catalog itself: filters on the left, a dense cover grid on the right, no landing-page preamble.

This repository contains a working prototype with five records based on the sample covers. Four are flagged as **demo records** in both the vault and the site; `BATHORY` has been corrected and marked `sample: false`. The unedited originals in `MEDIA/` stay local-only; the full-frame, EXIF-stripped working covers in `catalogue/assets/covers/` are also local-only (ignored by Git) and are deployed with the built site.

**Live site:** <https://catalog.dojinlu.workers.dev/> · **Repository:** <https://github.com/0haek/dojin-lu>

## What is already here

- **Catalog front page** with live search, a sticky facet rail, include/exclude logic, sort, grid/list views, empty state, and shareable URL state. `/comics/` renders the same catalog as an alias for old links.
- **Tag system** with `group/slug` namespaced tags, per-group colours, descriptions, a searchable tag index, individual tag pages, and co-occurrence counts for related tags.
- **Author pages** at `/authors/` and `/authors/<slug>/`; author names on cards and records link to a page listing every work by that author.
- **Comic records** with a full-frame original image, readable metadata, grouped tags, a rich-text **Admin Review** section with click-to-reveal spoiler tags, related records, and previous/next navigation. The image is the original photograph, not a cropped cover — and there is no separate photograph panel.
- **18+ age gate** stored in the browser, with a working no-JavaScript fallback for entering; a static site cannot enforce age verification server-side. The 18+ labels follow the `content/r18` content note — they are not a platform flag.
- **Obsidian vault** in `catalogue/` with templates, property types, a vault guide, a tag workbook, and a paper-toned editor snippet.
- **Local editor** on `127.0.0.1:8765` for adding records, batch-importing cover images, replacing original images, choosing tags, writing rich-text Admin Review notes with spoilers, editing the About page, and editing every record field without bouncing through Obsidian. It is loopback-only and not part of the published site.
- **Zero-dependency helpers** for scaffolding notes, validating the vault, ingesting images at full frame with EXIF stripped (Pillow or ImageMagick required), and building.
- **Deployment** to Cloudflare Workers static assets by local build + Wrangler; covers stay out of Git and no CI host is needed.
- **No webfonts.** Text uses the operating system's standard sans-serif stack, with a system monospace stack for keys and small labels. No analytics, database, or client framework; the static site is served through Cloudflare's CDN.
- **Light and dark themes** with a persistent header toggle that works on every page; the first visit follows the reader's system preference.
- Fingerprinted CSS and JavaScript URLs, so a browser cache cannot mix an old stylesheet with new HTML.

## Screenshots

Cover art is replaced with a neutral **Cover redacted** placeholder in these documentation screenshots.

| Catalog, filtered | Record |
| --- | --- |
| ![Catalog with filters](docs/screenshots/catalogue.jpg) | ![Comic record](docs/screenshots/detail.jpg) |
| **Tags** | **Authors** |
| ![Tags](docs/screenshots/tags.jpg) | ![Authors index](docs/screenshots/authors.jpg) |
| **Mobile catalog** | **Author page** |
| ![Mobile catalog](docs/screenshots/mobile-catalogue.jpg) | ![Author page](docs/screenshots/author.jpg) |
| **Catalog, dark mode** | **Record, dark mode** |
| ![Catalog in dark mode](docs/screenshots/dark-home.jpg) | ![Comic record in dark mode](docs/screenshots/dark-record.jpg) |

## Quick start

Requirements: **Hugo 0.167.0** (the version this was built and tested with) and **Python 3.10+** for the validation/helper scripts. Installing images through the local editor or `new_comic.py` also needs **ImageMagick** (`magick`) or **Pillow** so EXIF can be stripped. **Node.js/npx** is needed only for Wrangler when deploying; run `./scripts/wrangler-login.sh` once after cloning before the first publish. There is no Node build step and no theme to install.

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

## Updating the catalog

There are two ways in. Both write the same plain Markdown in `catalogue/`; nothing is stored in a database.

### Local editor (recommended for day-to-day)

From the repository root:

```bash
# Terminal 1 — editor at http://127.0.0.1:8765/
python3 scripts/admin.py

# Terminal 2 — optional live preview at http://localhost:1313/
./scripts/dev.sh
```

Open <http://127.0.0.1:8765/>. The editor opens on an **All records** table — a 3:4 preview thumbnail is the first column, followed by shelf location, title, authors, tags, and filed date. Search the table, press **+ New record**, or click any row to edit. The **Dojin Lu** mark at top left and **← All records** both return to the table. Inside a record, the left rail switches records. You can replace the original image (drag it onto the preview or use **Choose image…**), edit every field, write the Admin Review in the rich text editor, and add tags by typing into **Add a tag**: existing labels or `group/slug` keys are matched, and anything unmatched becomes a new tag in the selected group. The **Flags** section is platform-only: **Demo record** and **Hide from main catalog**. Saving runs the same validator as the build and rolls the note/image change back if the vault check fails. Deleting a record removes its note and image. **Reload from disk** picks up edits made elsewhere. The **File slug** names the Markdown/cover files; the read-only **Public URL** is generated from the title.

**Batch add images** on the landing page lets you select several cover files at once. Each file becomes a hidden draft record — title from the filename, the next numeric shelf location, the default Format tags (`format/doujinshi`, `format/b5`), and your uploaded image. No content note is assumed. Edit each draft's details and uncheck **Hide from main catalog** when it is ready.

**Edit about** (top bar or sidebar) opens the About page's title, description, and body in the editor. Its body uses the same rich-text toolbar; saving writes `catalogue/content/about.md`.

The Admin Review and About body use a visual editor with **bold**, *italic*, strikethrough, inline code, headings, blockquotes, lists, links, and **Spoiler**. The **Markdown** toggle shows the underlying source. Spoilers are stored as the shortcode `{{< spoiler >}}…{{< /spoiler >}}` and appear on the public site as a hidden bar that reveals on click or Enter. The rich-text libraries are vendored under `admin/vendor/` (marked and Turndown, both MIT), so the editor still makes no external requests.

The top-bar **Publish to Cloudflare** button validates the vault, builds the site, and uploads it to <https://catalog.dojinlu.workers.dev/> without leaving the editor. If the open record or About page has unsaved changes, it saves them first. A dialog shows progress, the result, and the deployment log; the first publish needs the one-time Wrangler login. See [Publishing from the editor](docs/EDITOR.md#publishing-from-the-editor).

The editor is loopback-only (`127.0.0.1`), refuses cross-origin writes, and is not part of the Hugo build or deployed site. Uploaded images keep their original dimensions and full frame; EXIF metadata is stripped using ImageMagick or Pillow. If neither is available, uploads are refused rather than saved with location metadata. Covers the editor writes stay in `catalogue/assets/covers/` and are never committed; publish them with the **Publish to Cloudflare** button or `scripts/deploy-cloudflare.sh` and keep your own backup. The complete guide is [docs/EDITOR.md](docs/EDITOR.md).

![Local editor — all records table](docs/screenshots/editor.jpg)

### Editing the vault in Obsidian

The Obsidian vault remains the source of truth for content.

1. Open the **`catalogue/` folder** — not the repository root — as a vault in Obsidian.
2. Read [Start Here](catalogue/Start%20Here.md) once. It is the in-vault walkthrough.
3. Create a note in `content/comics/` using the **Comic** template (`Templates/Comic.md`).
   - Name the file in lowercase-with-hyphens for tidy file names. The public URL is generated from the title — for example “My New Comic” becomes `/comics/my-new-comic/`. The editor shows it in the read-only **Public URL** field.
   - Fill in `title`, `date`, `authors`, and `tags`.
   - Put the **original** image in `assets/covers/` and set `cover` to `covers/<filename>` (relative to `catalogue/assets/`, not including `assets/`). There is no separate photo property or collection-photo panel.
   - Write the note text below the frontmatter. That text becomes the **Admin Review** section on the site. Standard Markdown works; `{{< spoiler >}}…{{< /spoiler >}}` hides text until clicked (the local editor's **Spoiler** button inserts it).
4. Preview locally with `./scripts/dev.sh` if you want to check it before pushing.
5. Build/preview locally, then click **Publish to Cloudflare** in the local editor or run `./scripts/deploy-cloudflare.sh` to publish. Commit and push note/code changes if you keep a GitHub history — but never commit the cover images.

### Faster route for a new work

If the original image is already on disk, let the helper make the note and copy the full-frame image:

```bash
python3 scripts/new_comic.py "My New Comic" \
  --author "Circle Name" \
  --cover "/path/to/photo.jpg" \
  --tags "format/doujinshi,format/b5,content/r18"
```

That creates the note and copies the image into `assets/covers/` with EXIF stripped and the full frame kept. Then open the note in Obsidian or the local editor to add tags and the Admin Review text. Use `--help` for all flags and `--dry-run` to see what it would write.

For source commits without a terminal, use **GitHub Desktop** (or the community Obsidian Git plugin). Deployment is the **Publish to Cloudflare** button in the local editor, or the terminal command `./scripts/deploy-cloudflare.sh`. You do not need to touch `public/` — it is generated output and is ignored by Git.

> **Three things that trip people up**
> - Only the `tags` **property** counts for the catalog. A `#tag` typed into the note body is just text.
> - Do **not** create a `published:` field: Hugo reserves it and silently treats the page as a draft. `date` is the day you filed the record.
> - A tag key is `group/slug` — lowercase, hyphens instead of spaces, one slash. Keep slugs stable; they are in the URL.

The build runs `scripts/check_catalog.py` first. It stops on malformed tags, missing cover files, reserved fields, and bad dates, and warns about undescribed tags and other things worth fixing.

## Record fields

Everything is plain YAML frontmatter. Blank is a valid value: the site prints “Not recorded” rather than inventing a detail.

| Property | Required | Purpose |
| --- | --- | --- |
| `title` | yes | Display title and page title. |
| `date` | yes | Filed date, `YYYY-MM-DD`. Used for “Newest filed”. |
| `tags` | yes | List of `group/slug` keys. |
| `authors` | recommended | List of artists, circles, or credits as printed. Each name gets an author page. |
| `cover` | recommended | Full-frame image path relative to `catalogue/assets/`, e.g. `covers/my-cover.jpg`. Displayed uncropped; EXIF is stripped on ingest. Cover files are local-only and ignored by Git. |
| `series`, `series_index` | no | Series name and position. |
| `pages`, `language` | no | Physical-copy details. |
| `acquired_from` | no | Where the copy came from (shop, event, gift, etc.). Blank shows “Not recorded”. |
| `shelf_location` | no | Where the physical copy lives on the shelf (`001`–`005` for now). Shown in the record facts and editor; hidden from catalog thumbnails. Also the default sort order. |
| `sample` | no | `true` adds the “Demo record” notices. Remove or set false for real entries. |
| `hidden` | no | `true` excludes the record from the main catalog listing. Direct record URLs remain reachable. |
| `body` | no | Markdown below the frontmatter becomes the Admin Review section. |

Records are ordered by `shelf_location` by default (**Shelf order**); the other sort options are title, author, and filed date. `content/r18` drives the 18+ badges on catalog cards and the adult-only cover caption on record pages; records without that tag have no caption. There is no separate adult flag. Flags are platform-only: `sample` (demo data) and `hidden` (exclude from the main catalog). There are no catalog-ID, shelf-weight, release-date, reading-status, condition, rating, or summary fields.

The label **File slug** in the editor refers to the Markdown/cover filename only. Hugo builds the public URL from the title (`/comics/<title-slug>/`); the editor displays that computed path separately under **Public URL**.

## How the tags work

The current vocabulary has **44 described tags across six groups** (43 are used by the five records; `content/r15` is currently unused):

| Group | Count | Examples |
| --- | ---: | --- |
| `fandom` | 3 | `fandom/arknights`, `fandom/love-and-deepspace`, `fandom/original` |
| `character` | 6 | `character/silverash`, `character/zayne`, `character/teacher` |
| `theme` | 4 | `theme/fantasy`, `theme/romance`, `theme/school-life` |
| `trait` | 21 | `trait/glasses`, `trait/animal-ears`, `trait/hijab` |
| `content` | 5 | `content/r18`, `content/hetero`, `content/solo-female`, `content/r15` |
| `format` | 5 | `format/doujinshi`, `format/fanbook`, `format/series`, `format/b5` |

Paper size is tracked as a Format tag. **B5** is `format/b5`; all five records carry it. Add other sizes to the same group when needed.

`content/r18` is the adult-content note: it controls the 18+ badges and the **Adult · 18+** cover caption on record pages. Records without it show no caption. Platform flags (`sample`, `hidden`) do not change content classification.

On the catalog page:

- tags **within the same group** combine with **OR** (Arknights *or* Love and Deepspace);
- **different groups** combine with **AND** (Arknights *and* Fantasy);
- the small **`not`** button excludes a tag;
- filters, search, sort, and layout are written to the URL so a filtered view can be bookmarked or shared.

Tag definitions live in [catalogue/data/taxonomy.yaml](catalogue/data/taxonomy.yaml): label, one-sentence description, group, and order. The human-friendly map is [Tag Workbook](catalogue/Tag%20Workbook.md). To add a tag, use its key in a note and add a matching entry under `tags:` in the YAML — or type it into **Add a tag** in the local editor: existing labels and keys are selected, while an unmatched label is created in the chosen group (with a one-line description from the label). **+ New tag** is still there when you want to write a longer description yourself. The filter rail, chip colour, Tags index row, and `/tags/group/slug/` page appear on the next build. Unknown tags still work, but fall into the “Other tags” group until described.

New groups need one entry in `groups:` in that YAML plus matching `.group-bar--<key>` and `.tag-chip--<key>` colour rules in `catalogue/assets/css/main.css`. The vault guide covers this.

### Authors

Authors are a separate taxonomy from tags and use the same name-matching idea: put the printed credit in the `authors` list, using the same spelling for every work by that person or circle.

```yaml
authors:
  - "Sarasenia"
```

That creates `/authors/sarasenia/`, containing every catalog record whose `authors` list includes “Sarasenia”. The index at `/authors/` lists all authors and their work counts. Author names on cover cards and record pages link there. For multiple credits on one work, add more list items and repeat `--author` in the helper.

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
│   ├── comics/               5 records + catalog alias intro
│   ├── tags/_index.md        Tags page description
│   └── authors/_index.md     Authors page description
├── data/taxonomy.yaml        groups, labels, descriptions
└── assets/
    ├── covers/               full-frame images, local-only (ignored by Git)
    ├── css/main.css          source stylesheet (minified + fingerprinted by Hugo)
    └── js/app.js             age gate, search, facets, URL state, tag search

layouts/                      Hugo templates (no theme)
static/og-card.png            social share card
admin/                        local editor UI (not built or deployed)
scripts/
├── check_catalog.py          no-dependency vault validation
├── new_comic.py              scaffold a record + ingest the original image
├── admin.py                  loopback-only local editor server
├── build.sh                  validate, then build with the right base URL
├── deploy-cloudflare.sh      validate, build, and deploy to Cloudflare Workers
├── wrangler-login.sh         one-time Cloudflare login for publishing
└── dev.sh                    validate, then run the local Hugo server
hugo.toml                     site settings (Obsidian path, labels, options)
wrangler.jsonc                Cloudflare Worker config (static assets)
MEDIA/                        original camera samples, local only (ignored by Git)
```

The about page and section descriptions are Markdown notes in the vault. The catalog interface lives in `layouts/_partials/catalog-browser.html`; its labels and controls are in the templates.

## Deployment

The live site is **<https://catalog.dojinlu.workers.dev/>**, served by a Cloudflare **Workers static-assets** Worker named `catalog` under the account's `dojinlu.workers.dev` subdomain. The former `www.dojinlu.workers.dev` address permanently redirects here. Cloudflare stores only the static build; the local editor and Hugo build never run there. There is no GitHub Pages deployment anymore.

1. One-time Wrangler login: run `./scripts/wrangler-login.sh` and approve the Workers scopes. See [docs/DEPLOYING.md](docs/DEPLOYING.md).
2. Publish from the local editor with **Publish to Cloudflare**, or run `./scripts/deploy-cloudflare.sh` to build for `SITE_URL=https://catalog.dojinlu.workers.dev` and deploy with Wrangler. `./scripts/deploy-cloudflare.sh --dry-run` validates without uploading.
3. Commit and push only code/Markdown changes; covers stay local.

[`wrangler.jsonc`](wrangler.jsonc) points Wrangler at `./public` with clean trailing-slash URLs, `404.html` handling, and `_headers`. Covers are ignored by Git and are not stored as originals in Cloudflare; keep your own backup of `catalogue/assets/covers/` and `MEDIA/`. Cover files were also removed from GitHub's reachable history, and the old GitHub Pages site has been unpublished. Full setup, URL, backup, and troubleshooting notes are in [docs/DEPLOYING.md](docs/DEPLOYING.md).

## Before you go public

- **Pick the real name.** “Dojin Lu” is the working name from the folder. Change `title`, `description`, `tagline`, `author`, and the footer wording in `hugo.toml`; update the brand text in `layouts/_partials/header.html` and `layouts/_partials/footer.html`. The header icon is the supplied image (`static/apple-touch-icon.png`); the share card has its own `DL` mark.
- **Refresh the share card.** `static/og-card.png` is a static 1200×630 image. Replace it with any image of the same size (and filename) when your name or branding changes.
- **Replace or complete the four demo records** and set `sample: false` in each, or delete them and their covers. `BATHORY` is already marked non-demo. The tag vocabulary is a light demo set drawn from the covers plus a couple of creator/fandom lookups — not a deep bibliographic backfill. Treat creator credits and the partly obscured `BATHORY` title as provisional and check colophons. The `Good Teacher 4` creator “Nodo” is from public listings rather than the photographed cover.
- **Review the content and legal position.** The sample covers belong to their respective creators. No downloads are hosted; the site is a catalog with commentary. Decide whether a license and a takedown/contact route suit your public instance. No licence has been chosen for this code.
- **Remember the gate is not security.** Everything in the published site can be read by anyone with its URL.
- **Keep private information out of the vault.** Anything written in a note is published. Images copied by the local editor or `new_comic.py` are converted and stripped of EXIF (Pillow or ImageMagick is required); the demo cover images were processed the same way from the camera originals. Both the camera originals in `MEDIA/` and the working covers in `catalogue/assets/covers/` are excluded from Git via `.gitignore` and must be backed up separately. Cloudflare's public site contains only the generated cover sizes, not your full-size originals.

## Prototype notes and limits

- Four of the five records are **demo data** (`sample: true`); `BATHORY` is marked `sample: false`.
- Search and facets are client-side over the rendered cards. That stays smooth for a personal shelf of a few hundred works. For a very large collection, move the same `data-*` contract to a JSON search index or add server-side pagination.
- The age gate is enforced visually and by localStorage only. It is not suitable as a compliance or access-control mechanism.
- The browser editor is local-only and writes straight to the vault; the public site has no write API and stays static. Obsidian/Markdown + Git remain the source of truth. There is no PDF/archive reader and no file downloads.
- There are no webfonts or runtime third-party requests; the interface uses standard system sans-serif and monospace stacks.
- The site was tested locally in current Chromium (headless) at desktop and mobile sizes, including keyboard search, facet combinations, exclusion, URL hydration, author pages and links, light/dark theme switching and persistence, mobile filter drawer, mobile menu, tag search, the no-JavaScript age fallback, and a GitHub-Pages-style subpath build. It is deployed on Cloudflare Workers at <https://catalog.dojinlu.workers.dev/>; GitHub Pages is retired. The local editor was exercised end-to-end in headless Chromium: create, original-image upload with EXIF strip and full-frame checks, field and tag edits, new-tag dialog, search, and delete.

## Credits and licences

- Built with [Hugo](https://gohugo.io/) and [Obsidian](https://obsidian.md/).
- Local editor rich text uses [marked](https://marked.js.org/) (MIT) and [Turndown](https://github.com/mixmark-io/turndown) (MIT); browser builds and licenses are vendored under `admin/vendor/`.
- Typography: the operating system’s standard sans-serif and monospace stacks; no webfonts are loaded.
- Interface copy, layout, and code were created for this prototype.
- Sample cover art and characters remain the property of their respective creators.
