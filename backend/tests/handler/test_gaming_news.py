from unittest.mock import AsyncMock, patch

import pytest
from defusedxml.common import DefusedXmlException

from handler.gaming_news import (
    CACHE_SECONDS,
    MAX_ARTICLES,
    PUBLISHERS,
    GamingNewsCache,
    add_ra_art,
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


def test_pictures_and_summaries_come_only_from_publisher_hosts():
    feed = b"""<rss xmlns:media="http://search.yahoo.com/mrss/"><channel>
        <item><title>Thumb</title><link>https://www.ign.com/a</link>
          <media:thumbnail url="https://assets-prd.ignimgs.com/a.jpg"/>
          <description>&lt;p&gt;Big &lt;b&gt;news&lt;/b&gt; today.&lt;/p&gt;</description></item>
        <item><title>Inline</title><link>https://www.ign.com/b</link>
          <description><![CDATA[<img src="https://assets-prd.ignimgs.com/b.webp"> Text]]></description></item>
        <item><title>Tracker</title><link>https://www.ign.com/c</link>
          <media:thumbnail url="https://evil.test/pixel.gif"/>
          <description><![CDATA[<img src="http://assets-prd.ignimgs.com/plain.jpg">]]></description></item>
    </channel></rss>"""
    articles = {a.title: a for a in parse_feed(feed, PUBLISHERS[2])}
    assert articles["Thumb"].image_url == "https://assets-prd.ignimgs.com/a.jpg"
    assert articles["Thumb"].summary == "Big news today."
    assert articles["Inline"].image_url == "https://assets-prd.ignimgs.com/b.webp"
    assert articles["Tracker"].image_url is None


def test_long_summaries_are_trimmed_on_a_word():
    words = " ".join(["arcade"] * 80)
    feed = f"""<rss><channel><item><title>Long</title>
        <link>https://www.pcgamer.com/long</link>
        <description>{words}</description></item></channel></rss>""".encode()
    summary = parse_feed(feed, PUBLISHERS[3])[0].summary
    assert summary is not None
    assert len(summary) <= 220
    assert summary.endswith("arcade\u2026")


@pytest.mark.asyncio
async def test_retroachievements_game_posts_get_box_art():
    feed = b"""<rss><channel>
        <item><title>New Sets: Xanadu</title>
          <link>https://retroachievements.org/game/4706</link></item>
        <item><title>Weekly Topic</title>
          <link>https://retroachievements.org/forums/topic/1</link></item>
    </channel></rss>"""
    articles = parse_feed(feed, PUBLISHERS[0])
    lookup = AsyncMock(return_value={"ImageBoxArt": "/Images/019797.png"})
    with patch(
        "handler.metadata.meta_ra_handler.ra_service.get_game_extended_details",
        lookup,
    ):
        result = {a.title: a for a in await add_ra_art(articles)}
        await add_ra_art(articles)
    assert (
        result["New Sets: Xanadu"].image_url
        == "https://media.retroachievements.org/Images/019797.png"
    )
    assert result["Weekly Topic"].image_url is None
    lookup.assert_awaited_once_with(4706)
