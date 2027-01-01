from datetime import datetime, timedelta, timezone

from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from handler.database import db_play_session_handler
from models.permission import PermEntity
from models.play_session import PlaySession
from models.rom import Rom
from models.user import User


def _played(user: User, rom: Rom, start: datetime, minutes: int) -> None:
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


def test_wrapped_adds_calendar_hours_average_and_streaks(
    client: TestClient, access_token: str, admin_user: User, rom: Rom
):
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    _played(admin_user, rom, now - timedelta(minutes=90), 60)
    _played(admin_user, rom, now - timedelta(days=1, minutes=90), 30)
    _played(admin_user, rom, now - timedelta(days=2, minutes=90), 30)
    headers = {"Authorization": f"Bearer {access_token}"}

    data = client.get("/api/wrapped?year=0", headers=headers).json()

    year_starts = [
        s
        for s in (
            now - timedelta(minutes=90),
            now - timedelta(days=1, minutes=90),
            now - timedelta(days=2, minutes=90),
        )
        if s.year == now.year
    ]
    assert data["sessions"] == len(year_starts)
    # Just after New Year (UTC) every sample can fall in last year.
    assert data["avg_session_ms"] == (
        data["total_ms"] // len(year_starts) if year_starts else 0
    )
    assert len(data["hour_ms"]) == 24
    assert sum(data["hour_ms"]) == data["total_ms"]
    assert sum(d["ms"] for d in data["daily_ms"]) == data["total_ms"]
    assert [d["date"] for d in data["daily_ms"]] == sorted(
        {s.date().isoformat() for s in year_starts}
    )
    assert data["current_streak"] == 3


def test_wrapped_current_streak_is_zero_after_a_missed_day(
    client: TestClient, access_token: str, admin_user: User, rom: Rom
):
    _played(admin_user, rom, datetime.now(timezone.utc) - timedelta(days=3), 20)
    data = client.get(
        "/api/wrapped", headers={"Authorization": f"Bearer {access_token}"}
    ).json()
    assert data["current_streak"] == 0


def test_wrapped_leaves_out_hidden_games(
    client: TestClient, editor_user: User, rom: Rom, second_rom: Rom
):
    start = datetime.now(timezone.utc) - timedelta(hours=2)
    _played(editor_user, rom, start, 40)
    _played(editor_user, second_rom, start + timedelta(minutes=50), 15)
    hide(PermEntity.ROMS, second_rom.id, user_id=editor_user.id)

    data = client.get("/api/wrapped", headers=user_headers(editor_user)).json()

    if start.year == datetime.now(timezone.utc).year:
        assert data["total_ms"] == 40 * 60_000
        assert [g["rom"]["id"] for g in data["top_games"]] == [rom.id]


def test_wrapped_rejects_a_bad_year(client: TestClient, access_token: str):
    response = client.get(
        "/api/wrapped?year=1900", headers={"Authorization": f"Bearer {access_token}"}
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
