"""rommking: the server's RetroAchievements leaderboard, from synced progress."""

from datetime import datetime, timezone
from typing import Any

import pytest
from tests.auth_helpers import user_headers

from endpoints.ra_players import leaderboard_row, week_start
from handler.database import db_user_handler
from models.user import User

URL = "/api/achievements/leaderboard"


def _progress(
    month: str, *, mastered: bool = False, extra_old: int = 0
) -> dict[str, Any]:
    earned = [{"id": "b", "ra_id": 1, "date": f"{month}-03 10:00:00"}]
    earned += [
        {"id": "b", "ra_id": 100 + i, "date": "2020-01-01 10:00:00"}
        for i in range(extra_old)
    ]
    return {
        "total": 1,
        "results": [
            {
                "rom_ra_id": 7,
                "max_possible": 10,
                "num_awarded": len(earned),
                "num_awarded_hardcore": 1,
                "highest_award_kind": "mastered" if mastered else "beaten-softcore",
                "earned_achievements": earned,
            }
        ],
    }


def _month() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m")


def test_ranks_linked_players_by_unlocks_this_month(
    client, admin_user: User, editor_user: User, viewer_user: User
):
    month = _month()
    db_user_handler.update_user(
        admin_user.id,
        {"ra_username": "a", "ra_progression": _progress(month, extra_old=5)},
    )
    db_user_handler.update_user(
        editor_user.id,
        {"ra_username": "e", "ra_progression": _progress(month, mastered=True)},
    )
    # Not linked: never listed.
    db_user_handler.update_user(viewer_user.id, {"ra_username": None})

    rows = client.get(URL, headers=user_headers(editor_user)).json()

    assert [r["user_id"] for r in rows] == [admin_user.id, editor_user.id]
    top, me = rows
    assert (top["unlocks_month"], top["unlocks_total"], top["beaten"]) == (1, 6, 1)
    assert (me["is_me"], me["mastered"], me["beaten"]) == (True, 1, 0)


def test_a_player_who_hides_progress_is_only_shown_to_themselves(
    client, admin_user: User, editor_user: User
):
    db_user_handler.update_user(
        admin_user.id,
        {
            "ra_username": "a",
            "ra_progression": _progress(_month()),
            "ui_settings": {"shareAchievements": False},
        },
    )
    db_user_handler.update_user(editor_user.id, {"ra_username": None})

    assert client.get(URL, headers=user_headers(editor_user)).json() == []
    mine = client.get(URL, headers=user_headers(admin_user)).json()
    assert [r["user_id"] for r in mine] == [admin_user.id]


def test_hardcore_date_counts_and_empty_progress_is_zero(admin_user: User):
    admin_user.ra_progression = {
        "total": 1,
        "results": [
            {
                "rom_ra_id": 1,
                "max_possible": 5,
                "num_awarded": 1,
                "num_awarded_hardcore": 1,
                "earned_achievements": [
                    {"id": "x", "date": "2020-01-01", "date_hardcore": "2026-12-05"}
                ],
            }
        ],
    }
    row = leaderboard_row(admin_user, is_me=True, month="2026-12")
    assert (row.unlocks_month, row.last_unlock, row.games) == (1, "2026-12-05", 1)

    admin_user.ra_progression = None
    empty = leaderboard_row(admin_user, is_me=True, month="2026-12")
    assert (empty.unlocks_total, empty.games, empty.last_unlock) == (0, 0, None)


def test_recent_unlocks_link_the_library_game(client, admin_user: User, rom):
    from handler.database import db_rom_handler

    db_rom_handler.update_rom(rom.id, {"ra_id": 7})
    progress = _progress(_month(), extra_old=6)
    progress["results"][0]["earned_achievements"][0]["title"] = "Newest"
    db_user_handler.update_user(
        admin_user.id, {"ra_username": "a", "ra_progression": progress}
    )

    (me,) = client.get(URL, headers=user_headers(admin_user)).json()

    assert len(me["recent"]) == 5
    newest = me["recent"][0]
    assert (newest["title"], newest["rom_id"], newest["game_ra_id"]) == (
        "Newest",
        rom.id,
        7,
    )


def _profile(user: str = "purifier") -> dict[str, Any]:
    return {
        "user": user,
        "user_pic_url": "https://media.retroachievements.org/UserPic/purifier.png",
        "member_since": "2025-06-23 15:11:00",
        "points_softcore": 258,
        "points_hardcore": 0,
        "true_points": 0,
        "rich_presence": "Jungle Rollers",
        "rich_presence_date": "2026-12-28 05:34:43",
        "status": "Offline",
        "motto": None,
        "recently_played": [
            {
                "ra_id": 7,
                "title": "Crash Bandicoot",
                "console": "PlayStation",
                "icon_url": None,
                "last_played": "2026-12-28 05:00:00",
                "achievements_total": 46,
                "achievements_earned": 2,
                "achievements_earned_hardcore": 0,
                "points_total": 460,
                "points_earned": 5,
            }
        ],
    }


