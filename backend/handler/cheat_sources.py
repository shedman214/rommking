"""rommking: cheat sources the server may read for a user.

Two sources, both read only when a user asks for them:

* The libretro cheat database (github.com/libretro/libretro-database),
  which is published for tools like this one. The game's file name picks
  the .cht file for the exact version.
* Single pages of a few cheat sites whose robots.txt allows reading them.
  One page per request, with RomM's own User-Agent, robots.txt checked
  first, a pause between requests to the same site and a cache, so a site
  never sees more than a person browsing would cause.

Sites that refuse servers (GameFAQs) are not listed: users copy those
pages in their own browser instead.
"""

import asyncio
import json
import re
from dataclasses import dataclass
from time import monotonic
from urllib.parse import quote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

from handler.metadata import meta_libretro_handler
from handler.metadata.libretro_handler import (
    _remove_file_extension,
    _strip_paren_tags,
)
from utils.context import ctx_httpx_client

TIMEOUT = 12
CACHE_SECONDS = 24 * 60 * 60
MAX_LISTING_BYTES = 8 * 1024 * 1024
MAX_CHT_BYTES = 512 * 1024
MAX_PAGE_BYTES = 4 * 1024 * 1024
MAX_MATCHES = 12

LIBRETRO_REPO = "libretro/libretro-database"
LIBRETRO_API = f"https://api.github.com/repos/{LIBRETRO_REPO}"
LIBRETRO_RAW = f"https://raw.githubusercontent.com/{LIBRETRO_REPO}/master/cht"

# Sites whose robots.txt allows their cheat pages, with the pause each asks
# for between requests (GameHacking.org sets Crawl-delay: 30).
PAGE_SITES: dict[str, float] = {
    "gamehacking.org": 30.0,
    "cheatcc.com": 5.0,
}


class CheatSourceError(Exception):
    """A cheat source could not be read; the message is safe to show."""


class CheatSourceBusy(CheatSourceError):
    """The site asked for a pause between requests; retry after `seconds`."""

    def __init__(self, seconds: int):
        super().__init__(f"Try again in {seconds} seconds")
        self.seconds = seconds


@dataclass
class _Cached:
    at: float
    value: object


_cache: dict[str, _Cached] = {}
_last_fetch: dict[str, float] = {}
_lock = asyncio.Lock()


def _cached(key: str) -> object | None:
    hit = _cache.get(key)
    if hit and monotonic() - hit.at < CACHE_SECONDS:
        return hit.value
    return None


def _remember(key: str, value: object) -> None:
    if len(_cache) > 500:
        _cache.clear()
    _cache[key] = _Cached(monotonic(), value)


async def _get(url: str, limit: int, accept: str = "*/*") -> bytes:
    client = ctx_httpx_client.get()
    async with client.stream(
        "GET",
        url,
        follow_redirects=False,
        timeout=TIMEOUT,
        headers={"Accept": accept},
    ) as response:
        if response.status_code == 404:
            raise CheatSourceError("Not found")
        if response.is_redirect:
            raise _Redirect(response.headers.get("location") or "")
        if response.status_code >= 400:
            raise CheatSourceError(f"The site answered {response.status_code}")
        body = bytearray()
        async for chunk in response.aiter_bytes():
            if len(body) + len(chunk) > limit:
                raise CheatSourceError("The file is too large")
            body.extend(chunk)
        return bytes(body)


class _Redirect(Exception):
    def __init__(self, location: str):
        super().__init__(location)
        self.location = location


# ---------------------------------------------------------------- libretro


async def libretro_listing(system: str) -> list[str]:
    """The .cht file names libretro has for a system (cached for a day)."""
    key = f"libretro:{system}"
    hit = _cached(key)
    if isinstance(hit, list):
        return hit
    folders = _cached("libretro:folders")
    if not isinstance(folders, dict):
        raw = await _get(
            f"{LIBRETRO_API}/contents/cht?ref=master",
            MAX_LISTING_BYTES,
            "application/vnd.github+json",
        )
        folders = {
            item["name"]: item["sha"]
            for item in json.loads(raw)
            if isinstance(item, dict) and item.get("type") == "dir"
        }
        _remember("libretro:folders", folders)
    sha = folders.get(system)
    if not sha:
        _remember(key, [])
        return []
    raw = await _get(
        f"{LIBRETRO_API}/git/trees/{sha}",
        MAX_LISTING_BYTES,
        "application/vnd.github+json",
    )
    names = sorted(
        item["path"]
        for item in json.loads(raw).get("tree", [])
        if item.get("type") == "blob" and item.get("path", "").endswith(".cht")
    )
    _remember(key, names)
    return names


