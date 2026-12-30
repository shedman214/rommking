from unittest.mock import AsyncMock, patch

import pytest
from defusedxml.common import DefusedXmlException

from handler.gaming_news import (
    CACHE_SECONDS,
    MAX_ARTICLES,
    PUBLISHERS,
    GamingNewsCache,
    parse_feed,
)


def test_feed_sorts_deduplicates_and_rejects_untrusted_links():
    feed = b"""<rss><channel>
        <item><title>Old</title><link>https://gameinformer.com/old</link>
          <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item>
        <item><title>New</title><link>https://gameinformer.com/new</link>
          <pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate></item>
        <item><title>Duplicate</title><link>https://gameinformer.com/new</link></item>
        <item><title>Bad</title><link>javascript:alert(1)</link></item>
        <item><title>Private</title><link>https://127.0.0.1/news</link></item>
        <item><title>Impostor</title><link>https://gameinformer.com.evil.test/</link></item>
    </channel></rss>"""
    articles = parse_feed(feed, PUBLISHERS[1])
    assert [article.title for article in articles] == ["New", "Old"]


def test_atom_links_and_dtd_rejection():
    feed = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry>
        <title>New story</title><link href="https://www.ign.com/story"/>
        <published>2026-12-15T10:00:00Z</published></entry></feed>"""
    assert parse_feed(feed, PUBLISHERS[2])[0].title == "New story"
    with pytest.raises(DefusedXmlException):
        parse_feed(b'<!DOCTYPE rss [<!ENTITY x "boom">]><rss>&x;</rss>', PUBLISHERS[0])


def test_latest_ranews_issue_survives_the_article_cap():
    items = "".join(
        f"<item><title>News {day}</title>"
        f"<link>https://retroachievements.org/news/{day}</link>"
        f"<pubDate>{day:02d} Dec 2026 10:00:00 GMT</pubDate></item>"
        for day in range(10, 10 + MAX_ARTICLES + 4)
    )
    issues = (
        "<item><title>October 2026 RANews</title>"
        "<link>https://news.retroachievements.org/oct</link>"
        "<pubDate>01 Nov 2026 10:00:00 GMT</pubDate></item>"
        "<item><title>November 2026 RANews</title>"
        "<link>https://news.retroachievements.org/nov</link>"
        "<pubDate>01 Dec 2026 10:00:00 GMT</pubDate></item>"
    )
    feed = f"<rss><channel>{items}{issues}</channel></rss>".encode()
    articles = parse_feed(feed, PUBLISHERS[0])
    assert len(articles) == MAX_ARTICLES + 1
    assert articles[-1].title == "November 2026 RANews"


@pytest.mark.asyncio
async def test_cache_refreshes_and_keeps_last_good_result():
    cache = GamingNewsCache()
    fetch = AsyncMock(
        return_value=parse_feed(
            b"<rss><channel><item><title>Story</title><link>https://gameinformer.com/story</link></item></channel></rss>",
            PUBLISHERS[1],
        )
    )
    with patch("handler.gaming_news.fetch_feed", fetch), patch(
        "handler.gaming_news.monotonic", return_value=1000
    ) as now:
        initial = await cache.get()
        assert fetch.await_count == len(PUBLISHERS)
        assert not initial[1].stale
        await cache.get()
        assert fetch.await_count == len(PUBLISHERS)
        now.return_value += CACHE_SECONDS + 1
        fetch.side_effect = TimeoutError
        stale = await cache.get()
        assert stale[1].stale
        assert stale[1].articles == initial[1].articles
        assert stale[1].fetched_at == initial[1].fetched_at
