#!/usr/bin/env python3
"""Validate the Obsidian vault before Hugo builds it.

No third-party packages are required. The checks are intentionally about the
failure modes that are easy to miss in Markdown: a typo in a tag, a cover path
that does not exist, or Hugo's reserved ``published`` field hiding a page.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VAULT = ROOT / "catalogue"
COMICS = VAULT / "content" / "comics"
ASSETS = VAULT / "assets"
TAXONOMY = VAULT / "data" / "taxonomy.yaml"

TAG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*/[a-z0-9]+(?:-[a-z0-9]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"}
BOOLEAN_FIELDS = {"adult", "sample"}
NUMERIC_FIELDS = {"weight", "series_index", "pages", "rating"}
KNOWN_FIELDS = {
    "title",
    "authors",
    "creator",
    "cover",
    "photo",
    "catalog_id",
    "adult",
    "sample",
    "weight",
    "date",
    "series",
    "series_index",
    "release_date",
    "pages",
    "language",
    "condition",
    "read_status",
    "rating",
    "summary",
    "tags",
    "draft",
    "aliases",
    "description",
}


def unquote(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] == '"':
        try:
            return str(json.loads(value))
        except json.JSONDecodeError:
            return value[1:-1]
    if len(value) >= 2 and value[0] == value[-1] == "'":
        return value[1:-1].replace("''", "'")
    return value


def parse_entry(raw: str) -> tuple[dict, list[str], list[str], list[str]]:
    """Return (scalar fields, tags, authors, structural errors) from YAML FM."""
    errors: list[str] = []
    lines = raw.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, [], [], ["missing opening frontmatter delimiter (---)"]
    try:
        closing = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration:
        return {}, [], [], ["missing closing frontmatter delimiter (---)"]

    fields: dict[str, str] = {}
    tags: list[str] = []
    authors: list[str] = []
    i = 1
    while i < closing:
        line = lines[i]
        if not line.strip() or line.lstrip().startswith("#"):
            i += 1
            continue
        match = re.match(r"^([A-Za-z0-9_]+):(?:\s*(.*))?$", line)
        if not match:
            i += 1
            continue
        key = match.group(1)
        value = (match.group(2) or "").strip()
        if key in {"tags", "authors"}:
            i += 1
            items: list[str] = []
            while i < closing and (lines[i].startswith((" ", "\t")) or not lines[i].strip()):
                item = lines[i].strip()
                if item.startswith("- "):
                    items.append(unquote(item[2:].strip().split(" #", 1)[0]))
                i += 1
            if key == "tags":
                tags = items
            else:
                authors = items
            continue
        fields[key] = unquote(value)
        i += 1
    return fields, tags, authors, errors


def load_vocabulary() -> tuple[list[str], set[str], dict[str, list[str]]]:
    """Lightweight read of taxonomy.yaml: group keys, tag keys and tag blocks."""
    groups: list[str] = []
    tags: set[str] = set()
    tag_lines: dict[str, list[str]] = {}
    current: str | None = None
    section = ""
    for raw_line in TAXONOMY.read_text(encoding="utf-8").splitlines():
        line = raw_line.rstrip()
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not raw_line.startswith(" "):
            section = line.rstrip(":").strip()
            current = None
            continue
        if section == "groups":
            match = re.match(r"^\s+-\s+key:\s*(.+)$", line)
            if match:
                groups.append(unquote(match.group(1)))
        elif section == "tags":
            match = re.match(r'^\s{2}"([^"]+)":\s*$', line)
            if match:
                current = match.group(1)
                tags.add(current)
                tag_lines[current] = []
            elif current and raw_line.startswith("    "):
                tag_lines[current].append(line.strip())
    return groups, tags, tag_lines


def validate_asset(value: str, assets_root: Path) -> tuple[Path | None, str | None]:
    path = (assets_root / value).resolve()
    try:
        path.relative_to(assets_root.resolve())
    except ValueError:
        return None, f"must stay inside catalogue/assets/ ({value!r})"
    if not path.is_file():
        return None, f"file not found: catalogue/assets/{value}"
    if path.suffix.lower() not in IMAGE_SUFFIXES:
        return None, f"unsupported image type: {value}"
    return path, None


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    if not TAXONOMY.is_file():
        print(f"ERROR: missing taxonomy file: {TAXONOMY}", file=sys.stderr)
        return 1
    groups, known_tags, tag_lines = load_vocabulary()
    group_set = set(groups)
    if not groups:
        errors.append("data/taxonomy.yaml defines no groups")
    for tag, lines in tag_lines.items():
        group = tag.split("/", 1)[0]
        if group not in group_set:
            errors.append(f"taxonomy: tag {tag!r} uses a group that is not in groups:")
        if not any(line.startswith("label:") and line[len("label:"):].strip() for line in lines):
            warnings.append(f"taxonomy: {tag!r} has no label; it will fall back to its raw key")
        if not any(line.startswith("description:") and line[len("description:"):].strip() for line in lines):
            warnings.append(f"taxonomy: {tag!r} has no description")

    paths = sorted(p for p in COMICS.glob("*.md") if p.name != "_index.md")
    if not paths:
        warnings.append("No comic records found in catalogue/content/comics/")

    used_tags: set[str] = set()
    used_authors: set[str] = set()
    sample_count = 0
    for path in paths:
        rel = path.relative_to(ROOT)
        try:
            raw = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            errors.append(f"{rel}: file is not valid UTF-8")
            continue
        fields, tags, authors, parse_errors = parse_entry(raw)
        for message in parse_errors:
            errors.append(f"{rel}: {message}")
        if parse_errors:
            continue

        if "published" in fields:
            errors.append(
                f"{rel}: remove 'published:' — Hugo reserves that field and hides the page; "
                "use 'release_date:' for the comic's publication date"
            )
        if not fields.get("title"):
            errors.append(f"{rel}: title is required")
        if not DATE_RE.match(fields.get("date", "")):
            errors.append(f"{rel}: date must be a quoted YYYY-MM-DD filed date")
        for key in fields:
            if key not in KNOWN_FIELDS and not key.startswith("_"):
                warnings.append(f"{rel}: unknown property {key!r} (still allowed by Hugo)")
        for key in BOOLEAN_FIELDS:
            if fields.get(key, "") not in {"true", "false", ""}:
                warnings.append(f"{rel}: {key} should be true or false, not {fields[key]!r}")
        for key in NUMERIC_FIELDS:
            value = fields.get(key, "")
            if value and not re.match(r"^\d+(?:\.\d+)?$", value):
                warnings.append(f"{rel}: {key} is not a number: {value!r}")
        for key in ("release_date",):
            value = fields.get(key, "")
            if value and not DATE_RE.match(value):
                errors.append(f"{rel}: {key} must be a date like 2026-12-18")
        rating = fields.get("rating", "")
        if rating:
            try:
                if not 0 <= float(rating) <= 5:
                    errors.append(f"{rel}: rating must be between 0 and 5")
            except ValueError:
                pass

        if fields.get("sample") == "true":
            sample_count += 1

        if "creator" in fields:
            warnings.append(
                f"{rel}: 'creator' is ignored — replace it with an 'authors:' list for author pages"
            )
        elif not authors:
            warnings.append(f"{rel}: no authors listed — this record will not appear on an author page")
        seen_authors: set[str] = set()
        for author in authors:
            if author in seen_authors:
                warnings.append(f"{rel}: duplicate author {author!r}")
            seen_authors.add(author)
            used_authors.add(author)

        if not fields.get("cover"):
            warnings.append(f"{rel}: no cover set — the site will show a title placeholder")
        else:
            _, issue = validate_asset(fields["cover"], ASSETS)
            if issue:
                errors.append(f"{rel}: cover {issue}")
        if fields.get("photo"):
            _, issue = validate_asset(fields["photo"], ASSETS)
            if issue:
                errors.append(f"{rel}: photo {issue}")

        if not tags:
            errors.append(f"{rel}: add at least one tag in the tags property")
        seen_here: set[str] = set()
        for tag in tags:
            if tag in seen_here:
                warnings.append(f"{rel}: duplicate tag {tag!r}")
            seen_here.add(tag)
            used_tags.add(tag)
            if not TAG_RE.match(tag):
                errors.append(
                    f"{rel}: malformed tag {tag!r} — use lowercase group/slug, "
                    "with hyphens instead of spaces"
                )
            elif tag.split("/", 1)[0] not in group_set:
                errors.append(f"{rel}: tag {tag!r} uses a group not listed in data/taxonomy.yaml")
            elif tag not in known_tags:
                warnings.append(
                    f"{rel}: tag {tag!r} is not described in data/taxonomy.yaml yet "
                    "(it will still work, under Other tags)"
                )

    unused = sorted(known_tags - used_tags)
    if unused:
        warnings.append(
            f"{len(unused)} described tag(s) are not used yet: " + ", ".join(unused[:8])
            + (" …" if len(unused) > 8 else "")
        )

    for message in warnings:
        print(f"WARN  {message}")
    for message in errors:
        print(f"ERROR {message}", file=sys.stderr)

    if errors:
        print(f"\nCatalog check failed: {len(errors)} error(s), {len(warnings)} warning(s).")
        return 1

    print(
        f"Catalog OK — {len(paths)} record(s), {len(used_tags)} tag(s) and {len(used_authors)} author(s) in use, "
        f"{len(groups)} group(s), {sample_count} sample record(s); "
        f"{len(warnings)} warning(s)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
