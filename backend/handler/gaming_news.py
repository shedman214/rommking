import asyncio
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from time import monotonic
from urllib.parse import urljoin, urlsplit
from xml.etree.ElementTree import Element, ParseError  # nosec B405

import httpx2
from defusedxml import ElementTree  # The only XML parser used for publisher input.
from defusedxml.common import DefusedXmlException

from endpoints.responses.gaming_news import GamingNewsArticle, GamingNewsSource
from utils.context import ctx_httpx_client
from utils.html_text import html_to_text

CACHE_SECONDS = 300
RETRY_SECONDS = 60
MAX_STALE_SECONDS = 86_400
# PC Gamer's feed carries full article bodies and runs to ~6 MB.
MAX_FEED_BYTES = 10_000_000
MAX_ARTICLES = 12
MAX_SUMMARY = 220
MAX_RA_ART = 500
RA_MEDIA = "https://media.retroachievements.org"
RA_GAME_LINK = re.compile(r"^https://(?:www\.)?retroachievements\.org/game/(\d+)(?:[/?#]|$)")
IMG_SRC = re.compile(r"""<img\b[^>]*?\bsrc=["']([^"']+)["']""", re.IGNORECASE)
IMAGE_EXT = re.compile(r"\.(?:jpe?g|png|webp|gif|avif)(?:$|[?#])", re.IGNORECASE)
FEED_TIMEOUT = 8


@dataclass(frozen=True)
class Publisher:
    id: str
    name: str
    website: str
    feed: str
    hosts: frozenset[str]
    feed_hosts: frozenset[str] = frozenset()
    # The newest article matching this is kept even past MAX_ARTICLES, so a
    # monthly issue (RANews) stays reachable after a busy news week.
    keep_latest: re.Pattern[str] | None = None
    # Hosts article pictures may come from; anything else is dropped.
    image_hosts: frozenset[str] = frozenset()

    def allows(self, url: str, *, feed: bool = False) -> bool:
        try:
            parsed = urlsplit(url)
            hosts = self.hosts | self.feed_hosts if feed else self.hosts
            return (
                parsed.scheme == "https"
                and "\\" not in url
                and parsed.hostname in hosts
                and parsed.port in (None, 443)
                and not parsed.username
                and not parsed.password
            )
        except ValueError:
            return False

    def allows_image(self, url: str) -> bool:
        try:
            parsed = urlsplit(url)
            return (
                parsed.scheme == "https"
                and parsed.hostname in self.image_hosts
                and parsed.port in (None, 443)
                and not parsed.username
                and not parsed.password
                and len(url) <= 2048
                and not any(c in url for c in "\\\"'<> ")
            )
        except ValueError:
            return False


PUBLISHERS = (
    Publisher(
        "retro",
        "RetroAchievements",
        "https://news.retroachievements.org/",
        "https://retroachievements.org/rss-news",
        frozenset(
            {
                "retroachievements.org",
                "www.retroachievements.org",
                "news.retroachievements.org",
            }
        ),
        keep_latest=re.compile(r"\bRANews\b", re.IGNORECASE),
        image_hosts=frozenset({"media.retroachievements.org"}),
    ),
    Publisher(
        "game-informer",
        "Game Informer",
        "https://gameinformer.com/",
        "https://gameinformer.com/rss.xml",
        frozenset({"gameinformer.com", "www.gameinformer.com"}),
        image_hosts=frozenset({"static.gameinformer.com", "www.gameinformer.com"}),
    ),
    Publisher(
        "ign",
        "IGN",
        "https://www.ign.com/",
        "https://www.ign.com/rss/v2/articles/feed",
        frozenset({"ign.com", "www.ign.com"}),
        image_hosts=frozenset({"assets-prd.ignimgs.com", "assets.ign.com"}),
    ),
    Publisher(
        "pc-gamer",
        "PC Gamer",
        "https://www.pcgamer.com/",
        "https://www.pcgamer.com/feeds.xml",
        frozenset({"pcgamer.com", "www.pcgamer.com"}),
        image_hosts=frozenset({"cdn.mos.cms.futurecdn.net"}),
    ),
)


def _published(value: str) -> datetime | None:
    if not value:
        return None
    try:
        date = parsedate_to_datetime(value)
    except (ValueError, TypeError, OverflowError):
        try:
            date = datetime.fromisoformat(value)
        except ValueError:
            return None
    return date.replace(tzinfo=UTC) if date.tzinfo is None else date.astimezone(UTC)


def _text(entry: Element, *names: str) -> str:
    for name in names:
        for child in entry:
            if child.tag.rsplit("}", 1)[-1] == name and child.text:
                return child.text.strip()
    return ""


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _image(entry: Element, publisher: Publisher) -> str | None:
    """The article's picture: media tags, an image enclosure, then the first <img>."""
    candidates: list[str] = []
    for child in entry.iter():
        name = _local(child.tag)
        url = child.attrib.get("url", "")
        if name == "thumbnail" and url:
            candidates.append(url)
        elif name in {"content", "enclosure"} and url:
            kind = child.attrib.get("type", "") + child.attrib.get("medium", "")
            if "image" in kind or IMAGE_EXT.search(url):
                candidates.append(url)
    for child in entry:
        if _local(child.tag) in {"description", "encoded", "content", "summary"}:
            candidates.extend(IMG_SRC.findall(child.text or ""))
    for candidate in candidates:
        url = urljoin(publisher.website, candidate.strip().replace("&amp;", "&"))
        if publisher.allows_image(url):
            return url
    return None


