# Local editor

A small form-based editor for the same `catalogue/` vault Hugo builds from. It is made for the day-to-day work — adding a record, replacing the image, picking tags, writing the Admin Review, fixing a date or page count — without switching into Obsidian.

It is **local only**. Nothing in `admin/` or `scripts/admin.py` is copied into `public/`, and the server only listens on `127.0.0.1`.

The default landing page is the **All records** table. Its first column is a 3:4 preview thumbnail; the remaining columns show catalog number, title (with series and flags underneath), authors, tags, and filed date. Click a row, its title, or **Edit** to open it for editing. Search filters the table by title, author, catalog ID, or slug.

![Local editor — all records table](screenshots/editor.jpg)

## Start it

From the repository root:

```bash
# editor at http://127.0.0.1:8765/
python3 scripts/admin.py

# optional, in a second terminal: live preview at http://localhost:1313/
./scripts/dev.sh
```

`scripts/admin.py` opens the editor in your default browser. Pass `--no-open` to skip that, or `--port 8787` to use another port. The **Preview site ↗** link in the header points at `http://localhost:1313/`, the default dev-server address.

Requirements:

- Python 3.10+ (standard library only — no `pip install`).
- **ImageMagick** (`magick`) or **Pillow** for image uploads, so EXIF can be stripped. If neither is available, the editor refuses uploads with a clear error instead of saving location metadata.

If you would rather not start a second terminal, the editor still saves to disk; reload the Hugo preview afterwards.

## What it can do

- **Browse all records** on the default landing page — preview thumbnail first, then number, title, authors, tags, and filed date. Clicking any row opens the editor; search filters the table.
- **Switch records** from the left rail while editing, or use **← All records** to return to the table. If a record has unsaved changes, leaving asks first.
- **Create a record** with **+ New record**. It starts with the template's tags, today's date, and the next catalog ID.
- **Edit every record field**: title, authors, URL slug (before first save), catalog ID, filed date, series details, pages, language, demo flag, hidden flag, Admin Review Markdown.
- **Flags are platform-only**: **Demo record** marks sample data, and **Hide from main catalogue** excludes the entry from the main catalogue listing (search, filters, and result count). Hidden records remain editable here and their direct record URLs still work. Adult content is not a flag: add the `content/r18` tag, which drives the 18+ badges and age line.
- **Change the image**: choose a new one or drag it onto the preview. **Remove** detaches the image from the record (the old file stays in `assets/covers/` until you delete it yourself).
- **Add a tag** by typing into **Add a tag** (or pick one from its suggestions). An existing label or `group/slug` key is selected; if nothing matches, the label becomes a new tag in the **New tag group** dropdown and is selected on the record. Selected tags stay visible above the picker as removable chips.
- **Add a new tag with a custom description** with **+ New tag**. Choose its group, slug, label, and one-sentence description; the editor appends it to `catalogue/data/taxonomy.yaml` with proper quoting and selects it on the open record.
- **Write the Admin Review** in plain Markdown in the large textarea.
- **Delete a record** with a confirmation. Its Markdown file is removed, its cover file is removed when no other note points at the same file, and you return to the table.
- **Reload from disk** to pick up changes made in Obsidian or another editor.
- **Run vault check** to run `scripts/check_catalog.py` on demand.

![Editing a record](screenshots/editor-record.jpg)

## Images

The original photograph is the image. There is one image field — `cover` — and no `photo` property or collection-photograph section.

On upload, the editor:

1. accepts JPEG, PNG, WebP, GIF, or AVIF (up to 40 MB);
2. auto-orients from the camera's orientation tag;
3. strips EXIF, GPS, dates, camera make/model, comments, and other embedded metadata with ImageMagick or Pillow;
4. keeps the **full frame and original dimensions** — there is no crop or resize; and
5. saves a JPEG at `catalogue/assets/covers/<slug>.jpg`, then points `cover` at it.

The conversion happens before the note is written. If image processing fails, nothing is saved. If the vault check fails after writing, both the note and image are rolled back.

