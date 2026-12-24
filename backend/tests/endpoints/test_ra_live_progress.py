"""rommking: live RetroAchievements progress for the in-game achievements panel."""

from unittest.mock import AsyncMock, patch

from tests.auth_helpers import user_headers

from handler.database import db_rom_handler, db_user_handler
from models.rom import Rom
from models.user import User

_PROGRESS = {
    "NumAchievements": 3,
    "NumAwardedToUser": 2,
    "NumAwardedToUserHardcore": 1,
    "UserCompletion": "66.67%",
    "HighestAwardKind": None,
    "Achievements": {
        "11": {"ID": 11, "DateEarned": "2026-12-20 10:00:00"},
        "12": {"ID": 12, "DateEarnedHardcore": "2026-12-23 18:00:00"},
        "13": {"ID": 13},
    },
}


def _url(rom: Rom) -> str:
    return f"/api/roms/{rom.id}/achievements/live"


def test_reports_live_progress_newest_unlock_first(client, admin_user: User, rom: Rom):
    db_user_handler.update_user(admin_user.id, {"ra_username": "player"})
    db_rom_handler.update_rom(rom.id, {"ra_id": 4242})
    with (
        patch("endpoints.ra_players.meta_ra_handler.is_enabled", return_value=True),
        patch(
            "endpoints.ra_players.meta_ra_handler.ra_service.get_user_game_progress",
            new=AsyncMock(return_value=_PROGRESS),
        ) as progress,
    ):
        body = client.get(_url(rom), headers=user_headers(admin_user)).json()
    progress.assert_awaited_once_with("player", 4242)
    assert body["available"] is True
    assert (body["num_achievements"], body["num_awarded"]) == (3, 2)
    assert [e["ra_id"] for e in body["earned"]] == [12, 11]
    assert body["earned"][0]["hardcore"] is True
    assert body["earned"][1]["hardcore"] is False


def test_without_an_account_or_a_set_there_is_nothing_to_ask(
    client, admin_user: User, rom: Rom
):
    db_user_handler.update_user(admin_user.id, {"ra_username": None})
    body = client.get(_url(rom), headers=user_headers(admin_user)).json()
    assert body == {**body, "available": False, "reason": "no_account"}

    db_user_handler.update_user(admin_user.id, {"ra_username": "player"})
    db_rom_handler.update_rom(rom.id, {"ra_id": None})
    body = client.get(_url(rom), headers=user_headers(admin_user)).json()
    assert body["reason"] == "no_game"


def test_a_failed_lookup_reads_as_unavailable(client, admin_user: User, rom: Rom):
    db_user_handler.update_user(admin_user.id, {"ra_username": "player"})
    db_rom_handler.update_rom(rom.id, {"ra_id": 4242})
    with (
        patch("endpoints.ra_players.meta_ra_handler.is_enabled", return_value=True),
        patch(
            "endpoints.ra_players.meta_ra_handler.ra_service.get_user_game_progress",
            new=AsyncMock(side_effect=RuntimeError("down")),
        ),
    ):
        body = client.get(_url(rom), headers=user_headers(admin_user)).json()
    assert body["available"] is False
    assert body["reason"] == "unavailable"
