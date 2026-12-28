from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_rom

from handler.database import db_collection_handler
from handler.database.collections_handler import WANT_TO_PLAY_NAME
from models.platform import Platform
from models.user import User


def _mark(client: TestClient, token: str, rom_id: int, wanted: bool = True) -> None:
    response = client.put(
        f"/api/roms/{rom_id}/props",
        headers={"Authorization": f"Bearer {token}"},
        json={"wishlist": wanted},
    )
    assert response.status_code == status.HTTP_200_OK


def _mine(user: User):
    return [
        c for c in db_collection_handler.get_smart_collections() if c.user_id == user.id
    ]


def test_marking_a_game_makes_a_want_to_play_collection_that_follows_it(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    first = make_rom(platform, "Chrono Trigger")
    second = make_rom(platform, "Earthbound")
    assert _mine(admin_user) == []

    _mark(client, access_token, first.id)
    _mark(client, access_token, second.id)

    [collection] = _mine(admin_user)
    assert collection.name == WANT_TO_PLAY_NAME
    assert collection.is_public is False
    assert sorted(collection.rom_ids) == sorted([first.id, second.id])

    _mark(client, access_token, first.id, wanted=False)
    [collection] = _mine(admin_user)
    assert collection.rom_ids == [second.id]


def test_a_renamed_want_to_play_collection_is_not_made_again(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    rom = make_rom(platform, "Okami")
    _mark(client, access_token, rom.id)
    [collection] = _mine(admin_user)
    db_collection_handler.update_smart_collection(collection.id, {"name": "Backlog"})

    _mark(client, access_token, rom.id)

    assert [c.name for c in _mine(admin_user)] == ["Backlog"]


def test_unmarking_alone_makes_no_collection(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    rom = make_rom(platform, "Okami")
    _mark(client, access_token, rom.id, wanted=False)
    assert _mine(admin_user) == []