The demo records were migrated the same way: their five `MEDIA/` originals (which contain GPS data) were replaced by full-size, EXIF-stripped copies in `assets/covers/`. The originals stay gitignored and local.

### Replacing or removing

- Choosing a new image for an existing record overwrites `covers/<slug>.jpg` on save.
- **Remove** sets `cover: ""`; the file is left behind, so delete it from `assets/covers/` yourself if it is no longer needed.
- Deleting a record removes its image unless another record references the same path.

## Tags and paper size

The tag picker is driven by `catalogue/data/taxonomy.yaml`. Groups and their colours, labels, and descriptions come from that file.

- **Add a tag** accepts an existing label (for example `Fantasy`), an existing `group/slug` key (for example `format/b5`), or a new name. If no existing tag matches, the editor creates it in the group chosen in **New tag group** and selects it. For example, `Enemies to Lovers` with **Theme** selected becomes `theme/enemies-to-lovers`, labelled “Enemies to Lovers”.
- New tags created this way get a one-line description from their label (for example `Enemies to Lovers.`). Use **+ New tag** instead when you want to write a fuller description at creation time; existing label and description text can still be refined in `taxonomy.yaml` and picked up with **Reload from disk**.
- **Paper size is a Format tag:** `format/b5`. The five demo records all carry it, and `B5` appears in the Format filter on the public site.
- **New tags are written to `taxonomy.yaml` immediately**; save the record to keep them attached to it. The public tag pages appear the next time Hugo builds.
- The editor does not rename, reorder, recolour, or delete existing vocabulary; do those edits in the YAML and press **Reload from disk**.
- Unknown tags already present in a record are shown in an **Other tags** group in the editor so they can be removed.

![Tag quick-add and the quick tag box](screenshots/editor-tags.jpg)

## What gets written

Saving a record rewrites only that note's frontmatter and body in the vault's existing style, then runs:

```bash
python3 scripts/check_catalog.py
```

If the checker exits with an error, the change is rolled back (note, image, and — for tag creation — taxonomy) and the error is shown. Warnings are shown but do not block saving.

The UI changes these files:

- `catalogue/content/comics/<slug>.md`
- `catalogue/assets/covers/<slug>.jpg` (when an image is uploaded)
- `catalogue/data/taxonomy.yaml` (only when you use **+ New tag**)

It does **not** run Git. Nothing is committed or pushed. Your changes stay in the working tree until you review and commit them.

The editor keeps a few deliberate constraints:

- **URL slug is fixed after creation.** It is part of the public URL and the image filename. Create a new record if you need a different one.
- **One image per record.** The `cover` field is the original full-frame photograph.
- **No authentication.** The server is loopback-only and checks Host/Origin plus a custom request header, so another website cannot silently write to it. Only run it on a computer you trust. Do not port-forward it or expose it through a tunnel.
- **Deletion is permanent** in the working tree (aside from Git or your backups).
- The editor is not a batch importer and does not upload files to a remote server.

## Safety checks

- Binds to `127.0.0.1` only; all files are served from the repository, and image paths are constrained to `catalogue/assets/`.
- Mutating requests require the `X-Dojin-Admin: 1` header and a local Host/Origin. A cross-site page cannot read the API or make a simple form post.
- No external scripts, fonts, analytics, or network requests are loaded by the editor.
- Image uploads cannot become arbitrary file writes: they are decoded, converted by ImageMagick/Pillow, and named from the validated slug.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `Address already in use` | Use `--port 8787` (or stop the other process on 8765). |
| `ImageMagick or Pillow is required…` | Install ImageMagick (`brew install imagemagick`) or Pillow and restart the editor. |
| A save is rejected with `The vault check failed…` | The message lists the exact fields/files. Nothing was changed; fix the issue and save again. |
| Tags or a record are missing | Press **Reload from disk**. If you edited a Markdown file with a YAML error, the record may not appear until it is fixed. |
| Image is still shown in the public preview | The Hugo dev server may need a moment, or hard-reload the preview tab. The editor updates files; Hugo rebuilds from them. |
| The editor's Preview link does not open | Start `./scripts/dev.sh`; the link assumes port 1313. |
