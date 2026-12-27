"""rommking: the server's RetroAchievements leaderboard, from synced progress."""

from datetime import datetime, timezone

from tests.auth_helpers import user_headers

from endpoints.ra_players import leaderboard_row
from handler.database import db_user_handler
from models.user import User

URL = "/api/achievements/leaderboard"


def _progress(month: str, *, mastered: bool = False, extra_old: int = 0) -> dict:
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
