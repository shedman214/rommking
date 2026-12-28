"""Page art: the logos and wide backdrops shown on game and collection pages.

Files live beside each item's other resources:

  roms/<platform_id>/<rom_id>/logo/      custom.png (uploaded), logo.png (fetched)
  roms/<platform_id>/<rom_id>/fanart/    backdrop-*.jpg (uploaded), fanart.jpg (fetched)
  virtual_collections/<type>/<slug>/     logo-custom.png, logo.png, backdrop-*.jpg, hero.jpg

Uploaded files win over fetched ones and are never touched by the fetchers,
which only write logo.png / fanart.jpg / hero.jpg. Every image also has a
.webp sibling, because the frontend asks for that when the browser takes it.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import time
from io import BytesIO

from PIL import Image

from config import FRONTEND_RESOURCES_PATH, RESOURCES_BASE_PATH

BACKDROP_PREFIX = "backdrop-"
BACKDROP_RE = re.compile(r"^backdrop-[0-9a-z-]+\.jpg$")
MAX_BACKDROP_WIDTH = 2560
MAX_LOGO_BOX = (1200, 480)


def rom_folder(platform_id: int, rom_id: int) -> str:
    return f"roms/{platform_id}/{rom_id}"


def virtual_collection_folder(type_: str, name: str) -> str:
    """Where a virtual collection's poster and page art live (same rule as the generator)."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60] or "x"
    digest = hashlib.sha1(f"{type_}|{name}".encode()).hexdigest()[:8]
    return f"virtual_collections/{type_}/{slug}-{digest}"


def _url(rel: str) -> str | None:
    try:
        stamp = int(os.path.getmtime(os.path.join(RESOURCES_BASE_PATH, rel)))
    except OSError:
        return None
    return f"{FRONTEND_RESOURCES_PATH}/{rel}?ts={stamp}"


def _backdrops_in(folder: str) -> list[str]:
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    try:
        names = os.listdir(full)
    except OSError:
        return []
    return sorted(n for n in names if BACKDROP_RE.match(n))


def first_url(*rels: str) -> str | None:
    for rel in rels:
        if url := _url(rel):
            return url
    return None


def backdrop_entries(folder: str, fetched: str) -> list[tuple[str, str | None]]:
    """(url, uploaded file name or None) for every backdrop, uploads first."""
    entries: list[tuple[str, str | None]] = []
    for name in _backdrops_in(folder):
        if url := _url(f"{folder}/{name}"):
            entries.append((url, name))
    if url := _url(f"{folder}/{fetched}"):
        entries.append((url, None))
    return entries


# ---------------- writing uploads ----------------


def _open(data: bytes) -> Image.Image:
    im = Image.open(BytesIO(data))
    im.load()
    return im


def save_backdrop(folder: str, data: bytes) -> str:
    """Store an uploaded backdrop and return its file name."""
    im = _open(data).convert("RGB")
    if im.width > MAX_BACKDROP_WIDTH:
        im = im.resize(
            (MAX_BACKDROP_WIDTH, round(im.height * MAX_BACKDROP_WIDTH / im.width)),
            Image.Resampling.LANCZOS,
        )
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    os.makedirs(full, exist_ok=True)
    name = f"{BACKDROP_PREFIX}{int(time.time())}-{secrets.token_hex(3)}.jpg"
    im.save(os.path.join(full, name), quality=88, optimize=True, progressive=True)
    im.save(os.path.join(full, name[:-4] + ".webp"), quality=84)
    return name


def delete_backdrop(folder: str, name: str) -> bool:
    if not BACKDROP_RE.match(name):
        return False
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    found = False
    for candidate in (name, name[:-4] + ".webp"):
        try:
            os.remove(os.path.join(full, candidate))
            found = True
        except FileNotFoundError:
            pass
    return found


def save_logo(folder: str, file_name: str, data: bytes) -> None:
    im = _open(data).convert("RGBA")
    im.thumbnail(MAX_LOGO_BOX, Image.Resampling.LANCZOS)
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    os.makedirs(full, exist_ok=True)
    im.save(os.path.join(full, file_name), optimize=True)
    im.save(os.path.join(full, file_name[:-4] + ".webp"), quality=92)


