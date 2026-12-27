from pathlib import Path

import pytest

from handler.media import page_art

MP3 = b"ID3fake"


@pytest.fixture
def resources(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(page_art, "RESOURCES_BASE_PATH", str(tmp_path))
    return tmp_path


def test_each_upload_adds_a_song_after_the_older_ones(resources: Path):
    folder = "roms/1/2/theme"
    (resources / folder).mkdir(parents=True)
    (resources / folder / "theme.mp3").write_bytes(MP3)

    first = page_art.add_theme(folder, ".ogg", MP3, "Title Screen (Remix).ogg")
    second = page_art.add_theme(folder, ".MP3", MP3, "../../evil name.mp3")

    assert page_art.theme_files(folder) == ["theme.mp3", first, second]
    assert first.endswith("-title-screen-remix.ogg")
    assert page_art.theme_title(first) == "title screen remix"
    assert page_art.theme_title("theme.mp3") == ""
    assert "/" not in second and second.endswith("-evil-name.mp3")
    url = page_art.theme_url(folder)
    assert url and url.split("?")[0].endswith("/theme.mp3")


def test_delete_one_song_or_all(resources: Path):
    folder = "roms/1/2/theme"
    a = page_art.add_theme(folder, ".mp3", MP3, "a.mp3")
    b = page_art.add_theme(folder, ".mp3", MP3, "b.mp3")

    assert page_art.delete_theme(folder, a)
    assert page_art.theme_files(folder) == [b]
    assert not page_art.delete_theme(folder, "../secret.mp3")
    assert not page_art.delete_theme(folder, a)
    assert page_art.delete_theme(folder)
    assert page_art.theme_files(folder) == []


def test_a_game_holds_a_limited_number_of_songs(resources: Path):
    folder = "roms/1/2/theme"
    for i in range(page_art.MAX_THEMES):
        page_art.add_theme(folder, ".mp3", MP3, f"{i}.mp3")
    with pytest.raises(ValueError):
        page_art.add_theme(folder, ".mp3", MP3, "one-too-many.mp3")
    with pytest.raises(ValueError):
        page_art.add_theme("roms/9/9/theme", ".exe", MP3, "x.exe")


def test_a_song_keeps_its_original_title_until_removed(resources: Path):
    folder = "roms/1/2/theme"
    name = page_art.add_theme(folder, ".mp3", MP3, "03. Just Blaze - Z Beat.mp3")
    other = page_art.add_theme(folder, ".mp3", MP3, "RAW.mp3")

    assert page_art.theme_title(name, folder) == "03. Just Blaze - Z Beat"
    assert page_art.theme_title(name) == "03 just blaze z beat"
    assert page_art.theme_files(folder) == [name, other]

    page_art.delete_theme(folder, name)
    assert page_art.theme_title(name, folder) == "03 just blaze z beat"
    assert page_art.theme_title(other, folder) == "RAW"
    page_art.delete_theme(folder)
    assert not (resources / folder / page_art.THEME_TITLES).exists()
