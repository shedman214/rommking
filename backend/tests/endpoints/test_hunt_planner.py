"""rommking: Achievement Hunt Planner (GET /api/achievements/hunt-planner)."""

from datetime import timedelta
from typing import Any

import pytest
from fastapi import status
from tests.auth_helpers import bearer, hide
from tests.factories import make_rom

from endpoints import hunt_planner
from handler.database import db_rom_handler, db_user_handler
from models.permission import PermEntity
from models.platform import Platform
from models.user import User

URL = "/api/achievements/hunt-planner"


@pytest.fixture(autouse=True)
def _fresh_count_cache():
    # Each test rebuilds the database, so ids and timestamps can repeat.
    hunt_planner._count_cache["key"] = None


def _set(points: list[int], verified: bool = True) -> dict[str, Any]:
    return {
        "hash_match": verified,
        "achievements": [
            {"ra_id": 100 + i, "title": f"A{i}", "points": p}
            for i, p in enumerate(points)
        ],
    }


def _link(user: User, results: list[dict[str, Any]]) -> None:
    db_user_handler.update_user(user.id, {"ra_username": "hunter"})
    assert db_user_handler.set_ra_progression(
        user.id, "hunter", {"total": len(results), "results": results}
    )


def _progress(ra_id: int, earned: list[int], **extra: Any) -> dict[str, Any]:
    return {
        "rom_ra_id": ra_id,
        "max_possible": 3,
        "num_awarded": len(earned),
        "num_awarded_hardcore": 0,
        "earned_achievements": [
            {"id": str(e), "ra_id": e, "date": f"2026-12-0{i + 1} 10:00:00"}
            for i, e in enumerate(earned)
        ],
        **extra,
    }


def test_unlinked_player_still_sees_sets_to_start(
    client, access_token: str, platform: Platform
):
    rom = make_rom(platform, "Sonic", ra_id=1, ra_metadata=_set([5, 10]))
    make_rom(platform, "No Set", ra_id=2, ra_metadata={"achievements": []})
    make_rom(platform, "Not On RA")

    response = client.get(URL, headers=bearer(access_token))

    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["ra_username"] is None
    assert data["synced"] is False
    assert data["started"] == []
    assert data["not_started_total"] == 1
    game = data["not_started"][0]
    assert game["rom_id"] == rom.id
    assert game["achievements"] == 2
    assert game["platform_slug"] == platform.slug


def test_started_set_reports_progress_points_and_award(
    client, access_token: str, admin_user: User, platform: Platform
):
    rom = make_rom(platform, "Sonic", ra_id=1, ra_metadata=_set([5, 10, 25]))
    make_rom(platform, "Sonic (Europe)", ra_id=1, ra_metadata=_set([5, 10, 25]))
    _link(
        admin_user,
        [_progress(1, [100, 101], highest_award_kind="beaten-softcore")],
    )

    data = client.get(URL, headers=bearer(access_token)).json()

    assert data["synced"] is True
    assert data["not_started"] == []
    assert len(data["started"]) == 1
    game = data["started"][0]
    assert game["rom_id"] == rom.id
    assert (game["earned"], game["achievements"]) == (2, 3)
    assert (game["points_earned"], game["points_total"]) == (15, 40)
    assert game["award"] == "beaten-softcore"
    assert game["last_unlock"] == "2026-12-02 10:00:00"
    assert data["beaten"] == 1
    assert data["mastered"] == 0


def test_mastered_sets_are_counted(
    client, access_token: str, admin_user: User, platform: Platform
):
    make_rom(platform, "Tetris", ra_id=7, ra_metadata=_set([1, 1, 1]))
    _link(admin_user, [_progress(7, [100, 101, 102], highest_award_kind="mastered")])

    data = client.get(URL, headers=bearer(access_token)).json()

    assert data["mastered"] == 1
    assert data["started"][0]["award"] == "mastered"


def test_want_to_play_sets_come_first_then_shortest(
    client, access_token: str, admin_user: User, platform: Platform
):
    long_set = make_rom(platform, "Long", ra_id=1, ra_metadata=_set([1] * 9))
    short_set = make_rom(platform, "Short", ra_id=2, ra_metadata=_set([1]))
    wanted = make_rom(platform, "Wanted", ra_id=3, ra_metadata=_set([1] * 5))
    rom_user = db_rom_handler.add_rom_user(rom_id=wanted.id, user_id=admin_user.id)
    db_rom_handler.update_rom_user(rom_user.id, {"backlogged": True})

    data = client.get(URL, headers=bearer(access_token)).json()

    order = [g["rom_id"] for g in data["not_started"]]
    assert order == [wanted.id, short_set.id, long_set.id]
    assert data["not_started"][0]["want_to_play"] is True


def test_hidden_and_missing_games_are_left_out(
    client,
    viewer_access_token: str,
    viewer_user: User,
    platform: Platform,
):
    hidden = make_rom(platform, "Hidden", ra_id=1, ra_metadata=_set([1]))
    make_rom(platform, "Gone", ra_id=2, ra_metadata=_set([1]), missing_from_fs=True)
    hide(PermEntity.ROMS, hidden.id, user_id=viewer_user.id)

    data = client.get(URL, headers=bearer(viewer_access_token)).json()

    assert data["not_started"] == []
    assert data["not_started_total"] == 0


def test_requires_sign_in(client):
    assert client.get(URL).status_code == status.HTTP_401_UNAUTHORIZED


def test_counts_refresh_when_a_set_changes(
    client, access_token: str, platform: Platform
):
    rom = make_rom(platform, "Sonic", ra_id=1, ra_metadata=_set([5]))
    first = client.get(URL, headers=bearer(access_token)).json()
    assert first["not_started"][0]["achievements"] == 1

    # As a later rescan would: MariaDB timestamps are whole seconds.
    later = rom.updated_at + timedelta(minutes=1)
    db_rom_handler.update_rom(
        rom.id, {"ra_metadata": _set([5, 5, 5]), "updated_at": later}
    )
    second = client.get(URL, headers=bearer(access_token)).json()

    assert second["not_started"][0]["achievements"] == 3


def test_sets_to_start_only_list_files_retroachievements_recognises(
    client, access_token: str, platform: Platform
):
    verified = make_rom(platform, "Good Dump", ra_id=1, ra_metadata=_set([1]))
    make_rom(platform, "Bad Dump", ra_id=2, ra_metadata=_set([1], verified=False))
    make_rom(
        platform, "Unchecked", ra_id=3, ra_metadata=_set([1]) | {"hash_match": None}
    )

    data = client.get(URL, headers=bearer(access_token)).json()

    assert [g["rom_id"] for g in data["not_started"]] == [verified.id]
    assert data["not_started_total"] == 1


def test_hardcore_progress_and_points_are_reported_separately(
    client, access_token: str, admin_user: User, platform: Platform
):
    make_rom(platform, "Sonic", ra_id=1, ra_metadata=_set([5, 10, 25]))
    game = _progress(1, [100, 101])
    game["earned_achievements"][1]["date_hardcore"] = "2026-12-02 10:00:00"
    _link(admin_user, [game])

    started = client.get(URL, headers=bearer(access_token)).json()["started"][0]

    assert (started["earned"], started["earned_hardcore"]) == (2, 1)
    assert (started["points_earned"], started["points_earned_hardcore"]) == (15, 10)