def delete_logo(folder: str, file_name: str) -> bool:
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    found = False
    for candidate in (file_name, file_name[:-4] + ".webp"):
        try:
            os.remove(os.path.join(full, candidate))
            found = True
        except FileNotFoundError:
            pass
    return found


# ---------------- theme music (Plex/Jellyfin-style theme.mp3) ----------------

THEME_EXTS = (".mp3", ".ogg", ".m4a", ".opus", ".flac", ".wav")
# rommking: a game can hold several theme songs. The first upload of old was
# theme.<ext>; each new one is theme-<time>-<name>.<ext>, so they list in the
# order they were added.
MAX_THEMES = 10
THEME_FILE_RE = re.compile(
    r"^theme(-[0-9a-z][0-9a-z-]{0,80})?\.(mp3|ogg|m4a|opus|flac|wav)$"
)


_STAMP_RE = re.compile(r"^theme-(\d+)-")


def theme_files(folder: str) -> list[str]:
    """The theme songs in `folder`, oldest first (theme.<ext> leads)."""
    try:
        names = os.listdir(os.path.join(RESOURCES_BASE_PATH, folder))
    except OSError:
        return []
    found = [n for n in names if THEME_FILE_RE.match(n)]
    return sorted(found, key=lambda n: (not n.startswith("theme."), n))


# Each upload's original title ("03. Just Blaze - Z Beat"), which the file
# name can only keep as a lowercase slug.
THEME_TITLES = "titles.json"


def _read_titles(folder: str) -> dict[str, str]:
    try:
        with open(os.path.join(RESOURCES_BASE_PATH, folder, THEME_TITLES)) as fh:
            data = json.load(fh)
    except OSError, ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {str(k): str(v) for k, v in data.items() if isinstance(v, str)}


def _write_titles(folder: str, titles: dict[str, str]) -> None:
    path = os.path.join(RESOURCES_BASE_PATH, folder, THEME_TITLES)
    if not titles:
        try:
            os.remove(path)
        except FileNotFoundError:
            pass
        return
    with open(path, "w") as fh:
        json.dump(titles, fh, ensure_ascii=False, indent=1)


def theme_title(name: str, folder: str | None = None) -> str:
    """A readable title for a stored theme song: its original title when
    known, or one made from the file name."""
    if folder is not None and (kept := _read_titles(folder).get(name)):
        return kept
    match = re.match(r"^theme-\d+-(.+)\.[a-z0-9]+$", name)
    if not match:
        return ""
    return match.group(1).replace("-", " ").strip()


def theme_entries(folder: str) -> list[tuple[str, str]]:
    """(file name, url) for each theme song in `folder`."""
    out = []
    for name in theme_files(folder):
        if url := _url(f"{folder}/{name}"):
            out.append((name, url))
    return out


def theme_url(folder: str) -> str | None:
    """The first theme song in `folder`, if any."""
    entries = theme_entries(folder)
    return entries[0][1] if entries else None


def delete_theme(folder: str, name: str | None = None) -> bool:
    """Remove one theme song by file name, or all of them."""
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    if name is not None and not THEME_FILE_RE.match(name):
        return False
    found = False
    titles = _read_titles(folder)
    for n in [name] if name is not None else theme_files(folder):
        try:
            os.remove(os.path.join(full, n))
            found = True
        except FileNotFoundError:
            pass
        titles.pop(n, None)
    if found:
        _write_titles(folder, titles)
    return found


def add_theme(folder: str, ext: str, data: bytes, original_name: str = "") -> str:
    """Store one more theme song and return its file name."""
    ext = ext.lower()
    if ext not in THEME_EXTS:
        raise ValueError(f"unsupported audio type {ext!r}")
    if len(theme_files(folder)) >= MAX_THEMES:
        raise ValueError(f"a game holds at most {MAX_THEMES} theme songs")
    stem = os.path.splitext(os.path.basename(original_name))[0].lower()
    slug = re.sub(r"[^0-9a-z]+", "-", stem).strip("-")[:60] or "theme"
    full = os.path.join(RESOURCES_BASE_PATH, folder)
    os.makedirs(full, exist_ok=True)
    # Keep upload order even for two songs added in the same millisecond.
    stamps = [int(m.group(1)) for n in theme_files(folder) if (m := _STAMP_RE.match(n))]
    stamp = max([int(time.time() * 1000), *(s + 1 for s in stamps)])
    name = f"theme-{stamp}-{slug}{ext}"
    with open(os.path.join(full, name), "wb") as fh:
        fh.write(data)
    title = os.path.splitext(os.path.basename(original_name))[0].strip()[:120]
    if title:
        titles = _read_titles(folder)
        titles[name] = title
        _write_titles(folder, titles)
    return name


