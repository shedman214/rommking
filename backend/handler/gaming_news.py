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

CACHE_SECONDS = 300
RETRY_SECONDS = 60
MAX_STALE_SECONDS = 86_400
# PC Gamer's feed carries full article bodies and runs to ~6 MB.
MAX_FEED_BYTES = 10_000_000
MAX_ARTICLES = 12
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
    ),
    Publisher(
        "game-informer",
        "Game Informer",
        "https://gameinformer.com/",
        "https://gameinformer.com/rss.xml",
        frozenset({"gameinformer.com", "www.gameinformer.com"}),
    ),
    Publisher(
        "ign",
        "IGN",
        "https://www.ign.com/",
        "https://www.ign.com/rss/v2/articles/feed",
        frozenset({"ign.com", "www.ign.com"}),
    ),
    Publisher(
        "pc-gamer",
        "PC Gamer",
        "https://www.pcgamer.com/",
        "https://www.pcgamer.com/feeds.xml",
        frozenset({"pcgamer.com", "www.pcgamer.com"}),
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
