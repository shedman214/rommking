from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from handler.database import db_rom_handler
from models.permission import PermEntity
from models.rom import Rom
from models.user import User


def test_metadata_health_counts_missing_fields(
    client: TestClient, access_token: str, rom: Rom, second_rom: Rom
):
    db_rom_handler.update_rom(
        rom.id,
        {"manual_metadata": {"genres": ["Sports"], "game_modes": ["Single player"]}},
    )
    db_rom_handler.update_rom(second_rom.id, {"manual_metadata": {}})

    response = client.get(
        "/api/library-health", headers={"Authorization": f"Bearer {access_token}"}
    )
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    for field in ("no_genres", "no_game_modes"):
        assert second_rom.id in [row["id"] for row in data[field]["items"]]
        assert rom.id not in [row["id"] for row in data[field]["items"]]
        assert data[field]["count"] >= 1
    for field in (
        "no_age_ratings",
        "no_developers",
        "no_publishers",
        "no_franchises",
    ):
        assert second_rom.id in [row["id"] for row in data[field]["items"]]


def test_metadata_health_excludes_hidden_games(
    client: TestClient, editor_user: User, rom: Rom, second_rom: Rom
):
    hide(PermEntity.ROMS, second_rom.id, user_id=editor_user.id)
    response = client.get("/api/library-health", headers=user_headers(editor_user))
    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    for field in (
        "no_genres",
        "no_age_ratings",
        "no_game_modes",
        "no_developers",
        "no_publishers",
        "no_franchises",
    ):
        assert second_rom.id not in [row["id"] for row in data[field]["items"]]
        assert data[field]["count"] <= 1
