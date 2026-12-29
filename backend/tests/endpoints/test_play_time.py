from datetime import datetime, timedelta, timezone

from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from handler.database import db_play_session_handler
from models.permission import PermEntity
from models.play_session import PlaySession
from models.rom import Rom
from models.user import User


def _played(user: User, rom: Rom, minutes: int, days_ago: int = 0) -> None:
    start = datetime.now(timezone.utc) - timedelta(days=days_ago, minutes=minutes)
    db_play_session_handler.add_sessions(
        [
            PlaySession(
                user_id=user.id,
                rom_id=rom.id,
                start_time=start,
                end_time=start + timedelta(minutes=minutes),
                duration_ms=minutes * 60_000,
            )
        ]
    )


def test_play_time_totals_every_game_and_one_game(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, second_rom: Rom
):
    _played(admin_user, rom, 90)
    _played(admin_user, rom, 30, days_ago=1)
    _played(admin_user, second_rom, 15)
    headers = {"Authorization": f"Bearer {access_token}"}

    every = client.get("/api/play-time", headers=headers)
    assert every.status_code == status.HTTP_200_OK
    assert every.json() == {"total_ms": 135 * 60_000}

    one = client.get(f"/api/play-time?rom_id={rom.id}", headers=headers)
    assert one.status_code == status.HTTP_200_OK
    assert one.json() == {"total_ms": 120 * 60_000}


def test_play_time_is_zero_before_playing(
    client: TestClient, access_token: str, rom: Rom
):
    response = client.get(
        f"/api/play-time?rom_id={rom.id}",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"total_ms": 0}


def test_play_time_unknown_game_is_404(client: TestClient, access_token: str):
    response = client.get(
        "/api/play-time?rom_id=999999",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_play_time_excludes_hidden_games(
    client: TestClient, editor_user: User, rom: Rom, second_rom: Rom
):
    _played(editor_user, rom, 90)
    _played(editor_user, second_rom, 15)
    hide(PermEntity.ROMS, second_rom.id, user_id=editor_user.id)
    headers = user_headers(editor_user)

    response = client.get("/api/play-time", headers=headers)
    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"total_ms": 90 * 60_000}
