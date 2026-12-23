"""rommking: fetch a game's page logo and background from SteamGridDB.

Runs inside RomM's scan (right after the cover is downloaded), so a new game
gets its logo + background in seconds, like Plex/Jellyfin, and from the
Library health page's "Fetch art" fix. Same rules as tools/rom_art.py:
best-scored static logo (PNG) and hero, no NSFW/humor, only filling what's
missing. A game RomM couldn't match on SteamGridDB is looked up by exact
title. Every failure is logged and swallowed: art never breaks a scan.
"""

from __future__ import annotations

import asyncio
import os
import re
from io import BytesIO
from typing import Any
from urllib.parse import quote

import httpx
from PIL import Image

from config import RESOURCES_BASE_PATH, STEAMGRIDDB_API_KEY
from handler.media import page_art
from logger.logger import log

API = "https://www.steamgriddb.com/api/v2/"
MAX_BYTES = 25 * 1024 * 1024
# Only a few fetches at once, so a big scan can't flood SteamGridDB or memory.
_LIMIT = asyncio.Semaphore(2)


def _norm(t: str | None) -> str:
    t = (t or "").lower().replace("&", "and")
    t = re.sub(r"\(.*?\)|\[.*?\]", " ", t)
    t = re.sub(r"[^a-z0-9]+", " ", t)
    words = [w for w in t.split() if w != "the"]
    while words and words[-1] in ("version", "edition"):
        words.pop()  # "Pokémon AshGray Version" == "Pokémon AshGray"
    return " ".join(words)


def _best(items: list[dict[str, Any]]) -> dict[str, Any] | None:
    items = [
        i for i in items if i.get("url") and not i.get("nsfw") and not i.get("humor")
    ]
    items.sort(key=lambda i: (i.get("score") or 0, i.get("upvotes") or 0), reverse=True)
    return items[0] if items else None


async def _get(
    client: httpx.AsyncClient, path: str, **params: Any
) -> list[dict[str, Any]]:
    try:
        r = await client.get(API + path, params=params)
    except httpx.HTTPError:
        return []
    if r.status_code != 200:
        return []
    return r.json().get("data") or []


async def _download(client: httpx.AsyncClient, url: str) -> bytes | None:
    try:
        r = await client.get(url, follow_redirects=True)
    except httpx.HTTPError:
        return None
    if r.status_code != 200 or len(r.content) > MAX_BYTES:
        return None
    return r.content


def _save_logo(data: bytes, folder: str) -> None:
    with Image.open(BytesIO(data)) as src:
        im = src.convert("RGBA")
    im.thumbnail((900, 360), Image.Resampling.LANCZOS)
    os.makedirs(folder, exist_ok=True)
    im.save(os.path.join(folder, "logo.png"), optimize=True)
    im.save(os.path.join(folder, "logo.webp"), quality=90)
    im.close()


def _save_hero(data: bytes, folder: str) -> None:
    with Image.open(BytesIO(data)) as src:
        im = src.convert("RGB")
    if im.width > 1920:
        im = im.resize(
            (1920, round(im.height * 1920 / im.width)), Image.Resampling.LANCZOS
        )
    os.makedirs(folder, exist_ok=True)
    im.save(
        os.path.join(folder, "fanart.jpg"), quality=86, optimize=True, progressive=True
    )
    im.save(os.path.join(folder, "fanart.webp"), quality=82)
    im.close()


def has_page_art(platform_id: int, rom_id: int) -> tuple[bool, bool]:
    base = os.path.join(RESOURCES_BASE_PATH, page_art.rom_folder(platform_id, rom_id))
    return (
        os.path.exists(os.path.join(base, "logo", "logo.png"))
        or os.path.exists(os.path.join(base, "logo", "custom.png")),
        os.path.exists(os.path.join(base, "fanart", "fanart.jpg")),
    )


async def find_sgdb_id(name: str | None) -> int | None:
    if not STEAMGRIDDB_API_KEY or not name:
        return None
    want = _norm(name)
    async with httpx.AsyncClient(
        headers={"Authorization": f"Bearer {STEAMGRIDDB_API_KEY}"}, timeout=20
    ) as client:
        for g in await _get(client, "search/autocomplete/" + quote(name, safe="")):
            if _norm(g.get("name")) == want:
                return g.get("id")
    return None


async def fetch_page_art(
    platform_id: int, rom_id: int, sgdb_id: int | None, *, force: bool = False
) -> dict[str, bool]:
    """Fill a game's missing logo/background. Returns what was saved."""
    saved = {"logo": False, "background": False}
    if not STEAMGRIDDB_API_KEY or not sgdb_id:
        return saved
    have_logo, have_hero = has_page_art(platform_id, rom_id)
    if have_logo and have_hero and not force:
        return saved
    base = os.path.join(RESOURCES_BASE_PATH, page_art.rom_folder(platform_id, rom_id))
    async with _LIMIT:
        try:
            async with httpx.AsyncClient(
                headers={"Authorization": f"Bearer {STEAMGRIDDB_API_KEY}"},
                timeout=25,
            ) as client:
                if force or not have_logo:
                    logo = _best(
                        await _get(
                            client,
                            f"logos/game/{sgdb_id}",
                            types="static",
                            mimes="image/png",
                        )
                    )
                    data = logo and await _download(client, logo["url"])
                    if data:
                        await asyncio.to_thread(
                            _save_logo, data, os.path.join(base, "logo")
                        )
                        saved["logo"] = True
                if force or not have_hero:
                    hero = _best(
                        await _get(client, f"heroes/game/{sgdb_id}", types="static")
                    )
                    data = hero and await _download(client, hero["url"])
                    if data:
                        await asyncio.to_thread(
                            _save_hero, data, os.path.join(base, "fanart")
                        )
                        saved["background"] = True
        except Exception as exc:  # art must never break a scan
            log.warning(f"Page art for rom {rom_id} failed: {exc}")
    return saved
