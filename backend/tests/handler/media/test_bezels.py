import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from handler.media import bezels, page_art

PNG = b"\x89PNG\r\n\x1a\nfake"


@pytest.fixture
def resources(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(bezels, "RESOURCES_BASE_PATH", str(tmp_path))
    monkeypatch.setattr(page_art, "RESOURCES_BASE_PATH", str(tmp_path))
    return tmp_path


def put(root: Path, rel: str, data: bytes = PNG) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def rom(**fields: Any) -> SimpleNamespace:
    base = {
        "id": 7,
        "platform_id": 3,
        "platform_slug": "psx",
        "name": "Bloody Roar II",
        "fs_name_no_ext": "Bloody Roar II (USA)",
        "fs_name_no_tags": "Bloody Roar II",
        "ss_metadata": None,
    }
    return SimpleNamespace(**{**base, **fields})


def test_match_file_prefers_the_exact_name_then_a_usa_release():
    files = {
        "Bloody Roar II (Japan)": "jp.png",
        "Bloody Roar II (USA)": "us.png",
        "Bloody Roar II (Europe) (Beta)": "beta.png",
    }
    assert bezels.match_file(files, ["Bloody Roar II (Japan)"]) == "jp.png"
    assert bezels.match_file(files, ["Bloody Roar II (Rev 1)"]) == "us.png"
    assert bezels.match_file(files, ["Tekken"]) is None


def test_options_list_every_border_default_first(resources: Path):
    put(resources, "roms/3/7/bezel/custom.png")
    put(resources, "platform-bezels/psx.png")
    put(resources, "platform-bezels/extra/psx/nosh01.png")
    (resources / "platform-bezels/extra/psx/labels.json").write_text(
        json.dumps({"nosh01": "Nosh01", "gone": "Not on disk"})
    )
    put(
        resources,
        "platform-bezels/bezelproject-index/psx.json",
        json.dumps(
            {
                "game": {
                    "repo": "bezelproject-PSX",
                    "files": {"Bloody Roar II (USA)": "a/Bloody Roar II (USA).png"},
                },
                "system": {"repo": "bezelprojectSA-PSX", "files": {}},
            }
        ).encode(),
    )

    options = bezels.options_for(rom())

    assert [o.key for o in options] == [
        "custom",
        "bezelproject-game",
        "platform",
        "platform-nosh01",
    ]
    game = options[1]
    assert game.remote == ("bezelproject-PSX", "a/Bloody Roar II (USA).png")
    assert game.rel == "roms/3/7/bezel/bezelproject-game.png"


def test_a_downloaded_border_is_used_from_disk(resources: Path):
    put(resources, "roms/3/7/bezel/bezelproject-console.png")

    options = bezels.options_for(rom())

    assert [(o.key, o.remote) for o in options] == [("bezelproject-console", None)]
    assert bezels.ensure_local(options[0])
    assert bezels.read_png(options[0]) == PNG


def test_ensure_local_rejects_a_non_png(
    resources: Path, monkeypatch: pytest.MonkeyPatch
):
    class Response:
        status_code = 200
        content = b"<html>not found</html>"

    class Client:
        def __init__(self, **_: Any) -> None: ...
        def __enter__(self) -> "Client":
            return self

        def __exit__(self, *_: Any) -> None: ...
        def get(self, url: str) -> Response:
            assert url.endswith("/HEAD/a/Bloody%20Roar%20II%20%28USA%29.png")
            return Response()

    monkeypatch.setattr(httpx, "Client", Client)
    option = bezels.BezelOption(
        "bezelproject-game",
        "Game art",
        "roms/3/7/bezel/bezelproject-game.png",
        ("bezelproject-PSX", "a/Bloody Roar II (USA).png"),
    )

    assert not bezels.ensure_local(option)
    assert not (resources / option.rel).exists()


def test_a_stored_path_outside_resources_is_ignored(resources: Path):
    put(resources, "x.png")
    sneaky = rom(ss_metadata={"bezel_path": "roms/3/7/bezel/../../../x.png"})

    assert bezels.options_for(sneaky) == []


def test_a_stream_starts_with_the_players_pick(
    resources: Path, monkeypatch: pytest.MonkeyPatch
):
    from islands.streaming.containers import webstation

    put(resources, "roms/3/7/bezel/custom.png")
    put(resources, "platform-bezels/psx.png")
    monkeypatch.setattr("handler.database.db_rom_handler.get_rom", lambda _id: rom())

    def user(choices: str) -> Any:
        return SimpleNamespace(ui_settings={"bezelChoices": choices})

    keys = [b["key"] for b in webstation._game_bezels({"id": 7}, None)]
    assert keys == ["custom", "platform"]
    picked = webstation._game_bezels({"id": 7}, user('{"7": "platform"}'))
    assert [b["key"] for b in picked] == ["platform", "custom"]
    assert webstation._game_bezels({"id": 7}, user('{"7": "off"}')) == []
    assert len(webstation._game_bezels({"id": 7}, user("not json"))) == 2


def test_a_game_can_keep_more_borders_of_its_own(resources: Path):
    put(resources, "roms/3/7/bezel/custom.png")
    put(resources, "roms/3/7/bezel/extra/thunder.png")
    put(resources, "roms/3/7/bezel/extra/kanto.png")
    put(resources, "platform-bezels/psx.png")
    (resources / "roms/3/7/bezel/extra/labels.json").write_text(
        json.dumps(
            {
                "thunder": "Thunderbolt",
                "kanto": "Kanto crew",
                "missing": "Not on disk",
                "../../x": "Sneaky",
            }
        )
    )

    options = bezels.options_for(rom())

    assert [(o.key, o.label) for o in options] == [
        ("custom", "Your border"),
        ("game-thunder", "Thunderbolt"),
        ("game-kanto", "Kanto crew"),
        ("platform", "Platform (The Bezel Project)"),
    ]
    assert options[1].rel == "roms/3/7/bezel/extra/thunder.png"


def test_a_broken_game_border_list_is_ignored(resources: Path):
    put(resources, "roms/3/7/bezel/extra/thunder.png")
    (resources / "roms/3/7/bezel/extra/labels.json").write_text("not json")

    assert bezels.options_for(rom()) == []
