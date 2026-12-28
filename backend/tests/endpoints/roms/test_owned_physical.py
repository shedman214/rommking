from typing import Any, cast

from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_rom

from handler.database import db_rom_handler
from models.platform import Platform
from models.user import User


def _list(client: TestClient, access_token: str, **params: str) -> dict[str, Any]:
    response = client.get(
        "/api/roms",
        headers={"Authorization": f"Bearer {access_token}"},
        params=params,
    )
    assert response.status_code == status.HTTP_200_OK
    return cast(dict[str, Any], response.json())


def test_marking_a_game_owned_physically_saves_its_region(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    rom = make_rom(platform, "Bloody Roar")
    db_rom_handler.add_rom_user(rom_id=rom.id, user_id=admin_user.id)

    response = client.put(
        f"/api/roms/{rom.id}/props",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"owned_physical": True, "owned_region": "USA"},
    )

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["owned_physical"] is True
    assert body["owned_region"] == "USA"


def test_the_owned_physically_status_filter_lists_only_owned_games(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    owned = make_rom(platform, "Owned Game")
    other = make_rom(platform, "Emulated Only")
    owned_user = db_rom_handler.add_rom_user(rom_id=owned.id, user_id=admin_user.id)
    db_rom_handler.add_rom_user(rom_id=other.id, user_id=admin_user.id)
    db_rom_handler.update_rom_user(owned_user.id, {"owned_physical": True})

    page = _list(client, access_token, statuses="owned_physical")

    assert [item["id"] for item in page["items"]] == [owned.id]


def test_a_region_longer_than_the_column_is_rejected(
    client: TestClient, access_token: str, rom
):
    response = client.put(
        f"/api/roms/{rom.id}/props",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"owned_region": "x" * 51},
    )

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


def test_the_wishlist_status_filter_lists_only_wished_games(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    wished = make_rom(platform, "Wished Game")
    other = make_rom(platform, "Not Wished")
    wished_user = db_rom_handler.add_rom_user(rom_id=wished.id, user_id=admin_user.id)
    db_rom_handler.add_rom_user(rom_id=other.id, user_id=admin_user.id)
    db_rom_handler.update_rom_user(wished_user.id, {"wishlist": True})

    page = _list(client, access_token, statuses="wishlist")

    assert [item["id"] for item in page["items"]] == [wished.id]


def test_owning_a_game_keeps_it_on_want_to_play(
    client: TestClient, access_token: str, admin_user: User, platform: Platform
):
    # Want to play is about playing, not buying: owning a copy leaves it on.
    rom = make_rom(platform, "Bought It")
    headers = {"Authorization": f"Bearer {access_token}"}
    client.put(f"/api/roms/{rom.id}/props", headers=headers, json={"wishlist": True})

    response = client.put(
        f"/api/roms/{rom.id}/props", headers=headers, json={"owned_physical": True}
    )

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert body["owned_physical"] is True
    assert body["wishlist"] is True
