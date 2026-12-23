# Start here

This folder is the **Obsidian vault** and the only place catalogue content lives. Hugo reads it from here — you never need to copy notes into another CMS.

> [!tip] The whole update loop
> **Add a Markdown note in Obsidian → save → commit and push.** GitHub Actions (or Cloudflare Pages) rebuilds the static site.

## The 60-second filing ritual

1. **Create the note.** In `content/comics/`, create a new note and insert [[Templates/Comic]] (`Ctrl/Cmd + P` → *Templates: Insert template*). If that command is not listed, turn on the core **Templates** plugin in *Settings → Core plugins*; the template folder is already configured. Name the note in lowercase-with-hyphens — that filename becomes the URL, e.g. `my-new-comic.md` → `/comics/my-new-comic/`.
2. **Fill the properties.** At minimum: `title`, `date`, `authors`, `cover`, and `tags`. Blank fields are fine — the site shows “Not recorded” rather than inventing a detail.
3. **Add the cover.** Put the image in `assets/covers/` and set the `cover` property to `covers/<filename>`. The path is relative to `catalogue/assets/` — do **not** include `assets/` in the property. Use a JPEG or WebP portrait image if possible; Hugo makes the responsive copies.
4. **Add a photo (optional).** Put the collection photo in `assets/photos/` and set `photo: "photos/<filename>"`. It appears in the expandable “View collection photograph” panel.
5. **Tag it.** Tags are nested keys in the `tags` property: `fandom/arknights`, `trait/glasses`, `theme/romance`. Obsidian treats these as native nested tags; the site turns each one into a described, filterable page. Copy keys from [[Tag Workbook]].
6. **Credit the author.** Add the printed name to the `authors` list, e.g. `Sarasenia`. That creates `/authors/sarasenia/` and links the name from every card and record page. Use the same spelling for all works by that author.
7. **Write the note.** Anything under the frontmatter becomes the **Admin Review** section on the record page. Keep private information out — the note is published.
8. **Preview.** From the repository root, run `hugo server --baseURL http://localhost:1313/` and open `http://localhost:1313/`.
9. **Publish.** Commit the vault changes and push to `main`. See “Publishing” below.

> [!warning] Three small rules
> - Only the `tags` **property** counts for the site. A `#tag` typed in the body is just text.
> - Never use `published:` as a custom field — Hugo reserves it and will hide the page. Use `release_date` for the comic’s publication date and `date` for the day you filed it.
> - A tag key is `group/slug`: lowercase, hyphens instead of spaces, one slash. Keep the same slug forever; it is in the URL.

## Faster route for a new work

If the cover is already on your computer, let the helper make the note and copy the image:

```bash
python3 scripts/new_comic.py "My New Comic" \
  --author "Circle Name" \
  --cover "/path/to/photo.jpg" \
  --tags "format/doujinshi,content/r18"
```

Then open the new note in Obsidian to add tags and the Admin Review text. Run the helper from the repository root, not from inside the vault. Use `--help` for all flags and `--dry-run` to look before writing.

## Adding a tag

1. Use `group/new-tag` in a note’s `tags` property. Lowercase letters, numbers, and hyphens only.
2. To give it a proper label, description, and place in the filter rail, add it under `tags:` in [[data/taxonomy.yaml]]:

```yaml
  "trait/new-tag":
    label: New tag
    description: One clear sentence about what belongs here.
```

3. The prefix (`trait`) must match a key in the `groups:` list at the top of that file. Unfiled tags still work, but they land in an “Other tags” group.
4. If you add a new group, choose its key, label, blurb, and CSS colour class in [[data/taxonomy.yaml]] and update the matching `.group-bar--<key>` / `.tag-chip--<key>` rules in `assets/css/main.css`.

Labels can change whenever you like; slugs are the permanent part. A short guide to the current vocabulary is in [[Tag Workbook]].

## Adding an author

Put the author's name in the `authors` list. No separate registration file is needed: Hugo creates `/authors/<slug>/` and lists every record with that exact author name. Use the exact spelling consistently if the same creator has several works. For multiple credits on one work, add more entries to the list (or repeat `--author` when using the helper).

## Editing the site itself

| To change… | Edit… |
| --- | --- |
| Site name, description, footer, age-gate storage key | `hugo.toml` → `[params]` |
| Site description / home-page metadata | [[content/_index]] |
| Catalogue, Tags, and Authors page descriptions | [[content/comics/_index]], [[content/tags/_index]], [[content/authors/_index]] |
| About page (public description, content note, credits) | [[content/about]] |
| Catalogue heading, filters, search, toolbar | `layouts/_partials/catalog-browser.html` and its partials |
| Colours, type, spacing, layout | `assets/css/main.css` (fingerprinted by Hugo at build) |
| Light and dark palette | `assets/css/main.css` → `:root` and `:root[data-theme="dark"]` |
| Filtering, search, age gate, menus | `assets/js/app.js` (fingerprinted by Hugo at build) |

The site is deliberately theme-less: the layouts in `layouts/` are yours, with no upstream theme to fight.

The header’s sun/moon button switches the palette on every page. A reader’s explicit light or dark choice is saved in their browser; before they choose, the site follows their system setting.

## Publishing

- **GitHub Pages** — the included workflow in `.github/workflows/deploy-pages.yml` builds and deploys on every push to `main`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions** once.
- **Cloudflare Pages** — connect the repository, use build command `./scripts/build.sh`, output directory `public`, and add `HUGO_VERSION=0.167.0` as an environment variable. `scripts/build.sh` automatically uses Cloudflare’s preview URL; set `SITE_URL` to your custom domain when you attach one.

The build command runs `scripts/check_catalog.py` first, so a missing cover file, malformed tag, or reserved field stops a broken deploy before it happens.

## Demo records

The five entries that shipped with this prototype have `sample: true`. They keep the layout, filters, and tag pages populated while you decide what to keep. Either edit them into real records (then set `sample: false`), or delete the five Markdown files and their cover/photo files and start with an empty catalogue.

## A note on privacy

The age screen is a courtesy gate stored in the reader’s browser. It is not access control. Everything in this vault becomes a public file when the site is published, so never put private notes, addresses, purchase records, or unredacted EXIF data in it. The demo cover and photo assets were stripped of EXIF metadata.
