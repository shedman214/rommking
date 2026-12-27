"""rommking: every border (bezel) a game can be played with.

The browser player and the streamed player both offer a choice. A game's
borders, in the order the first one is the default:

1. this game's own upload,
2. ScreenScraper's border for the game,
3. The Bezel Project's border made for this game, in its game artwork style
   and its console style (with the box and disc),
4. the admin's border for the platform,
5. The Bezel Project's platform frame,
6. extra platform styles from libretro's overlay-borders collection (Nosh01,
   NyNy77 and their variants), downloaded by tools/bezels.

The Bezel Project's per-game art is indexed per platform (file names only) and
downloaded the first time a game asks for it, then kept with the game's other
art. All borders are 1920x1080 PNGs with a transparent window.
"""

from __future__ import annotations

import json
import logging
import os
import re
import urllib.parse
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import httpx

from config import RESOURCES_BASE_PATH
from handler.media import page_art

log = logging.getLogger(__name__)

MAX_BYTES = 12 * 1024 * 1024
RAW_BASE = "https://raw.githubusercontent.com/thebezelproject"
DOWNLOAD_TIMEOUT = 15
# The Bezel Project names files like No-Intro and Redump; the first region
# here that matches wins when only the title does.
PREFERRED_REGIONS = ("(USA", "(World", "(Europe", "(Japan")
BEZEL_PROJECT_STYLES = {
    "game": ("bezelproject-game", "Game art (The Bezel Project)"),
    "system": ("bezelproject-console", "Console art (The Bezel Project)"),
}


@dataclass(frozen=True)
class BezelOption:
    key: str
    label: str
    # Path under the resources folder once it is on disk.
    rel: str
    # Where to fetch it from when it isn't yet: (repo, path in the repo).
    remote: tuple[str, str] | None = None


def _safe(rel: str) -> bool:
    """A path inside the resources folder (stored paths come from scrapers)."""
    return bool(rel) and not os.path.isabs(rel) and ".." not in rel.split("/")


def _exists(rel: str) -> bool:
    return _safe(rel) and os.path.isfile(os.path.join(RESOURCES_BASE_PATH, rel))


def _index_path(slug: str) -> str:
    return os.path.join(
        RESOURCES_BASE_PATH, "platform-bezels", "bezelproject-index", f"{slug}.json"
    )


@lru_cache(maxsize=32)
def _load_index(slug: str, mtime: float) -> dict[str, Any]:
    del mtime  # Part of the cache key, so a refreshed index is read again.
    try:
        with open(_index_path(slug)) as fh:
            data = json.load(fh)
    except OSError, ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def _index(slug: str) -> dict[str, Any]:
    try:
        mtime = os.path.getmtime(_index_path(slug))
    except OSError:
        return {}
    return _load_index(slug, mtime)


def _title_key(text: str) -> str:
    """A file or game name without its tags, for matching: "bloody roar ii"."""
    base = re.sub(r"\s*[\(\[].*$", "", text.lower())
    return re.sub(r"[^a-z0-9]+", " ", base).strip()


def match_file(files: dict[str, str], stems: list[str]) -> str | None:
    """The repo path of the border for one of these names, exact first."""
    for stem in stems:
        if stem and stem in files:
            return files[stem]
    wanted = {_title_key(s) for s in stems if s}
    wanted.discard("")
    if not wanted:
        return None
    candidates = sorted(name for name in files if _title_key(name) in wanted)
    if not candidates:
        return None
    for region in PREFERRED_REGIONS:
        for name in candidates:
            if region in name and "(Beta" not in name and "(Proto" not in name:
                return files[name]
    return files[candidates[0]]


_EXTRA_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,60}$")


def _extras(folder: str, prefix: str) -> list[BezelOption]:
    """Borders listed in `folder/labels.json` ({file stem: label}), in order."""
    try:
        with open(os.path.join(RESOURCES_BASE_PATH, folder, "labels.json")) as fh:
            labels = json.load(fh)
    except OSError, ValueError:
        return []
    out = []
    for key, label in labels.items() if isinstance(labels, dict) else []:
        if not _EXTRA_KEY_RE.match(str(key)):
            continue
        rel = f"{folder}/{key}.png"
        if _exists(rel):
            out.append(BezelOption(f"{prefix}-{key}", str(label), rel))
    return out


def _platform_extras(slug: str) -> list[BezelOption]:
    return _extras(os.path.join("platform-bezels", "extra", slug), "platform")


def game_extras_folder(folder: str) -> str:
    """Where a game keeps more borders of its own, next to custom.png."""
    return f"{folder}/bezel/extra"


def options_for(rom: Any) -> list[BezelOption]:
    """Every border this game can show, the default first."""
    folder = page_art.rom_folder(rom.platform_id, rom.id)
    slug = rom.platform_slug
    options: list[BezelOption] = []

    def add(key: str, label: str, rel: str) -> None:
        if _exists(rel):
            options.append(BezelOption(key, label, rel))

    add("custom", "Your border", page_art.rom_bezel_path(folder))
    options.extend(_extras(game_extras_folder(folder), "game"))
    add(
        "screenscraper",
        "ScreenScraper",
        (rom.ss_metadata or {}).get("bezel_path") or "",
    )
    index = _index(slug)
    stems = [rom.fs_name_no_ext or "", rom.fs_name_no_tags or "", rom.name or ""]
    for style, (key, label) in BEZEL_PROJECT_STYLES.items():
        rel = f"{folder}/bezel/{key}.png"
        if _exists(rel):
            options.append(BezelOption(key, label, rel))
            continue
        entry = index.get(style) or {}
        files = entry.get("files") or {}
        repo = entry.get("repo")
        if repo and (path := match_file(files, stems)):
            options.append(BezelOption(key, label, rel, (repo, path)))
    add("platform-custom", "Your platform border", page_art.platform_bezel_path(slug))
    add("platform", "Platform (The Bezel Project)", f"platform-bezels/{slug}.png")
    options.extend(_platform_extras(slug))
    return options


def ensure_local(option: BezelOption) -> bool:
    """Download a Bezel Project border the first time it is wanted."""
    if _exists(option.rel):
        return True
    if option.remote is None:
        return False
    repo, path = option.remote
    url = f"{RAW_BASE}/{repo}/HEAD/{urllib.parse.quote(path)}"
    try:
        with httpx.Client(
            timeout=DOWNLOAD_TIMEOUT,
            follow_redirects=True,
            headers={"User-Agent": "RomKing borders"},
        ) as client:
            response = client.get(url)
    except httpx.HTTPError as exc:
        log.warning("bezel: couldn't fetch %s: %s", path, exc)
        return False
    data = response.content
    if (
        response.status_code != 200
        or len(data) > MAX_BYTES
        or not data.startswith(b"\x89PNG")
    ):
        log.warning("bezel: %s gave HTTP %s", path, response.status_code)
        return False
    full = os.path.join(RESOURCES_BASE_PATH, option.rel)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    tmp = f"{full}.tmp"
    with open(tmp, "wb") as fh:
        fh.write(data)
    os.replace(tmp, full)
    return True


def url_for(option: BezelOption) -> str | None:
    return page_art.first_url(option.rel)


def read_png(option: BezelOption) -> bytes | None:
    full = os.path.join(RESOURCES_BASE_PATH, option.rel)
    try:
        if os.path.getsize(full) > MAX_BYTES:
            return None
        with open(full, "rb") as fh:
            data = fh.read()
    except OSError:
        return None
    return data if data.startswith(b"\x89PNG") else None