def _summary(entry: Element) -> str | None:
    raw = _text(entry, "description", "summary")
    text = " ".join(html_to_text(raw).split())
    if not text:
        return None
    if len(text) > MAX_SUMMARY:
        text = text[: MAX_SUMMARY - 1].rsplit(" ", 1)[0] + "\u2026"
    return text


def parse_feed(xml: bytes, publisher: Publisher) -> list[GamingNewsArticle]:
    root = ElementTree.fromstring(xml, forbid_dtd=True)
    if root.tag.rsplit("}", 1)[-1] not in {"rss", "feed", "RDF"}:
        raise ValueError("Not an RSS or Atom feed")
    articles: dict[str, GamingNewsArticle] = {}
    for entry in root.iter():
        if entry.tag.rsplit("}", 1)[-1] not in {"item", "entry"}:
            continue
        title = " ".join(_text(entry, "title").split())[:300]
        link = _text(entry, "origLink", "link")
        if not link:
            link = next(
                (
                    child.attrib.get("href", "")
                    for child in entry
                    if child.tag.rsplit("}", 1)[-1] == "link"
                    and child.attrib.get("rel", "alternate") == "alternate"
                ),
                "",
            )
        if not title or not link:
            continue
        url = urljoin(publisher.website, link)
        if not publisher.allows(url) or len(url) > 2048 or url in articles:
            continue
        articles[url] = GamingNewsArticle(
            title=title,
            url=url,
            published_at=_published(
                _text(entry, "pubDate", "published", "updated", "date")
            ),
            image_url=_image(entry, publisher),
            summary=_summary(entry),
        )
    ordered = sorted(
        articles.values(),
        key=lambda article: article.published_at or datetime.min.replace(tzinfo=UTC),
        reverse=True,
    )
    latest = ordered[:MAX_ARTICLES]
    if publisher.keep_latest:
        pinned = next(
            (a for a in ordered if publisher.keep_latest.search(a.title)), None
        )
        if pinned and pinned not in latest:
            latest.append(pinned)
    return latest


async def fetch_feed(publisher: Publisher) -> list[GamingNewsArticle]:
    url = publisher.feed
    client = ctx_httpx_client.get()
    async with asyncio.timeout(FEED_TIMEOUT):
        for _ in range(4):
            if not publisher.allows(url, feed=True):
                raise ValueError("Unexpected publisher redirect")
            async with client.stream(
                "GET", url, follow_redirects=False, timeout=FEED_TIMEOUT
            ) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise ValueError("Redirect without location")
                    url = urljoin(url, location)
                    continue
                response.raise_for_status()
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > MAX_FEED_BYTES:
                        raise ValueError("Feed exceeded size limit")
                    body.extend(chunk)
                return parse_feed(bytes(body), publisher)
    raise ValueError("Too many redirects")


_ra_art: dict[int, str | None] = {}


async def _ra_box_art(game_id: int) -> str | None:
    """Box art for a RetroAchievements game, remembered for the process lifetime."""
    if game_id in _ra_art:
        return _ra_art[game_id]
    from handler.metadata import meta_ra_handler

    art: str | None = None
    try:
        details = await meta_ra_handler.ra_service.get_game_extended_details(game_id)
    except Exception:  # noqa: BLE001 - art is decoration; never fail the feed
        return None
    if details:
        path = details.get("ImageBoxArt") or details.get("ImageIcon") or ""
        if path.startswith("/Images/"):
            art = RA_MEDIA + path
    if len(_ra_art) >= MAX_RA_ART:
        _ra_art.clear()
    _ra_art[game_id] = art
    return art


async def add_ra_art(articles: list[GamingNewsArticle]) -> list[GamingNewsArticle]:
    """Give RetroAchievements posts that link to a game that game's box art."""
    result = []
    for article in articles:
        match = RA_GAME_LINK.match(article.url)
        if match and not article.image_url:
            art = await _ra_box_art(int(match.group(1)))
            if art:
                article = article.model_copy(update={"image_url": art})
        result.append(article)
    return result


@dataclass
class CacheEntry:
    source: GamingNewsSource
    retry_at: float
    success_at: float | None


class GamingNewsCache:
    def __init__(self) -> None:
        self._entries: dict[str, CacheEntry] = {}
        self._lock = asyncio.Lock()

    async def _refresh(self, publisher: Publisher) -> GamingNewsSource:
        now = monotonic()
        entry = self._entries.get(publisher.id)
        if entry and entry.retry_at > now:
            return entry.source
        try:
            articles = await fetch_feed(publisher)
            if publisher.id == "retro":
                articles = await add_ra_art(articles)
        except (
            httpx2.HTTPError,
            TimeoutError,
            ValueError,
            ParseError,
            DefusedXmlException,
        ):
            previous = (
                entry
                if entry
                and entry.success_at is not None
                and now - entry.success_at < MAX_STALE_SECONDS
                else None
            )
            result = GamingNewsSource(
                id=publisher.id,
                name=publisher.name,
                website=publisher.website,
                articles=previous.source.articles if previous else [],
                fetched_at=previous.source.fetched_at if previous else None,
                stale=True,
            )
            self._entries[publisher.id] = CacheEntry(
                result, now + RETRY_SECONDS, previous.success_at if previous else None
            )
        else:
            result = GamingNewsSource(
                id=publisher.id,
                name=publisher.name,
                website=publisher.website,
                articles=articles,
                fetched_at=datetime.now(UTC),
                stale=False,
            )
            self._entries[publisher.id] = CacheEntry(result, now + CACHE_SECONDS, now)
        return result

    async def get(self) -> list[GamingNewsSource]:
        async with self._lock:
            return list(await asyncio.gather(*(self._refresh(p) for p in PUBLISHERS)))


gaming_news_cache = GamingNewsCache()
