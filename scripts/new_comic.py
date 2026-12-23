#!/usr/bin/env python3
"""Scaffold one comic note and (optionally) ingest its cover/photo.

Examples:
  python3 scripts/new_comic.py "My New Comic" --author "Circle Name" \
    --cover ~/Pictures/cover.jpg --tags "format/doujinshi,content/r18"

The generated note is ordinary Markdown + YAML frontmatter in the Obsidian
vault. Open it there after running this to add tags, summary, and notes.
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
    """Copy or convert an image into assets/<kind>/<slug>.jpg, stripping EXIF."""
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
            image.thumbnail((2400, 2400), Image.Resampling.LANCZOS)
            image.save(destination, "JPEG", quality=91, optimize=True, progressive=True)
        return relative

    magick = shutil.which("magick")
    if magick:
        subprocess.run(
            [
                magick,
                str(source),
                "-auto-orient",
                "-strip",
                "-resize",
                "2400x2400>",
                "-quality",
                "91",
                str(destination),
            ],
            check=True,
        )
        return relative

    shutil.copy2(source, destination)
    print(
        "WARN: Pillow and ImageMagick were not available, so the image was copied "
        "without conversion. Strip its EXIF metadata before publishing.",
        file=sys.stderr,
    )
    return relative


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create a new comic note in the Obsidian vault.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("title", help="Display title of the comic")
    parser.add_argument("--slug", help="URL/filename slug (default: generated from the title)")
    parser.add_argument(
        "--author",
        "--creator",
        dest="authors",
        action="append",
        help="Author, circle, or artist credit; repeat the flag for multiple authors",
    )
    parser.add_argument("--cover", type=Path, help="Path to a cover photo; it is copied to catalogue/assets/covers/")
    parser.add_argument("--photo", type=Path, help="Optional collection photograph; copied to catalogue/assets/photos/")
    parser.add_argument("--tags", help="Comma-separated group/slug tags; overrides the template defaults")
    parser.add_argument("--summary", help="One or two sentence catalogue summary")
    parser.add_argument("--catalog-id", help="Short human-facing record number, e.g. 006")
    parser.add_argument("--series", help="Series name")
    parser.add_argument("--series-index", type=int, help="Volume or position in the series")
    parser.add_argument("--weight", type=int, default=100, help="Shelf order (lower comes first; default 100)")
    parser.add_argument("--date", default=dt.date.today().isoformat(), help="Filed date, YYYY-MM-DD (default: today)")
    parser.add_argument("--all-ages", action="store_true", help="Set adult: false")
    parser.add_argument("--sample", action="store_true", help="Mark as a demo record")
    parser.add_argument("--force", action="store_true", help="Overwrite an existing note/image")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be created without writing")
    args = parser.parse_args()

    try:
        dt.date.fromisoformat(args.date)
    except ValueError:
        parser.error("--date must be YYYY-MM-DD")

    slug = args.slug or slugify(args.title)
    if not re.match(r"^[a-z0-9]+(?:-[a-z0-9]+)*$", slug) or slug == "_index":
        parser.error("slug must be lowercase letters, numbers, and single hyphens (and not _index)")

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
    text = set_field(text, "weight", str(args.weight))
    text = set_tags(text, tags)
    authors: list[str] = []
    for raw in args.authors or []:
        author = raw.strip()
        if author and author not in authors:
            authors.append(author)
    if authors:
        text = set_authors(text, authors)
    if args.summary is not None:
        text = set_field(text, "summary", yaml_string(args.summary))
    if args.catalog_id is not None:
        text = set_field(text, "catalog_id", yaml_string(args.catalog_id))
    if args.series is not None:
        text = set_field(text, "series", yaml_string(args.series))
    if args.series_index is not None:
        text = set_field(text, "series_index", str(args.series_index))
    if args.all_ages:
        text = set_field(text, "adult", "false")
    if args.sample:
        text = set_field(text, "sample", "true")
    try:
        if args.cover:
            cover_value = ingest_image(args.cover, "covers", slug, args.force, args.dry_run)
            text = set_field(text, "cover", yaml_string(cover_value))
            print(f"Cover  → catalogue/assets/{cover_value}")
        if args.photo:
            photo_value = ingest_image(args.photo, "photos", slug, args.force, args.dry_run)
            text = set_field(text, "photo", yaml_string(photo_value))
            print(f"Photo  → catalogue/assets/{photo_value}")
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
    print("Next   → open the note in Obsidian, write the curator’s note, then preview or push.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
