from datetime import datetime, timedelta, timezone

from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from handler.database import db_play_session_handler, db_rom_handler, db_user_handler
from models.permission import PermEntity
from models.play_session import PlaySession
from models.rom import Rom, RomUserStatus
from models.user import User


def _played(user: User, rom: Rom, minutes: int, hours_ago: int) -> None:
    start = datetime.now(timezone.utc) - timedelta(hours=hours_ago)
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


def _status(user: User, rom: Rom, **data) -> None:
    rom_user = db_rom_handler.get_rom_user(rom.id, user.id) or (
        db_rom_handler.add_rom_user(rom.id, user.id)
    )
    db_rom_handler.update_rom_user(rom_user.id, data)


def test_profile_sums_play_and_library(
    client: TestClient, access_token: str, admin_user: User, rom: Rom, second_rom: Rom
):
    _played(admin_user, rom, 90, hours_ago=5)
    _played(admin_user, rom, 30, hours_ago=3)
    _played(admin_user, second_rom, 20, hours_ago=1)
    _status(admin_user, rom, status=RomUserStatus.COMPLETED_100)
    _status(admin_user, second_rom, status=RomUserStatus.FINISHED, now_playing=True)

    response = client.get(
        "/api/profile", headers={"Authorization": f"Bearer {access_token}"}
    )
    assert response.status_code == status.HTTP_200_OK
    data = response.json()

    assert data["username"] == admin_user.username
    play = data["play"]
    assert play["total_ms"] == 140 * 60_000
    assert play["sessions"] == 3
    assert play["games"] == 2
    assert play["favourite_game"]["rom"]["id"] == rom.id
    assert play["favourite_game"]["ms"] == 120 * 60_000
    assert play["favourite_platform"]["ms"] == 140 * 60_000
    assert [g["rom"]["id"] for g in play["recent"]] == [second_rom.id, rom.id]
    assert isinstance(play["top_genres"], list)
    assert data["library"]["beaten"] == 2
    assert data["library"]["completed_100"] == 1
    assert data["library"]["playing"] == 1


def test_profile_without_retroachievements_has_no_achievements(
    client: TestClient, access_token: str, admin_user: User
):
    db_user_handler.update_user(admin_user.id, {"ra_username": None})
    data = client.get(
        "/api/profile", headers={"Authorization": f"Bearer {access_token}"}
    ).json()
    assert data["achievements"] is None
    assert data["play"]["total_ms"] == 0
    assert data["play"]["favourite_game"] is None


def test_profile_finds_rarest_unlocks(
    client: TestClient, access_token: str, admin_user: User, rom: Rom
):
    db_rom_handler.update_rom(
        rom.id,
        {
            "ra_id": 555,
            "ra_metadata": {
                "num_distinct_players": 1000,
                "achievements": [
                    {"ra_id": 1, "title": "Common", "num_awarded": 900},
                    {"ra_id": 2, "title": "Rare", "num_awarded": 12},
                ],
            },
        },
    )
    db_user_handler.update_user(
        admin_user.id,
        {
            "ra_username": "me",
            "ra_progression": {
                "results": [
                    {
                        "rom_ra_id": 555,
                        "num_awarded": 2,
                        "num_awarded_hardcore": 0,
                        "highest_award_kind": "mastered",
                        "earned_achievements": [
                            {"ra_id": 1, "title": "Common", "date": "2026-12-01"},
                            {"ra_id": 2, "title": "Rare", "date": "2026-12-02"},
                        ],
                    }
                ]
            },
        },
    )
    data = client.get(
        "/api/profile", headers={"Authorization": f"Bearer {access_token}"}
    ).json()
    ach = data["achievements"]
    assert ach["unlocks"] == 2
    assert ach["mastered"] == 1
    assert [(u["title"], u["percent"]) for u in ach["rarest"]] == [
        ("Rare", 1.2),
        ("Common", 90.0),
    ]
    assert ach["rarest"][0]["rom"]["id"] == rom.id


def test_profile_leaves_out_hidden_games(
    client: TestClient, editor_user: User, rom: Rom, second_rom: Rom
):
    _played(editor_user, rom, 40, hours_ago=2)
    _played(editor_user, second_rom, 15, hours_ago=1)
    _status(editor_user, second_rom, status=RomUserStatus.FINISHED)
    hide(PermEntity.ROMS, second_rom.id, user_id=editor_user.id)

    data = client.get("/api/profile", headers=user_headers(editor_user)).json()

    assert data["play"]["total_ms"] == 40 * 60_000
    assert [g["rom"]["id"] for g in data["play"]["recent"]] == [rom.id]
    assert data["library"]["beaten"] == 0
