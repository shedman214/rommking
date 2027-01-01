import pytest

from handler import cheat_sources
from handler.cheat_sources import (
    CheatSourceBusy,
    CheatSourceError,
    fetch_cheat_page,
    libretro_file,
    libretro_matches,
    page_site,
)

LISTING = [
    "Sonic The Hedgehog 2 (World).cht",
    "Sonic The Hedgehog 2 (World) (Rev A).cht",
    "Sonic The Hedgehog 3 (USA).cht",
    "Streets of Rage 2 (USA).cht",
]


@pytest.fixture(autouse=True)
def _fresh_state():
    cheat_sources._cache.clear()
    cheat_sources._last_fetch.clear()
    yield
    cheat_sources._cache.clear()
    cheat_sources._last_fetch.clear()


def test_exact_version_comes_first_ignoring_case():
    assert libretro_matches("Sonic the Hedgehog 2 (World) (Rev A).md", LISTING) == [
        "Sonic The Hedgehog 2 (World) (Rev A).cht",
        "Sonic The Hedgehog 2 (World).cht",
    ]


def test_other_versions_of_the_title_are_offered():
    assert libretro_matches("Sonic the Hedgehog 2 (Japan).md", LISTING) == [
        "Sonic The Hedgehog 2 (World).cht",
        "Sonic The Hedgehog 2 (World) (Rev A).cht",
    ]


def test_unknown_game_has_no_matches():
    assert libretro_matches("Pocket Quest (USA).nes", LISTING) == []


async def test_libretro_file_only_reads_listed_names():
    with pytest.raises(CheatSourceError):
        await libretro_file("Sega - Mega Drive - Genesis", "../../secret", LISTING)


@pytest.mark.parametrize(
    ("url", "site"),
    [
        ("https://gamehacking.org/game/1234", "gamehacking.org"),
        # SuperCheats pages are prose and Neoseeker refuses servers (403).
        ("https://www.supercheats.com/genesis/x.htm", None),
        ("https://www.neoseeker.com/sonic-2/cheats/", None),
        ("https://www.cheatcc.com/genesis/sonic2.html", "cheatcc.com"),
        ("https://gamefaqs.gamespot.com/pc/1-sonic/cheats", None),
        ("http://gamehacking.org/game/1", None),
        ("https://gamehacking.org:8443/game/1", None),
        ("https://user:pw@gamehacking.org/game/1", None),
        ("https://gamehacking.org.evil.example/game/1", None),
    ],
)
def test_only_listed_sites_over_https(url, site):
    assert page_site(url) == site


class _FakeFetch:
    def __init__(self, pages: dict[str, bytes | Exception]):
        self.pages = pages
        self.calls: list[str] = []

    async def __call__(self, url, limit, accept="*/*"):
        self.calls.append(url)
        page = self.pages.get(url, CheatSourceError("Not found"))
        if isinstance(page, Exception):
            raise page
        return page


async def test_page_is_read_when_robots_allows_and_cached(monkeypatch):
    url = "https://www.cheatcc.com/genesis/sonic2.html"
    fake = _FakeFetch(
        {
            "https://www.cheatcc.com/robots.txt": b"User-agent: *\nDisallow: /?s=\n",
            url: b"<html><body><h3>Level select</h3></body></html>",
        }
    )
    monkeypatch.setattr(cheat_sources, "_get", fake)
    final, html = await fetch_cheat_page(url)
    assert final == url
    assert "Level select" in html
    # A second request comes from the cache, with no new fetch or pause.
    assert await fetch_cheat_page(url) == (final, html)
    assert fake.calls == ["https://www.cheatcc.com/robots.txt", url]


async def test_robots_disallow_is_respected(monkeypatch):
    url = "https://www.cheatcc.com/?s=sonic"
    fake = _FakeFetch(
        {"https://www.cheatcc.com/robots.txt": b"User-agent: *\nDisallow: /?s=\n"}
    )
    monkeypatch.setattr(cheat_sources, "_get", fake)
    with pytest.raises(CheatSourceError, match="does not allow"):
        await fetch_cheat_page(url)
    assert url not in fake.calls


async def test_crawl_delay_asks_the_caller_to_wait(monkeypatch):
    first = "https://gamehacking.org/game/1"
    second = "https://gamehacking.org/game/2"
    fake = _FakeFetch(
        {
            "https://gamehacking.org/robots.txt": b"User-agent: *\nCrawl-delay: 30\n",
            first: b"<html><div>codes</div></html>",
            second: b"<html><div>codes</div></html>",
        }
    )
    monkeypatch.setattr(cheat_sources, "_get", fake)
    await fetch_cheat_page(first)
    with pytest.raises(CheatSourceBusy) as busy:
        await fetch_cheat_page(second)
    assert 1 <= busy.value.seconds <= 31
    assert second not in fake.calls


async def test_unsupported_site_is_refused_without_a_request(monkeypatch):
    fake = _FakeFetch({})
    monkeypatch.setattr(cheat_sources, "_get", fake)
    with pytest.raises(CheatSourceError, match="not supported"):
        await fetch_cheat_page("https://gamefaqs.gamespot.com/pc/1-sonic/cheats")
    assert fake.calls == []
