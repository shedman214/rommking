from datetime import datetime, timezone
from typing import Any

from fastapi.testclient import TestClient
from pytest_mock import MockerFixture
from tests.auth_helpers import user_headers

from handler.database import db_user_handler
from models.user import User

URL = "/api/achievements/community-challenges"


def _set_progress(
    user: User, name: str, *unlocks: dict[str, Any], **settings: Any
) -> None:
    db_user_handler.update_user(
        user.id,
        {
            "ra_username": name,
            "ra_progression": {
                "results": [
                    {
                        "rom_ra_id": 7,
                        "num_awarded": 100,
                        "earned_achievements": list(unlocks),
                    }
                ]
            },
            **settings,
        },
    )


def test_unique_first_unlocks_and_utc_boundaries(
    client: TestClient,
    admin_user: User,
    editor_user: User,
    viewer_user: User,
    mocker: MockerFixture,
) -> None:
    clock = mocker.patch("endpoints.ra_players.datetime", wraps=datetime)
    clock.now.return_value = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)

    _set_progress(
        admin_user,
        "SamePlayer",
        {"ra_id": 1, "date": "2026-12-28 00:00:00"},
        {"ra_id": 2, "date": "2026-12-01 00:00:00"},
        {"ra_id": 3, "date": "2026-11-30 23:59:59", "date_hardcore": "2026-12-29"},
        {"ra_id": 4, "date": "2027-01-04"},
        {"ra_id": 5, "date": "not-a-date"},
        {"id": "badge-without-achievement-id", "date": "2026-12-30"},
        {"ra_id": 6, "date": "2027-01-01"},
        {"ra_id": 7, "date": "2026-12-31 13:00:00"},
    )
    _set_progress(
        editor_user,
        "sameplayer",
        {"ra_id": 1, "date": "2026-12-29"},
        {"ra_id": 8, "date": "2026-12-29"},
        {"ra_id": 8, "date": "2026-12-30"},
    )
    _set_progress(viewer_user, "OtherPlayer", {"ra_id": 1, "date": "2026-12-28"})

    response = client.get(URL, headers=user_headers(admin_user))
    assert response.status_code == 200
    summary = response.json()
    assert summary["sharing_players"] == 2
    weekly, monthly = summary["weekly"], summary["monthly"]
    assert (weekly["start"], weekly["end"], weekly["goal"], weekly["earned"]) == (
        "2026-12-28",
        "2027-01-04",
        50,
        3,
    )
    assert (monthly["start"], monthly["end"], monthly["goal"], monthly["earned"]) == (
        "2026-12-01",
        "2027-01-01",
        200,
        4,
    )
    representative = min([admin_user, editor_user], key=lambda u: u.id)
    assert weekly["contributors"] == [
        {
            "user_id": representative.id,
            "username": representative.username,
            "unlocks": 2,
        },
        {"user_id": viewer_user.id, "username": viewer_user.username, "unlocks": 1},
    ]

    clock.now.return_value = datetime(2027, 1, 4, tzinfo=timezone.utc)
    next_period = client.get(URL, headers=user_headers(admin_user)).json()
    assert next_period["weekly"]["earned"] == 1
    assert next_period["monthly"]["earned"] == 2


def test_private_and_disabled_accounts_do_not_contribute_even_for_self(
    client: TestClient,
    admin_user: User,
    editor_user: User,
    viewer_user: User,
    mocker: MockerFixture,
) -> None:
    clock = mocker.patch("endpoints.ra_players.datetime", wraps=datetime)
    clock.now.return_value = datetime(2026, 12, 30, tzinfo=timezone.utc)
    unlock = {"ra_id": 1, "date": "2026-12-29"}
    _set_progress(admin_user, "public", unlock)
    _set_progress(
        editor_user, "private", unlock, ui_settings={"shareAchievements": False}
    )
    _set_progress(viewer_user, "disabled", unlock, enabled=False)

    for caller in (admin_user, editor_user):
        response = client.get(URL, headers=user_headers(caller))
        assert response.status_code == 200
        data = response.json()
        assert data["sharing_players"] == 1
        assert data["weekly"]["earned"] == data["monthly"]["earned"] == 1
        assert data["weekly"]["contributors"] == [
            {"user_id": admin_user.id, "username": admin_user.username, "unlocks": 1}
        ]


def test_no_sharing_accounts_and_anonymous_requests(
    client: TestClient, admin_user: User, editor_user: User, viewer_user: User
) -> None:
    for user in (admin_user, editor_user, viewer_user):
        db_user_handler.update_user(user.id, {"ra_username": None})
    response = client.get(URL, headers=user_headers(admin_user))
    assert response.status_code == 200
    data = response.json()
    assert data["sharing_players"] == 0
    assert data["weekly"]["earned"] == 0
    assert data["monthly"]["contributors"] == []
    assert client.get(URL).status_code == 401
