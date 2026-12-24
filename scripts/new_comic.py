#!/usr/bin/env python3
"""Scaffold one comic note and (optionally) ingest its original image.

Examples:
  python3 scripts/new_comic.py "My New Comic" --author "Circle Name" \
    --cover ~/Pictures/cover.jpg --tags "format/doujinshi,content/r18,format/b5"

The generated note is ordinary Markdown + YAML frontmatter in the Obsidian
vault. Open it there after running this to add tags and notes.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

from check_catalog import IMAGE_SUFFIXES, TAG_RE, load_vocabulary


ROOT = Path(__file__).resolve().parent.parent
VAULT = ROOT / "catalogue"
COMICS = VAULT / "content" / "comics"
ASSETS = VAULT / "assets"
TEMPLATE = VAULT / "Templates" / "Comic.md"
TAXONOMY = VAULT / "data" / "taxonomy.yaml"


def slugify(value: str) -> str:
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return re.sub(r"-{2,}", "-", value)


def yaml_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def set_field(text: str, key: str, value: str) -> str:
    pattern = re.compile(rf"(?m)^{re.escape(key)}:.*$")
    if not pattern.search(text):
        raise ValueError(f"field {key!r} is missing from {TEMPLATE.name}")
    return pattern.sub(lambda _: f"{key}: {value}", text, count=1)


def set_tags(text: str, tags: list[str]) -> str:
    block = "tags:\n" + "".join(f"  - {tag}\n" for tag in tags)
    pattern = re.compile(r"^tags:[ \t]*\n(?:[ \t]+-[^\n]*(?:\n|$))+", re.MULTILINE)
    if not pattern.search(text):
        raise ValueError(f"tags block is missing from {TEMPLATE.name}")
    return pattern.sub(lambda _: block, text, count=1)


def set_authors(text: str, authors: list[str]) -> str:
    block = "authors:\n" + "".join(f"  - {yaml_string(author)}\n" for author in authors)
    pattern = re.compile(r"^authors:[ \t]*(?:\[\])?[ \t]*\n", re.MULTILINE)
    if not pattern.search(text):
        raise ValueError(f"authors field is missing from {TEMPLATE.name}")
    return pattern.sub(lambda _: block, text, count=1)


def template_tags(text: str) -> list[str]:
    match = re.search(r"^tags:[ \t]*\n((?:[ \t]+-[^\n]*(?:\n|$))+)", text, re.MULTILINE)
    if not match:
        return []
    return [line.strip()[2:].strip() for line in match.group(1).splitlines() if line.strip().startswith("- ")]


def ingest_image(source: Path, kind: str, slug: str, force: bool, dry_run: bool) -> str:
    """Convert an image to assets/<kind>/<slug>.jpg, stripping EXIF at full size."""
    if not source.is_file():
        raise FileNotFoundError(f"Image not found: {source}")
    if source.suffix.lower() not in IMAGE_SUFFIXES:
        raise ValueError(f"Unsupported image type: {source.suffix or '(none)'}")
    folder = ASSETS / kind
    destination = folder / f"{slug}.jpg"
    relative = f"{kind}/{slug}.jpg"

    if source.resolve() == destination.resolve():
        return relative
    if destination.exists() and not force:
        raise FileExistsError(
            f"{destination.relative_to(ROOT)} already exists — use --force or a different --slug"
        )
    if dry_run:
        print(f"DRY RUN  would create {destination.relative_to(ROOT)} from {source}")
        return relative

    folder.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image, ImageOps  # type: ignore
    except ImportError:
        Image = None  # type: ignore[assignment]

    if Image is not None:
        with Image.open(source) as opened:
            image = ImageOps.exif_transpose(opened)
            if image.mode in ("RGBA", "LA", "P"):
                image = image.convert("RGBA")
                canvas = Image.new("RGB", image.size, (250, 247, 238))
                canvas.paste(image, mask=image.getchannel("A"))
                image = canvas
            else:
                image = image.convert("RGB")
            image.save(destination, "JPEG", quality=90, optimize=True, progressive=True)
        return relative

    magick = shutil.which("magick")
    if magick:
        subprocess.run(
            [
                magick,
                str(source),
                "-auto-orient",
                "-strip",
                "-quality",
                "90",
                str(destination),
            ],
            check=True,
        )
        return relative

    raise ValueError(
        "Pillow or ImageMagick is required to strip EXIF from the image. "
        "Install one and try again."
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create a new comic note in the Obsidian vault.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("title", help="Display title of the comic")
    parser.add_argument("--slug", help="File slug for the Markdown and cover filenames, not the public URL (default: generated from the title)")
    parser.add_argument(
        "--author",
        "--creator",
        dest="authors",
        action="append",
        help="Author, circle, or artist credit; repeat the flag for multiple authors",
    )
    parser.add_argument("--cover", type=Path, help="Path to the original image; copied to catalogue/assets/covers/ with EXIF stripped")
    parser.add_argument("--tags", help="Comma-separated group/slug tags; overrides the template defaults")
    parser.add_argument("--shelf-location", help="Where the copy lives on the shelf, e.g. 006 or A-1")
    parser.add_argument("--series", help="Series name")
    parser.add_argument("--series-index", type=int, help="Volume or position in the series")
    parser.add_argument("--acquired-from", help="Where the copy was acquired")
    parser.add_argument("--date", default=dt.date.today().isoformat(), help="Filed date, YYYY-MM-DD (default: today)")
    parser.add_argument("--all-ages", action="store_true", help="Remove content/r18 from the tags (all-ages record)")
    parser.add_argument("--sample", action="store_true", help="Mark as a demo record")
    parser.add_argument("--hide", action="store_true", help="Hide from the main catalogue")
    parser.add_argument("--force", action="store_true", help="Overwrite an existing note/image")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be created without writing")
    args = parser.parse_args()

    try:
        dt.date.fromisoformat(args.date)
    except ValueError:
        parser.error("--date must be YYYY-MM-DD")

    slug = args.slug or slugify(args.title)
    if not re.match(r"^[a-z0-9]+(?:-[a-z0-9]+)*$", slug) or slug == "_index":
        parser.error("file slug must be lowercase letters, numbers, and single hyphens (and not _index)")

    destination = COMICS / f"{slug}.md"
    if destination.exists() and not args.force:
        parser.error(f"{destination.relative_to(ROOT)} already exists — use --force or a different --slug")

    template_text = TEMPLATE.read_text(encoding="utf-8")
    raw_tags = args.tags.split(",") if args.tags is not None else template_tags(template_text)
    tags: list[str] = []
    for raw in raw_tags:
        tag = raw.strip()
        if tag and tag not in tags:
            tags.append(tag)
    if not tags:
        parser.error("at least one tag is required")
    bad_tags = [tag for tag in tags if not TAG_RE.match(tag)]
    if bad_tags:
        parser.error(
            "invalid tag(s): " + ", ".join(bad_tags)
            + " — use lowercase group/slug, hyphens instead of spaces"
        )
    if args.all_ages and "content/r18" in tags:
        if args.tags is None:
            tags = [tag for tag in tags if tag != "content/r18"]
        else:
            parser.error("--all-ages cannot be combined with content/r18; remove content/r18 from --tags")

    groups, known_tags, _ = load_vocabulary()
    unknown_groups = sorted({tag.split("/", 1)[0] for tag in tags} - set(groups))
    if unknown_groups:
        parser.error(
            "unknown tag group(s): " + ", ".join(unknown_groups)
            + " — add the group to catalogue/data/taxonomy.yaml first"
        )
    new_tags = [tag for tag in tags if tag not in known_tags]

    text = template_text
    text = set_field(text, "title", yaml_string(args.title))
    text = set_field(text, "date", yaml_string(args.date))
    text = set_tags(text, tags)
    authors: list[str] = []
    for raw in args.authors or []:
        author = raw.strip()
        if author and author not in authors:
            authors.append(author)
    if authors:
        text = set_authors(text, authors)
    if args.shelf_location is not None:
        text = set_field(text, "shelf_location", yaml_string(args.shelf_location))
    if args.series is not None:
        text = set_field(text, "series", yaml_string(args.series))
    if args.series_index is not None:
        text = set_field(text, "series_index", str(args.series_index))
    if args.acquired_from is not None:
        text = set_field(text, "acquired_from", yaml_string(args.acquired_from))
    if args.sample:
        text = set_field(text, "sample", "true")
    if args.hide:
        text = set_field(text, "hidden", "true")
    try:
        if args.cover:
            cover_value = ingest_image(args.cover, "covers", slug, args.force, args.dry_run)
            text = set_field(text, "cover", yaml_string(cover_value))
            print(f"Cover  → catalogue/assets/{cover_value}")
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1

    if args.dry_run:
        print(f"DRY RUN — would create catalogue/content/comics/{slug}.md")
    else:
        destination.write_text(text, encoding="utf-8")
        print(f"Created catalogue/content/comics/{slug}.md")

    print(f"Title  → {args.title}")
    if authors:
        print(f"Authors → {', '.join(authors)}")
    print(f"Tags   → {', '.join(tags)}")
    if new_tags:
        print(
            "WARN: new tag(s) not yet described in catalogue/data/taxonomy.yaml: "
            + ", ".join(new_tags)
        )
        print("      Add them to the wordbook so they get a label, description, and proper group.")
    print("Next   → open the note in Obsidian or the local editor, write the Admin Review text, then preview or push.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
