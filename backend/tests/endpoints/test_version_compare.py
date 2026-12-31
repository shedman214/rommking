from typing import Any

from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_platform, make_rom

from endpoints.version_compare import VersionRow, suggest
from handler.database import db_rom_handler
from models.platform import Platform
from models.user import User


def _get(client: TestClient, token: str, rom_id: int):
    return client.get(
        f"/api/roms/{rom_id}/versions",
        headers={"Authorization": f"Bearer {token}"},
    )


def test_versions_lists_this_rom_its_versions_and_other_platforms(
    client: TestClient, access_token: str, platform: Platform
):
    snes = make_platform("snes", name="Super Nintendo")
    usa = make_rom(
        platform,
        "Metroid",
        fs_stem="Metroid (USA)",
        igdb_id=10,
        regions=["USA"],
        languages=["English"],
        fs_size_bytes=1024,
    )
    europe = make_rom(
        platform,
        "Metroid",
        fs_stem="Metroid (Europe) (Rev 1)",
        igdb_id=10,
        regions=["Europe"],
        revision="1",
    )
    on_snes = make_rom(snes, "Metroid", igdb_id=10)
    make_rom(platform, "Metroid", fs_stem="gone", igdb_id=10, missing_from_fs=True)
    make_rom(platform, "Zelda", igdb_id=11)

    response = _get(client, access_token, usa.id)

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["rom_id"] == usa.id
    assert [(v["rom_id"], v["relation"]) for v in body["versions"]] == [
        (usa.id, "this"),
        (europe.id, "version"),
        (on_snes.id, "platform"),
    ]
    first = body["versions"][0]
    assert first["regions"] == ["USA"]
    assert first["languages"] == ["English"]
    assert first["size_bytes"] == 1024
    assert first["platform_name"] == platform.name
    assert body["versions"][1]["revision"] == "1"
    assert body["suggested_id"] in {usa.id, europe.id, on_snes.id}


def test_versions_marks_the_users_main_version_and_last_play(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    usa = make_rom(platform, "Metroid", fs_stem="Metroid (USA)", igdb_id=10)
    japan = make_rom(platform, "Metroid", fs_stem="Metroid (Japan)", igdb_id=10)
    rom_user = db_rom_handler.add_rom_user(japan.id, admin_user.id)
    db_rom_handler.update_rom_user(rom_user.id, {"is_main_sibling": True})

    body = _get(client, access_token, usa.id).json()

    main = {v["rom_id"]: v["is_main"] for v in body["versions"]}
    assert main == {usa.id: False, japan.id: True}
    # Nothing else tells the two apart, so the user's own choice wins.
    assert body["suggested_id"] == japan.id
    assert "main" in body["reasons"]


def test_versions_suggests_nothing_for_a_single_copy(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(platform, "Shenmue", igdb_id=1)

    body = _get(client, access_token, rom.id).json()

    assert [v["rom_id"] for v in body["versions"]] == [rom.id]
    assert body["suggested_id"] is None
    assert body["reasons"] == []


def test_versions_404_for_an_unknown_rom(client: TestClient, access_token: str):
    assert _get(client, access_token, 999999).status_code == 404


def _row(rom_id: int, **fields: Any) -> VersionRow:
    base: dict[str, Any] = {
        "rom_id": rom_id,
        "name": "Game",
        "file_name": f"Game {rom_id}.zip",
        "relation": "version",
        "platform_id": 1,
        "platform_name": "NES",
        "platform_slug": "nes",
        "regions": [],
        "languages": [],
        "revision": None,
        "version": None,
        "size_bytes": 0,
        "rating": None,
        "ra_id": None,
        "ra_achievements": None,
        "ra_hash_match": False,
        "verified": False,
        "play": None,
        "is_main": False,
        "last_played": None,
    }
    return VersionRow.model_validate(base | fields)


def test_suggest_prefers_a_playable_version():
    playable = _row(2, play="browser", relation="platform", platform_id=2)
    rows = [_row(1, relation="this", verified=True, regions=["USA"]), playable]

    assert suggest(rows) == (2, ["playable"])


def test_suggest_prefers_verified_english_with_achievements():
    japan = _row(1, relation="this", play="browser", regions=["Japan"])
    usa = _row(
        2,
        play="browser",
        regions=["USA"],
        verified=True,
        ra_id=5,
        ra_hash_match=True,
    )

    suggested, reasons = suggest([japan, usa])

    assert suggested == 2
    assert reasons == ["playable", "verified", "ra_hash", "english"]


def test_suggest_picks_the_newest_revision_on_a_platform():
    rows = [
        _row(1, relation="this", revision=None),
        _row(2, revision="1"),
        _row(3, revision="A"),
    ]

    suggested, reasons = suggest(rows)

    assert suggested == 2
    assert reasons == ["newest_revision"]


def test_suggest_mentions_a_high_rating():
    rows = [_row(1, relation="this", rating=55), _row(2, rating=91)]

    assert suggest(rows) == (2, ["rating"])
