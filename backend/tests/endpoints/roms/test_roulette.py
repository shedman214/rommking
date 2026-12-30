"""Tests for `GET /api/roms/roulette`, the Smart Game Roulette (rommking)."""

from datetime import datetime, timezone

from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_rom

from handler.database import db_rom_handler
from handler.database.base_handler import sync_session
from models.permission import HiddenEntity, PermEntity
from models.platform import Platform
from models.rom import Rom, RomUserStatus
from models.user import User


def _get(client: TestClient, token: str, **params):
    response = client.get(
        "/api/roms/roulette",
        headers={"Authorization": f"Bearer {token}"},
        params=params,
    )
    assert response.status_code == status.HTTP_200_OK, response.text
    return response.json()


def _set(rom: Rom, user: User, **fields) -> None:
    rom_user = db_rom_handler.add_rom_user(rom.id, user.id)
    db_rom_handler.update_rom_user(rom_user.id, fields)


def test_roulette_requires_auth(client: TestClient) -> None:
    assert client.get("/api/roms/roulette").status_code == status.HTTP_401_UNAUTHORIZED


def test_roulette_empty_library(
    client: TestClient, access_token: str, platform: Platform
) -> None:
    body = _get(client, access_token)
    assert body == {"rom": None, "pool": None, "genre": None, "seed_rom_name": None}


def test_roulette_rejects_unknown_mode(client: TestClient, access_token: str) -> None:
    response = client.get(
        "/api/roms/roulette",
        headers={"Authorization": f"Bearer {access_token}"},
        params={"mode": "everything"},
    )
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


def test_want_to_play_pool(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, platform: Platform
) -> None:
    wanted = make_rom(platform, "wanted")
    _set(wanted, admin_user, wishlist=True)
    for _ in range(10):
        body = _get(client, access_token, mode="want_to_play")
        assert body["rom"]["id"] == wanted.id
        assert body["pool"] == "want_to_play"


def test_unfinished_pool(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, platform: Platform
) -> None:
    started = make_rom(platform, "started")
    _set(started, admin_user, status=RomUserStatus.INCOMPLETE)
    finished = make_rom(platform, "finished")
    _set(finished, admin_user, status=RomUserStatus.FINISHED)
    for _ in range(10):
        body = _get(client, access_token, mode="unfinished")
        assert body["rom"]["id"] == started.id
        assert body["pool"] == "unfinished"


def test_never_played_pool(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, platform: Platform
) -> None:
    _set(rom, admin_user, last_played=datetime.now(timezone.utc))
    fresh = make_rom(platform, "fresh")
    for _ in range(10):
        body = _get(client, access_token, mode="never_played")
        assert body["rom"]["id"] == fresh.id


def test_retired_games_are_never_picked(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, platform: Platform
) -> None:
    _set(rom, admin_user, wishlist=True, status=RomUserStatus.RETIRED)
    body = _get(client, access_token, mode="want_to_play")
    assert body["rom"] is None
    for _ in range(10):
        assert _get(client, access_token)["rom"] is None


def test_hidden_games_are_never_picked(
    client: TestClient,
    viewer_user: User,
    viewer_access_token: str,
    rom: Rom,
    platform: Platform,
) -> None:
    visible = make_rom(platform, "visible")
    with sync_session.begin() as session:
        session.add(
            HiddenEntity(entity=PermEntity.ROMS, entity_id=rom.id, user_id=viewer_user.id)
        )
    for _ in range(15):
        body = _get(client, viewer_access_token)
        assert body["rom"]["id"] == visible.id


def test_reroll_moves_on(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, platform: Platform
) -> None:
    other = make_rom(platform, "other")
    _set(rom, admin_user, wishlist=True)
    _set(other, admin_user, wishlist=True)
    for _ in range(10):
        body = _get(client, access_token, mode="want_to_play", exclude_rom_id=rom.id)
        assert body["rom"]["id"] == other.id


def test_reroll_keeps_the_only_match(
    client: TestClient, access_token: str, admin_user: User, rom: Rom
) -> None:
    _set(rom, admin_user, wishlist=True)
    body = _get(client, access_token, mode="want_to_play", exclude_rom_id=rom.id)
    assert body["rom"]["id"] == rom.id


def test_time_limit_leaves_out_games_without_hltb(
    client: TestClient, access_token: str, rom: Rom
) -> None:
    body = _get(client, access_token, mode="never_played", max_hours=2)
    assert body["rom"] is None


def test_smart_mode_explains_every_pick(
    client: TestClient, access_token: str, rom: Rom, platform: Platform
) -> None:
    make_rom(platform, "second")
    allowed = {"want_to_play", "unfinished", "never_played", "achievements",
               "for_you", "genre", "random"}
    for _ in range(10):
        body = _get(client, access_token)
        assert body["rom"] is not None
        assert body["pool"] in allowed


def test_platform_constraint(
    client: TestClient, access_token: str, rom: Rom, platform: Platform
) -> None:
    from tests.factories import make_platform

    other_platform = make_platform("roulette_other", name="Roulette other")
    other = make_rom(other_platform, "elsewhere")
    for _ in range(10):
        body = _get(client, access_token, platform_ids=[other_platform.id])
        assert body["rom"]["id"] == other.id