# ---------------- Preludarr game themes (rommking) ----------------
# Preludarr's "Games" root folder keeps one folder per game, named
# "<Game> (<Platform>) {romm-<id>}", each with a theme.mp3. Put that root inside
# RomM's resources (default <resources>/preludarr-games) and RomM plays it.

PRELUDARR_GAMES_DIR = os.environ.get(
    "ROMKING_PRELUDARR_GAMES_DIR", os.path.join(RESOURCES_BASE_PATH, "preludarr-games")
)
_PRELUDARR_TAG = re.compile(r"\{romm-(\d{1,9})\}\s*$")
_preludarr_index: dict[str, object] = {"mtime": None, "ids": {}}


def _preludarr_folders() -> dict[int, str]:
    """rom id -> folder name, rebuilt only when the root's listing changes."""
    try:
        mtime = os.stat(PRELUDARR_GAMES_DIR).st_mtime_ns
    except OSError:
        return {}
    if _preludarr_index["mtime"] != mtime:
        ids: dict[int, str] = {}
        try:
            for name in os.listdir(PRELUDARR_GAMES_DIR):
                m = _PRELUDARR_TAG.search(name)
                if m:
                    ids.setdefault(int(m.group(1)), name)
        except OSError:
            return {}
        _preludarr_index.update(mtime=mtime, ids=ids)
    return _preludarr_index["ids"]  # type: ignore[return-value]


def preludarr_theme_url(rom_id: int) -> str | None:
    from urllib.parse import quote

    name = _preludarr_folders().get(rom_id)
    if not name:
        return None
    path = os.path.join(PRELUDARR_GAMES_DIR, name, "theme.mp3")
    try:
        st = os.stat(path)
    except OSError:
        return None
    if st.st_size <= 0:
        return None
    rel = os.path.relpath(path, RESOURCES_BASE_PATH)
    if rel.startswith(".."):
        return None  # outside resources: not served by RomM
    return f"{FRONTEND_RESOURCES_PATH}/{quote(rel)}?ts={int(st.st_mtime)}"


# ---------------- bezels (rommking) ----------------
# A bezel is the frame around the game picture: a 16:9 PNG with a transparent
# window. Kept as PNG (the transparency is the point), fitted into 1920x1080.
BEZEL_BOX = (1920, 1080)


def save_bezel(rel_path: str, data: bytes) -> None:
    im = _open(data).convert("RGBA")
    im.thumbnail(BEZEL_BOX, Image.Resampling.LANCZOS)
    full = os.path.join(RESOURCES_BASE_PATH, rel_path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    im.save(full, optimize=True)


def delete_bezel(rel_path: str) -> bool:
    try:
        os.remove(os.path.join(RESOURCES_BASE_PATH, rel_path))
        return True
    except FileNotFoundError:
        return False


def rom_bezel_path(folder: str) -> str:
    return f"{folder}/bezel/custom.png"


def platform_bezel_path(slug: str) -> str:
    return f"platform-bezels/{slug}-custom.png"


# ---------------- platform icons (rommking) ----------------
# Keyed by platform id, not slug: two folders mapped to one system with
# `system.versions` share a slug but each keeps its own icon.

ICON_BOX = (256, 256)


def platform_icon_path(platform_id: int) -> str:
    return f"platform-icons/{platform_id}-custom.png"


def platform_icon_url(platform_id: int) -> str | None:
    return _url(platform_icon_path(platform_id))


def save_platform_icon(rel_path: str, data: bytes) -> None:
    im = _open(data).convert("RGBA")
    if bbox := im.getbbox():
        im = im.crop(bbox)
    im.thumbnail(ICON_BOX, Image.Resampling.LANCZOS)
    full = os.path.join(RESOURCES_BASE_PATH, rel_path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    im.save(full, optimize=True)
