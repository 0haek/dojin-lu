#!/usr/bin/env python3
"""Local-only web editor for the Dojin Lu catalog.

Run from the repository root:

    python3 scripts/admin.py

It serves a small editing interface on 127.0.0.1 and reads/writes the same
Obsidian vault that Hugo builds from. It is not part of the public site.
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.parse
import webbrowser
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from check_catalog import IMAGE_SUFFIXES, TAG_RE, unquote
from new_comic import ingest_image, slugify, template_tags, yaml_string


ROOT = Path(__file__).resolve().parent.parent
VAULT = ROOT / "catalogue"
COMICS = VAULT / "content" / "comics"
ASSETS = VAULT / "assets"
TAXONOMY = VAULT / "data" / "taxonomy.yaml"
TEMPLATE = VAULT / "Templates" / "Comic.md"
ABOUT = VAULT / "content" / "about.md"
ADMIN_DIR = ROOT / "admin"
CHECKER = ROOT / "scripts" / "check_catalog.py"

HOST = "127.0.0.1"
DEFAULT_PORT = 8765
MAX_BODY = 60 * 1024 * 1024
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
API_HEADER = "X-Dojin-Admin"
DEPLOY_SCRIPT = ROOT / "scripts" / "deploy-cloudflare.sh"
PUBLISH_URL = "https://catalog.dojinlu.workers.dev/"
DEPLOY_TIMEOUT = 300
ANSI_ESCAPE = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")

SCALAR_ORDER = [
    "title",
    "authors",
    "cover",
    "shelf_location",
    "sample",
    "hidden",
    "date",
    "series",
    "series_index",
    "pages",
    "language",
    "acquired_from",
    "tags",
]
LIST_FIELDS = {"authors", "tags"}
WRITE_LOCK = threading.Lock()
DEPLOY_LOCK = threading.Lock()


class ApiError(Exception):
    def __init__(self, status: int, message: str, output: str = ""):
        super().__init__(message)
        self.status = status
        self.message = message
        self.output = output


def q(value: str) -> str:
    return yaml_string(value)


# ---------------------------------------------------------------------------
# Reading the vault
# ---------------------------------------------------------------------------


def read_taxonomy() -> tuple[list[dict], list[dict]]:
    """Read the simple YAML wordbook used by the site."""
    groups: list[dict] = []
    tags: list[dict] = []
    section = ""
    current: dict | None = None
    for raw in TAXONOMY.read_text(encoding="utf-8").splitlines():
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not raw.startswith(" "):
            section = line.split(":", 1)[0].strip()
            current = None
            continue
        if section == "groups":
            match = re.match(r"^\s+-\s+key:\s*(.+)$", line)
            if match:
                current = {"key": unquote(match.group(1)), "label": "", "blurb": ""}
                groups.append(current)
            elif current is not None and line.startswith("    "):
                key, _, value = line.strip().partition(":")
                current[key.strip()] = unquote(value)
        elif section == "tags":
            match = re.match(r'^  "([^"]+)":\s*$', line)
            if match:
                current = {"key": match.group(1), "label": "", "description": ""}
                tags.append(current)
            elif current is not None and line.startswith("    "):
                key, _, value = line.strip().partition(":")
                current[key.strip()] = unquote(value)
    return groups, tags


def split_note(text: str) -> tuple[list[str], str]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        raise ValueError("frontmatter is missing the opening ---")
    try:
        closing = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration as exc:
        raise ValueError("frontmatter is missing the closing ---") from exc
    return lines[1:closing], "\n".join(lines[closing + 1 :]).strip("\n")


def parse_note(path: Path) -> dict:
    """Return a JSON-friendly record plus private fields used for round-tripping."""
    fm_lines, body = split_note(path.read_text(encoding="utf-8"))
    raw: dict[str, str] = {}
    lists: dict[str, list[str]] = {}
    known = set(SCALAR_ORDER)
    extras: list[str] = []
    i = 0
    while i < len(fm_lines):
        line = fm_lines[i]
        if not line.strip() or line.lstrip().startswith("#"):
            i += 1
            continue
        match = re.match(r"^([A-Za-z0-9_]+):(?:\s*(.*))?$", line)
        if not match:
            i += 1
            continue
        key = match.group(1)
        value = (match.group(2) or "").strip()
        j = i + 1
        while j < len(fm_lines) and (fm_lines[j].startswith((" ", "\t")) or not fm_lines[j].strip()):
            j += 1
        if key not in known:
            extras.append("\n".join(fm_lines[i:j]).rstrip())
        elif key in LIST_FIELDS:
            items: list[str] = []
            for item_line in fm_lines[i + 1 : j]:
                item = item_line.strip()
                if item.startswith("- "):
                    items.append(unquote(item[2:].strip().split(" #", 1)[0]))
            lists[key] = items
        else:
            raw[key] = unquote(value)
        i = j

    def as_bool(key: str, fallback: bool) -> bool:
        value = raw.get(key, "").strip().lower()
        if value in {"true", "yes", "1"}:
            return True
        if value in {"false", "no", "0"}:
            return False
        return fallback

    def as_int(key: str) -> int | None:
        value = raw.get(key, "").strip()
        return int(value) if re.fullmatch(r"-?\d+", value) else None

    tags = lists.get("tags", [])
    return {
        "slug": path.stem,
        "title": raw.get("title", ""),
        "authors": lists.get("authors", []),
        "cover": raw.get("cover", ""),
        "shelf_location": raw.get("shelf_location", ""),
        "sample": as_bool("sample", False),
        "hidden": as_bool("hidden", False),
        "date": raw.get("date", ""),
        "series": raw.get("series", ""),
        "series_index": as_int("series_index"),
        "pages": as_int("pages"),
        "language": raw.get("language", ""),
        "acquired_from": raw.get("acquired_from", ""),
        "tags": tags,
        "body": body,
        "_extras": extras,
    }


def public_record(record: dict) -> dict:
    out = {k: v for k, v in record.items() if not k.startswith("_")}
    cover = record.get("cover", "")
    cover_path = (ASSETS / cover).resolve() if cover else None
    if cover_path and cover_path.is_file():
        stamp = int(cover_path.stat().st_mtime * 1000)
        out["cover_url"] = "/media/" + urllib.parse.quote(cover) + f"?v={stamp}"
    else:
        out["cover_url"] = ""
    return out


def shelf_sort_key(record: dict) -> tuple:
    shelf_location = str(record.get("shelf_location", "")).strip()
    if shelf_location.isdigit():
        return (0, int(shelf_location), "", record.get("title", "").lower(), record.get("slug", ""))
    return (1, 0, shelf_location.lower(), record.get("title", "").lower(), record.get("slug", ""))


def all_records() -> list[dict]:
    records: list[dict] = []
    for path in sorted(COMICS.glob("*.md")):
        if path.name == "_index.md":
            continue
        try:
            records.append(parse_note(path))
        except (OSError, UnicodeDecodeError, ValueError) as error:
            print(f"WARN: could not read {path.name}: {error}", file=sys.stderr)
    records.sort(key=shelf_sort_key)
    return records


def read_about() -> dict:
    """Read the About page frontmatter and body, keeping unknown frontmatter lines."""
    try:
        text = ABOUT.read_text(encoding="utf-8")
    except OSError as exc:
        raise ApiError(404, "The About page file could not be read.") from exc
    fm_lines, body = split_note(text)
    values = {"title": "", "description": ""}
    extras: list[str] = []
    for line in fm_lines:
        match = re.match(r"^([A-Za-z0-9_]+):(?:\s*(.*))?$", line)
        if match and match.group(1) in values:
            values[match.group(1)] = unquote((match.group(2) or "").strip())
        elif line.strip():
            extras.append(line)
    return {
        "title": values["title"],
        "description": values["description"],
        "body": body,
        "_extras": extras,
    }


def public_about() -> dict:
    about = read_about()
    return {"title": about["title"], "description": about["description"], "body": about["body"]}


def serialise_about(about: dict) -> str:
    lines = ["---", f"title: {q(about['title'])}", f"description: {q(about['description'])}"]
    lines.extend(about.get("_extras", []))
    lines.append("---")
    text = "\n".join(lines) + "\n"
    body = about.get("body", "").strip("\n")
    if body:
        text += "\n" + body + "\n"
    return text


def build_state() -> dict:
    records = all_records()
    groups, taxonomy_tags = read_taxonomy()
    used = Counter(tag for record in records for tag in record.get("tags", []))
    known = {tag["key"] for tag in taxonomy_tags}
    group_keys = {group["key"] for group in groups}

    for taxonomy_tag in taxonomy_tags:
        tag = taxonomy_tag["key"]
        if "/" not in tag:
            continue
        group_key = tag.split("/", 1)[0]
        if group_key not in group_keys:
            continue
        group = next(g for g in groups if g["key"] == group_key)
        group.setdefault("tags", []).append(
            {
                "key": tag,
                "label": taxonomy_tag.get("label") or tag,
                "description": taxonomy_tag.get("description") or "",
                "count": used.get(tag, 0),
            }
        )
    for group in groups:
        group.setdefault("tags", [])

    unknown = sorted(set(used) - known)
    if unknown:
        groups.append(
            {
                "key": "other",
                "label": "Other tags",
                "blurb": "Tags in records that are not yet described in data/taxonomy.yaml.",
                "tags": [
                    {"key": tag, "label": tag, "description": "", "count": used[tag]} for tag in unknown
                ],
            }
        )

    authors = sorted({author for record in records for author in record.get("authors", [])}, key=str.casefold)
    tag_defaults = template_tags(TEMPLATE.read_text(encoding="utf-8")) or ["format/doujinshi", "content/r18"]
    numeric_ids = [int(r["shelf_location"]) for r in records if r.get("shelf_location", "").isdigit()]
    defaults = {
        "date": dt.date.today().isoformat(),
        "shelf_location": f"{max(numeric_ids, default=0) + 1:03d}",
        "sample": False,
        "hidden": False,
        "tags": tag_defaults,
    }
    return {
        "records": [public_record(record) for record in records],
        "about": public_about(),
        "groups": groups,
        "authors": authors,
        "defaults": defaults,
    }


# ---------------------------------------------------------------------------
# Writing the vault
# ---------------------------------------------------------------------------


def validate_text(value: object, label: str, *, required: bool = False) -> str:
    if value is None:
        value = ""
    if not isinstance(value, str):
        raise ApiError(400, f"{label} must be text.")
    text = value.strip()
    if required and not text:
        raise ApiError(400, f"{label} is required.")
    if "\n" in text or "\r" in text:
        raise ApiError(400, f"{label} must be a single line.")
    return text


def validate_date(value: object, label: str, *, required: bool = False) -> str:
    text = validate_text(value, label)
    if not text:
        if required:
            raise ApiError(400, f"{label} is required.")
        return ""
    if not DATE_RE.match(text):
        raise ApiError(400, f"{label} must be a date in YYYY-MM-DD format.")
    try:
        dt.date.fromisoformat(text)
    except ValueError as exc:
        raise ApiError(400, f"{label} is not a valid date.") from exc
    return text


def validate_optional_int(value: object, label: str) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ApiError(400, f"{label} must be a whole number.")
    try:
        number = int(value)
    except (TypeError, ValueError) as exc:
        raise ApiError(400, f"{label} must be a whole number.") from exc
    if isinstance(value, float) and not value.is_integer():
        raise ApiError(400, f"{label} must be a whole number.")
    return number


def normalise_record(payload: dict, *, existing: dict | None = None) -> dict:
    if not isinstance(payload, dict):
        raise ApiError(400, "Expected a JSON object.")

    title = validate_text(payload.get("title"), "Title", required=True)
    slug = validate_text(payload.get("slug"), "File slug")
    if existing is not None:
        if slug and slug != existing["slug"]:
            raise ApiError(400, "The file slug cannot be changed on an existing record.")
        slug = existing["slug"]
    elif not slug:
        slug = slugify(title)
    if not SLUG_RE.match(slug):
        raise ApiError(400, "File slug must use lowercase letters, numbers, and single hyphens only.")

    authors: list[str] = []
    raw_authors = payload.get("authors", [])
    if isinstance(raw_authors, str):
        raw_authors = raw_authors.splitlines()
    if not isinstance(raw_authors, list):
        raise ApiError(400, "Authors must be a list.")
    for author in raw_authors:
        name = validate_text(author, "Author")
        if name and name not in authors:
            authors.append(name)

    shelf_location = validate_text(payload.get("shelf_location", ""), "Shelf location")
    language = validate_text(payload.get("language", ""), "Language")
    acquired_from = validate_text(payload.get("acquired_from", ""), "Acquired from")
    series = validate_text(payload.get("series", ""), "Series")

    series_index = validate_optional_int(payload.get("series_index"), "Series index")
    pages = validate_optional_int(payload.get("pages"), "Pages")
    if pages is not None and pages < 0:
        raise ApiError(400, "Pages cannot be negative.")

    date = validate_date(payload.get("date"), "Filed date", required=True)

    tags: list[str] = []
    raw_tags = payload.get("tags", [])
    if not isinstance(raw_tags, list):
        raise ApiError(400, "Tags must be a list.")
    groups, _ = read_taxonomy()
    group_keys = {group["key"] for group in groups}
    for tag in raw_tags:
        if not isinstance(tag, str):
            raise ApiError(400, "Tags must be text.")
        tag = tag.strip()
        if not tag or tag in tags:
            continue
        if not TAG_RE.match(tag):
            raise ApiError(400, f"Malformed tag: {tag!r}. Use lowercase group/slug.")
        if tag.split("/", 1)[0] not in group_keys:
            raise ApiError(400, f"Tag group is not in data/taxonomy.yaml: {tag!r}")
        tags.append(tag)
    if not tags:
        raise ApiError(400, "Choose at least one tag.")

    body = payload.get("body", "")
    if not isinstance(body, str):
        raise ApiError(400, "Admin Review text must be text.")
    body = body.replace("\r\n", "\n").replace("\r", "\n").strip("\n")

    extras = existing.get("_extras", []) if existing else []

    return {
        "slug": slug,
        "title": title,
        "authors": authors,
        "cover": existing.get("cover", "") if existing else "",
        "shelf_location": shelf_location,
        "sample": bool(payload.get("sample", False)),
        "hidden": bool(payload.get("hidden", False)),
        "date": date,
        "series": series,
        "series_index": series_index,
        "pages": pages,
        "language": language,
        "acquired_from": acquired_from,
        "tags": tags,
        "body": body,
        "_extras": extras,
    }


def serialise_record(record: dict) -> str:
    """Render frontmatter + Markdown in the format the vault uses."""
    def scalar_line(key: str, text: str) -> str:
        return f"{key}: {q(text)}"

    def optional_line(key: str, value: object) -> str:
        if value is None or value == "":
            return f"{key}:"
        return f"{key}: {value}"

    labels = {
        "title": record["title"],
        "cover": record["cover"],
        "shelf_location": record["shelf_location"],
        "series": record["series"],
        "language": record["language"],
        "acquired_from": record["acquired_from"],
        "date": record["date"],
    }
    lines = ["---", scalar_line("title", labels["title"])]
    if record["authors"]:
        lines.append("authors:")
        lines.extend(f"  - {q(author)}" for author in record["authors"])
    else:
        lines.append("authors: []")
    lines.extend([scalar_line("cover", labels["cover"]), scalar_line("shelf_location", labels["shelf_location"])])
    lines.append(f"sample: {'true' if record['sample'] else 'false'}")
    lines.append(f"hidden: {'true' if record['hidden'] else 'false'}")
    lines.append(scalar_line("date", labels["date"]))
    lines.append(scalar_line("series", labels["series"]))
    lines.append(optional_line("series_index", record["series_index"]))
    lines.append(optional_line("pages", record["pages"]))
    lines.append(scalar_line("language", labels["language"]))
    lines.append(scalar_line("acquired_from", labels["acquired_from"]))
    if record["tags"]:
        lines.append("tags:")
        lines.extend(f"  - {tag}" for tag in record["tags"])
    else:
        lines.append("tags: []")
    for extra in record.get("_extras", []):
        if extra.strip():
            lines.extend(extra.splitlines())
    lines.append("---")
    text = "\n".join(lines) + "\n"
    body = record.get("body", "").strip("\n")
    if body:
        text += "\n" + body + "\n"
    return text


def run_checker() -> tuple[bool, str]:
    result = subprocess.run(
        [sys.executable, str(CHECKER)],
        cwd=str(ROOT),
        text=True,
        capture_output=True,
    )
    output = "\n".join(part for part in (result.stdout.strip(), result.stderr.strip()) if part)
    return result.returncode == 0, output


def decode_image(image: object) -> tuple[bytes, str]:
    if not isinstance(image, dict):
        raise ApiError(400, "Image payload is not valid.")
    data = image.get("data", "")
    name = str(image.get("name", "upload.jpg"))
    if not isinstance(data, str) or not data.startswith("data:") or ";base64," not in data:
        raise ApiError(400, "Image must be a base64 data URL.")
    header, encoded = data.split(",", 1)
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError) as exc:
        raise ApiError(400, "Could not decode the image.") from exc
    if not raw:
        raise ApiError(400, "The image is empty.")
    if len(raw) > 40 * 1024 * 1024:
        raise ApiError(413, "That image is over 40 MB. Please use a smaller original.")
    suffix = Path(name).suffix.lower()
    mime = header[5:].split(";", 1)[0].lower()
    if suffix not in IMAGE_SUFFIXES:
        suffix = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif",
            "image/avif": ".avif",
        }.get(mime, "")
    if suffix not in IMAGE_SUFFIXES:
        raise ApiError(400, "Unsupported image type. Use JPEG, PNG, WebP, GIF, or AVIF.")
    return raw, suffix


def save_image(raw: bytes, suffix: str, slug: str) -> str:
    try:
        from PIL import Image  # noqa: F401
        has_pillow = True
    except ImportError:
        has_pillow = False
    if not has_pillow and not shutil.which("magick"):
        raise ApiError(
            500,
            "ImageMagick or Pillow is required to strip EXIF from uploaded images. "
            "Install one and restart the editor.",
        )
    with tempfile.TemporaryDirectory(prefix="dojin-admin-") as folder:
        source = Path(folder) / ("upload" + suffix)
        source.write_bytes(raw)
        try:
            return ingest_image(source, "covers", slug, True, False)
        except (OSError, ValueError, subprocess.CalledProcessError) as exc:
            raise ApiError(
                422,
                "Could not process the image. Make sure ImageMagick or Pillow is installed.",
            ) from exc


def save_record(payload: dict, existing_slug: str | None = None, *, creating: bool = False) -> dict:
    with WRITE_LOCK:
        if existing_slug and not (COMICS / f"{existing_slug}.md").is_file():
            raise ApiError(404, "Record not found.")
        existing = parse_note(COMICS / f"{existing_slug}.md") if existing_slug else None
        record = normalise_record(payload, existing=existing)
        slug = record["slug"]
        note_path = COMICS / f"{slug}.md"
        if creating and note_path.exists():
            raise ApiError(409, f"A record file already exists for the file slug '{slug}'.")
        if existing_slug and (note_path != COMICS / f"{existing_slug}.md"):
            raise ApiError(400, "The file slug cannot be changed on an existing record.")

        old_note = note_path.read_text(encoding="utf-8") if note_path.exists() else None
        old_cover = existing.get("cover", "") if existing else ""
        old_cover_path = (ASSETS / old_cover) if old_cover else None
        old_cover_bytes = old_cover_path.read_bytes() if old_cover_path and old_cover_path.is_file() else None
        new_image = payload.get("image")
        remove_image = bool(payload.get("remove_image"))
        new_cover = old_cover

        if new_image:
            raw, suffix = decode_image(new_image)
            new_cover = save_image(raw, suffix, slug)
        elif remove_image:
            new_cover = ""
        record["cover"] = new_cover

        new_cover_path = (ASSETS / new_cover) if new_cover else None
        try:
            note_path.write_text(serialise_record(record), encoding="utf-8")
            ok, output = run_checker()
            if not ok:
                raise ApiError(422, "The vault check failed, so the change was rolled back.", output=output)
        except Exception:
            if old_note is not None:
                note_path.write_text(old_note, encoding="utf-8")
            else:
                note_path.unlink(missing_ok=True)
            if new_image:
                # If the upload overwrote the old cover, restore its previous bytes.
                if new_cover_path and new_cover_path.is_file():
                    if old_cover_path and new_cover_path.resolve() == old_cover_path.resolve() and old_cover_bytes is not None:
                        new_cover_path.write_bytes(old_cover_bytes)
                    elif not old_cover_path or new_cover_path.resolve() != old_cover_path.resolve():
                        new_cover_path.unlink(missing_ok=True)
            raise

        return {"slug": slug, "output": output, "record": public_record(parse_note(note_path))}


def delete_record(slug: str) -> dict:
    with WRITE_LOCK:
        note_path = COMICS / f"{slug}.md"
        if not note_path.is_file():
            raise ApiError(404, "Record not found.")
        record = parse_note(note_path)
        old_note = note_path.read_text(encoding="utf-8")
        cover = record.get("cover", "")
        cover_path = (ASSETS / cover) if cover else None
        old_cover_bytes = cover_path.read_bytes() if cover_path and cover_path.is_file() else None
        in_use = any(
            other["slug"] != slug and other.get("cover") == cover
            for other in all_records()
        )
        note_path.unlink()
        if cover_path and cover_path.is_file() and not in_use:
            cover_path.unlink()
        ok, output = run_checker()
        if not ok:
            note_path.write_text(old_note, encoding="utf-8")
            if old_cover_bytes is not None and cover_path:
                cover_path.write_bytes(old_cover_bytes)
            raise ApiError(422, "The vault check failed, so the delete was rolled back.", output=output)
        return {"deleted": slug, "output": output}


def add_tag(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError(400, "Expected a JSON object.")
    key = validate_text(payload.get("key"), "Tag key", required=True)
    label = validate_text(payload.get("label"), "Label", required=True)
    description = validate_text(payload.get("description"), "Description", required=True)
    if not TAG_RE.match(key):
        raise ApiError(400, "Tag key must be lowercase group/slug with hyphens, e.g. format/a5.")
    groups, _ = read_taxonomy()
    if key.split("/", 1)[0] not in {group["key"] for group in groups}:
        raise ApiError(400, "That tag group is not listed in data/taxonomy.yaml.")
    _, taxonomy_tags = read_taxonomy()
    if any(tag["key"] == key for tag in taxonomy_tags):
        raise ApiError(409, f"Tag already exists: {key}")
    old_text = TAXONOMY.read_text(encoding="utf-8")
    block = f'  "{key}":\n    label: {q(label)}\n    description: {q(description)}\n'
    separator = "\n" if old_text.endswith("\n") else "\n\n"
    candidate = old_text + separator + block
    with WRITE_LOCK:
        TAXONOMY.write_text(candidate, encoding="utf-8")
        ok, output = run_checker()
        if not ok:
            TAXONOMY.write_text(old_text, encoding="utf-8")
            raise ApiError(422, "Adding that tag failed the vault check and was rolled back.", output=output)
    return {"key": key, "label": label, "description": description, "group": key.split("/", 1)[0], "output": output}


def save_about(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ApiError(400, "Expected a JSON object.")
    title = validate_text(payload.get("title"), "About title", required=True)
    description = validate_text(payload.get("description"), "About description")
    body = payload.get("body", "")
    if not isinstance(body, str):
        raise ApiError(400, "About page content must be text.")
    body = body.replace("\r\n", "\n").replace("\r", "\n").strip("\n")
    existing = read_about()
    about = {
        "title": title,
        "description": description,
        "body": body,
        "_extras": existing.get("_extras", []),
    }
    with WRITE_LOCK:
        old_text = ABOUT.read_text(encoding="utf-8")
        ABOUT.write_text(serialise_about(about), encoding="utf-8")
        ok, output = run_checker()
        if not ok:
            ABOUT.write_text(old_text, encoding="utf-8")
            raise ApiError(422, "The vault check failed, so the About page change was rolled back.", output=output)
    return {"about": public_about(), "output": output}


def _command_text(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bytes):
        return value.decode("utf-8", "replace")
    return str(value)


def deploy_site() -> dict:
    """Validate, build, and publish the catalog to Cloudflare Workers.

    Publishing is local-only like the rest of the editor. It is serialized so
    two clicks cannot upload overlapping builds, and it holds the vault write
    lock so records cannot change while the snapshot is being built.
    """
    if not DEPLOY_LOCK.acquire(blocking=False):
        raise ApiError(409, "A publish is already in progress. Wait for it to finish, then try again.")
    try:
        env = os.environ.copy()
        env["SITE_URL"] = PUBLISH_URL.rstrip("/")
        env["NO_COLOR"] = "1"
        env["WRANGLER_SEND_METRICS"] = "false"
        with WRITE_LOCK:
            try:
                result = subprocess.run(
                    [str(DEPLOY_SCRIPT)],
                    cwd=ROOT,
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=DEPLOY_TIMEOUT,
                )
            except subprocess.TimeoutExpired as exc:
                output = ANSI_ESCAPE.sub("", _command_text(exc.stdout) + _command_text(exc.stderr)).strip()
                raise ApiError(
                    504,
                    f"Publishing timed out after {DEPLOY_TIMEOUT} seconds. Check your connection and try again.",
                    output=output[-20000:],
                ) from exc
            except OSError as exc:
                raise ApiError(500, f"Could not start the deploy script: {exc}") from exc
        output = ANSI_ESCAPE.sub("", (result.stdout or "") + (result.stderr or "")).strip()
        if result.returncode != 0:
            lower = output.lower()
            hint = ""
            if "not authenticated" in lower or ("wrangler" in lower and "login" in lower):
                hint = "Wrangler is not logged in. Run ./scripts/wrangler-login.sh once, then try Publish again. "
            raise ApiError(502, hint + "Publish failed; the live site was not updated.", output=output[-20000:])
        return {
            "ok": True,
            "url": PUBLISH_URL,
            "publishedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
            "output": output[-20000:],
        }
    finally:
        DEPLOY_LOCK.release()


# ---------------------------------------------------------------------------
# HTTP server
# ---------------------------------------------------------------------------


class AdminHandler(BaseHTTPRequestHandler):
    server_version = "DojinLuAdmin/1.0"

    def log_message(self, fmt: str, *args: object) -> None:
        if "/api/" in getattr(self, "path", ""):
            print(f"[admin] {fmt % args}")

    # -- helpers -----------------------------------------------------------

    def _host_ok(self) -> bool:
        host = (self.headers.get("Host") or "").strip().lower()
        hostname = host.rsplit(":", 1)[0] if not host.startswith("[") else host.split("]")[0].lstrip("[")
        return hostname in {"127.0.0.1", "localhost"}

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        parsed = urllib.parse.urlparse(origin)
        return parsed.hostname in {"127.0.0.1", "localhost"}

    def _header(self, status: int, content_type: str, length: int) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()

    def _send_json(self, status: int, payload: object) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._header(status, "application/json; charset=utf-8", len(body))
        self.wfile.write(body)

    def _send_error_json(self, status: int, message: str, output: str = "") -> None:
        payload = {"error": message}
        if output:
            payload["output"] = output
        self._send_json(status, payload)

    def _send_file(self, path: Path, content_type: str | None = None) -> None:
        try:
            data = path.read_bytes()
        except OSError:
            self._send_error_json(404, "File not found.")
            return
        self._header(200, content_type or mimetypes.guess_type(path.name)[0] or "application/octet-stream", len(data))
        self.wfile.write(data)

    def _read_json(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            raise ApiError(400, "Invalid Content-Length.")
        if length <= 0:
            raise ApiError(400, "Request body is empty.")
        if length > MAX_BODY:
            raise ApiError(413, "Request body is too large.")
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ApiError(400, "Request body is not valid JSON.") from exc
        if not isinstance(data, dict):
            raise ApiError(400, "Expected a JSON object.")
        return data

    def _mutation_ok(self) -> bool:
        if not self._host_ok() or not self._origin_ok():
            self._send_error_json(403, "This editor only accepts same-origin local requests.")
            return False
        if self.headers.get(API_HEADER) != "1":
            self._send_error_json(403, "Missing local editor request header.")
            return False
        return True

    # -- routes ------------------------------------------------------------

    def do_GET(self) -> None:  # noqa: N802
        if not self._host_ok():
            self._send_error_json(403, "This editor is local-only.")
            return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path in {"/", "/index.html"}:
            self._send_file(ADMIN_DIR / "index.html", "text/html; charset=utf-8")
            return
        if path in {"/admin.css", "/admin.js"}:
            self._send_file(ADMIN_DIR / path.lstrip("/"))
            return
        if path.startswith("/vendor/"):
            name = path[len("/vendor/") :]
            if name not in {"marked.umd.js", "turndown.umd.js"}:
                self._send_error_json(404, "File not found.")
                return
            self._send_file(ADMIN_DIR / "vendor" / name, "text/javascript; charset=utf-8")
            return
        if path == "/brand.png":
            self._send_file(ROOT / "static" / "apple-touch-icon.png")
            return
        if path.startswith("/media/"):
            relative = path[len("/media/") :]
            target = (ASSETS / relative).resolve()
            try:
                target.relative_to(ASSETS.resolve())
            except ValueError:
                self._send_error_json(400, "Invalid media path.")
                return
            if not target.is_file():
                self._send_error_json(404, "Image not found.")
                return
            self._send_file(target)
            return
        if path == "/api/state":
            try:
                self._send_json(200, build_state())
            except Exception as exc:  # keep the local app usable if a note is malformed
                self._send_error_json(500, f"Could not read the catalog: {exc}")
            return
        if path == "/api/health":
            self._send_json(200, {"ok": True})
            return
        if path == "/favicon.ico":
            self._send_json(204, {})
            return
        self._send_error_json(404, "Not found.")

    def do_POST(self) -> None:  # noqa: N802
        if not self._mutation_ok():
            return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        try:
            if path == "/api/records":
                result = save_record(self._read_json(), creating=True)
                self._send_json(201, result)
                return
            if path == "/api/tags":
                result = add_tag(self._read_json())
                self._send_json(201, result)
                return
            if path == "/api/check":
                ok, output = run_checker()
                self._send_json(200 if ok else 422, {"ok": ok, "output": output})
                return
            if path == "/api/deploy":
                self._read_json()
                self._send_json(200, deploy_site())
                return
            self._send_error_json(404, "Not found.")
        except ApiError as error:
            self._send_error_json(error.status, error.message, error.output)
        except Exception as error:  # pragma: no cover - defensive local-server guard
            self._send_error_json(500, f"Unexpected error: {error}")

    def do_PUT(self) -> None:  # noqa: N802
        if not self._mutation_ok():
            return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        match = re.match(r"^/api/records/([^/]+)$", path)
        try:
            if path == "/api/about":
                self._send_json(200, save_about(self._read_json()))
                return
            if not match:
                self._send_error_json(404, "Not found.")
                return
            slug = match.group(1)
            if not SLUG_RE.match(slug):
                raise ApiError(400, "Invalid file slug.")
            result = save_record(self._read_json(), existing_slug=slug)
            self._send_json(200, result)
        except ApiError as error:
            self._send_error_json(error.status, error.message, error.output)
        except Exception as error:  # pragma: no cover
            self._send_error_json(500, f"Unexpected error: {error}")

    def do_DELETE(self) -> None:  # noqa: N802
        if not self._mutation_ok():
            return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        match = re.match(r"^/api/records/([^/]+)$", path)
        try:
            if not match:
                self._send_error_json(404, "Not found.")
                return
            slug = match.group(1)
            if not SLUG_RE.match(slug):
                raise ApiError(400, "Invalid file slug.")
            self._send_json(200, delete_record(slug))
        except ApiError as error:
            self._send_error_json(error.status, error.message, error.output)
        except Exception as error:  # pragma: no cover
            self._send_error_json(500, f"Unexpected error: {error}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the local Dojin Lu catalog editor.")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Local port (default: 8765)")
    parser.add_argument("--no-open", action="store_true", help="Do not open the browser automatically")
    args = parser.parse_args()

    url = f"http://{HOST}:{args.port}/"
    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer((HOST, args.port), AdminHandler)
    print(f"Dojin Lu local editor → {url}")
    print("Local only: reachable from this computer, not the network. Press Ctrl+C to stop.")
    if not args.no_open:
        threading.Timer(0.35, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