def test_the_ra_profile_is_listed_with_library_links(client, admin_user: User, rom):
    from handler.database import db_rom_handler

    db_rom_handler.update_rom(rom.id, {"ra_id": 7})
    progress = {**_progress(_month()), "profile": _profile()}
    db_user_handler.update_user(
        admin_user.id, {"ra_username": "purifier", "ra_progression": progress}
    )

    (me,) = client.get(URL, headers=user_headers(admin_user)).json()

    ra = me["ra"]
    assert ra["profile_url"] == "https://retroachievements.org/user/purifier"
    assert ra["points_softcore"] == 258
    assert ra["recently_played"][0]["rom_id"] == rom.id
    # No RomKing picture: RomKing shows RetroAchievements' own (or nothing).
    assert ra["user_pic_url"] is None


@pytest.mark.parametrize(
    ("avatar", "shown"),
    [
        ("", False),
        ("users/x/profile/ra-avatar.png", False),
        ("users/x/profile/avatar.png", True),
    ],
)
def test_the_ra_picture_is_shown_only_when_it_differs(
    admin_user: User, avatar: str, shown: bool
):
    admin_user.avatar_path = avatar
    admin_user.ra_progression = {"total": 0, "results": [], "profile": _profile()}

    row = leaderboard_row(admin_user, is_me=True, month="2026-12")

    assert row.ra is not None
    assert (row.ra.user_pic_url is not None) is shown


def test_no_stored_profile_means_no_ra_block(admin_user: User):
    admin_user.ra_progression = _progress("2026-12")
    assert leaderboard_row(admin_user, is_me=True, month="2026-12").ra is None


def test_ra_top_ten_is_parsed_and_cached(client, admin_user: User, mocker):
    from endpoints import ra_players
    from handler.metadata import meta_ra_handler

    ra_players._ra_top_cache.rows = None
    mocker.patch.object(meta_ra_handler, "is_enabled", return_value=True)
    fetch = mocker.patch.object(
        meta_ra_handler.ra_service,
        "get_top_ten_users",
        return_value=[
            {"1": "Sarconius", "2": 622377, "3": 4944897, "4": "01C8"},
            {"2": 5},  # no user: skipped
            {"1": "Max", "2": "502375", "3": "2745117"},
        ],
    )

    url = "/api/achievements/leaderboard/retroachievements"
    first = client.get(url, headers=user_headers(admin_user)).json()
    second = client.get(url, headers=user_headers(admin_user)).json()

    assert [(r["rank"], r["user"], r["points_hardcore"]) for r in first] == [
        (1, "Sarconius", 622377),
        (2, "Max", 502375),
    ]
    assert first[0]["profile_url"] == "https://retroachievements.org/user/Sarconius"
    assert second == first
    fetch.assert_called_once()
    ra_players._ra_top_cache.rows = None


def test_ra_top_ten_failure_without_cache_is_unavailable(
    client, admin_user: User, mocker
):
    from fastapi import HTTPException

    from endpoints import ra_players
    from handler.metadata import meta_ra_handler

    ra_players._ra_top_cache.rows = None
    mocker.patch.object(meta_ra_handler, "is_enabled", return_value=True)
    mocker.patch.object(
        meta_ra_handler.ra_service,
        "get_top_ten_users",
        side_effect=HTTPException(503, "down"),
    )

    response = client.get(
        "/api/achievements/leaderboard/retroachievements",
        headers=user_headers(admin_user),
    )

    assert response.status_code == 503


def test_week_counts_unlocks_since_monday(admin_user: User):
    # 2026-12-28 is a Monday; Sunday 27th belongs to the week before.
    assert week_start(datetime(2026, 12, 30, 9, tzinfo=timezone.utc)) == "2026-12-28"
    assert week_start(datetime(2026, 12, 28, 0, tzinfo=timezone.utc)) == "2026-12-28"
    admin_user.ra_progression = {
        "total": 1,
        "results": [
            {
                "rom_ra_id": 1,
                "num_awarded": 3,
                "earned_achievements": [
                    {"id": "a", "date": "2026-12-27 23:59:00"},
                    {"id": "b", "date": "2026-12-28 08:00:00"},
                    {"id": "c", "date": "2026-12-30 10:00:00"},
                ],
            }
        ],
    }
    row = leaderboard_row(admin_user, is_me=True, month="2026-12", week="2026-12-28")
    assert (row.unlocks_week, row.unlocks_month, row.unlocks_total) == (2, 3, 3)


def test_week_does_not_include_next_monday(admin_user: User):
    admin_user.ra_progression = {
        "results": [
            {
                "rom_ra_id": 1,
                "num_awarded": 2,
                "earned_achievements": [
                    {"date": "2026-12-28 00:00:00"},
                    {"date": "2027-01-04 00:00:00"},
                ],
            }
        ],
    }
    row = leaderboard_row(admin_user, is_me=True, month="2026-12", week="2026-12-28")
    assert row.unlocks_week == 1
    assert row.unlocks_total == 2


def test_disabled_player_is_not_ranked(client, admin_user: User, editor_user: User):
    db_user_handler.update_user(
        editor_user.id,
        {
            "ra_username": "disabled",
            "ra_progression": _progress(_month()),
            "enabled": False,
        },
    )
    response = client.get(URL, headers=user_headers(admin_user))
    assert response.status_code == 200
    assert editor_user.id not in {row["user_id"] for row in response.json()}