def libretro_matches(fs_name: str, listing: list[str]) -> list[str]:
    """The files for this game, the exact version first.

    The exact match ignores letter case (libretro writes "Sonic The Hedgehog
    2 (World) (Rev A)"). Other versions of the same title follow, so the user
    can pick a different revision or region; a fuzzy title match is the last
    resort.
    """
    stem = _remove_file_extension(fs_name)
    lower = stem.lower()
    title = _strip_paren_tags(stem).lower()
    exact = [n for n in listing if _remove_file_extension(n).lower() == lower]
    same_title = [
        n
        for n in listing
        if n not in exact
        and _strip_paren_tags(_remove_file_extension(n)).lower() == title
    ]
    matches = exact + same_title
    if not matches:
        fuzzy = meta_libretro_handler._find_fuzzy_match(stem, listing)
        if fuzzy:
            fuzzy_title = _strip_paren_tags(_remove_file_extension(fuzzy)).lower()
            matches = [
                n
                for n in listing
                if _strip_paren_tags(_remove_file_extension(n)).lower() == fuzzy_title
            ]
    return matches[:MAX_MATCHES]


async def libretro_file(system: str, name: str, listing: list[str]) -> str:
    """One .cht file; `name` must come from the system's listing."""
    if name not in listing:
        raise CheatSourceError("Unknown cheat file")
    key = f"libretro-file:{system}/{name}"
    hit = _cached(key)
    if isinstance(hit, str):
        return hit
    raw = await _get(f"{LIBRETRO_RAW}/{quote(system)}/{quote(name)}", MAX_CHT_BYTES)
    text = raw.decode("utf-8", errors="replace")
    _remember(key, text)
    return text


# ------------------------------------------------------------ cheat pages


def page_site(url: str) -> str | None:
    """The listed site a link belongs to, or None."""
    if len(url) > 2048:
        return None
    parts = urlsplit(url.strip())
    if parts.scheme != "https" or parts.username or parts.password or parts.port:
        return None
    host = (parts.hostname or "").lower()
    host = host[4:] if host.startswith("www.") else host
    return host if host in PAGE_SITES else None


async def _robots(origin: str) -> RobotFileParser:
    key = f"robots:{origin}"
    hit = _cached(key)
    if isinstance(hit, RobotFileParser):
        return hit
    parser = RobotFileParser()
    try:
        raw = await _get(f"{origin}/robots.txt", 512 * 1024, "text/plain")
        parser.parse(raw.decode("utf-8", errors="replace").splitlines())
    except CheatSourceError as exc:
        # No robots.txt means no rules; any other failure means "don't".
        if str(exc) != "Not found":
            raise CheatSourceError("The site's rules could not be read") from exc
        parser.parse([])
    except _Redirect:
        parser.parse([])
    _remember(key, parser)
    return parser


_AGENT = "RomM"


async def fetch_cheat_page(url: str) -> tuple[str, str]:
    """(final URL, HTML) of one cheat page from a listed site."""
    site = page_site(url)
    if not site:
        raise CheatSourceError("This site is not supported for direct import")
    hit = _cached(f"page:{url}")
    if isinstance(hit, tuple):
        return hit  # type: ignore[return-value]

    current = url
    for _ in range(4):
        if page_site(current) != site:
            raise CheatSourceError("The page moved to another site")
        parts = urlsplit(current)
        origin = f"https://{parts.hostname}"
        robots = await _robots(origin)
        if not robots.can_fetch(_AGENT, current):
            raise CheatSourceError("The site does not allow reading this page")
        async with _lock:
            wait = PAGE_SITES[site] - (monotonic() - _last_fetch.get(site, -1e9))
            if wait > 0:
                raise CheatSourceBusy(int(wait) + 1)
            _last_fetch[site] = monotonic()
        try:
            raw = await _get(current, MAX_PAGE_BYTES, "text/html")
        except _Redirect as redirect:
            current = urljoin(current, redirect.location)
            continue
        html = raw.decode("utf-8", errors="replace")
        if not re.search(r"<html|<body|<div", html[:20000], re.I):
            raise CheatSourceError("The link is not a web page")
        result = (current, html)
        _remember(f"page:{url}", result)
        return result
    raise CheatSourceError("Too many redirects")
