"""rommking: "Wrapped" — a user's playtime summary for a year or a month.

Built only from the caller's own play_sessions (no telemetry): total time,
sessions, days played, longest session, top games, top platforms, the
weekday / month / hour spread, a day-by-day activity calendar, the average
session and the current streak. Times are bucketed in UTC. Games hidden from
the caller are left out, the same as the play-time totals.
"""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException, Query, Request, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from config import FRONTEND_RESOURCES_PATH
from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter
from handler.auth.rom_visibility import UNRESTRICTED, RomVisibilityFilter
from models.platform import Platform
from models.play_session import PlaySession
from models.rom import Rom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/wrapped", tags=["wrapped"])

TOP_GAMES = 10
TOP_PLATFORMS = 6


def _cover(rom: Rom | None) -> str | None:
    if rom is None or not rom.path_cover_s:
        return None
    return f"{FRONTEND_RESOURCES_PATH}/{rom.path_cover_s}"


def _rom_out(rom: Rom | None, platform: str | None) -> dict[str, Any] | None:
    if rom is None:
        return None
    return {
        "id": rom.id,
        "name": rom.name or rom.fs_name_no_ext,
        "platform": platform,
        "cover": _cover(rom),
    }


def _current_streak(days: set[date], today: date) -> int:
    """Days in a row played up to today (or up to yesterday, so a streak is
    not lost before you have had the chance to play today)."""
    day = today if today in days else today - timedelta(days=1)
    n = 0
    while day in days:
        n += 1
        day -= timedelta(days=1)
    return n


@begin_session
def _wrapped(
    user_id: int,
    year: int,
    month: int,
    visibility: RomVisibilityFilter = UNRESTRICTED,
    session: Session = INJECTED_SESSION,
) -> dict[str, Any]:
    if month:
        start = datetime(year, month, 1, tzinfo=timezone.utc)
        end = (
            datetime(year + 1, 1, 1, tzinfo=timezone.utc)
            if month == 12
            else datetime(year, month + 1, 1, tzinfo=timezone.utc)
        )
    else:
        start = datetime(year, 1, 1, tzinfo=timezone.utc)
        end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)

    visible = (
        []
        if visibility.is_unrestricted
        else [or_(PlaySession.rom_id.is_(None), and_(*visibility.clauses()))]
    )
    rows = session.execute(
        select(PlaySession, Rom, Platform)
        .outerjoin(Rom, Rom.id == PlaySession.rom_id)
        .outerjoin(Platform, Platform.id == Rom.platform_id)
        .where(
            PlaySession.user_id == user_id,
            PlaySession.start_time >= start,
            PlaySession.start_time < end,
            *visible,
        )
    ).all()

    all_starts = [
        s
        for s in session.scalars(
            select(PlaySession.start_time)
            .outerjoin(Rom, Rom.id == PlaySession.rom_id)
            .where(
                PlaySession.user_id == user_id,
                PlaySession.duration_ms > 0,
                *visible,
            )
        ).all()
        if s is not None
    ]
    years = sorted({s.year for s in all_starts}, reverse=True)
    current_streak = _current_streak(
        {s.date() for s in all_starts}, datetime.now(timezone.utc).date()
    )

    total = 0
    days: set[str] = set()
    per_rom: dict[int, dict[str, Any]] = {}
    per_platform: dict[str, int] = defaultdict(int)
    weekday = [0] * 7
    by_month = [0] * 12
    by_hour = [0] * 24
    per_day: dict[str, int] = defaultdict(int)
    played_sessions = 0
    longest: tuple[int, Rom | None, str | None] = (0, None, None)

    for ps, rom, platform in rows:
        ms = int(ps.duration_ms or 0)
        if ms <= 0:
            continue
        total += ms
        played_sessions += 1
        st = ps.start_time
        days.add(st.date().isoformat())
        per_day[st.date().isoformat()] += ms
        weekday[st.weekday()] += ms
        by_month[st.month - 1] += ms
        by_hour[st.hour] += ms
        pname = (platform.custom_name or platform.name) if platform else None
        if pname:
            per_platform[pname] += ms
        if rom is not None:
            entry = per_rom.setdefault(
                rom.id, {"rom": _rom_out(rom, pname), "ms": 0, "sessions": 0}
            )
            entry["ms"] += ms
            entry["sessions"] += 1
        if ms > longest[0]:
            longest = (ms, rom, pname)

    # Longest run of consecutive days played.
    streak = best = 0
    prev = None
    for d in sorted(days):
        cur = datetime.fromisoformat(d).date()
        streak = streak + 1 if prev is not None and (cur - prev).days == 1 else 1
        best = max(best, streak)
        prev = cur

    top_games = sorted(per_rom.values(), key=lambda e: e["ms"], reverse=True)
    return {
        "year": year,
        "month": month,
        "years": years,
        "total_ms": total,
        "sessions": played_sessions,
        "avg_session_ms": total // played_sessions if played_sessions else 0,
        "current_streak": current_streak,
        "games": len(per_rom),
        "days_played": len(days),
        "best_streak": best,
        "longest_session": (
            {"ms": longest[0], "rom": _rom_out(longest[1], longest[2])}
            if longest[0]
            else None
        ),
        "top_games": top_games[:TOP_GAMES],
        "top_platforms": [
            {"name": n, "ms": ms}
            for n, ms in sorted(per_platform.items(), key=lambda x: x[1], reverse=True)[
                :TOP_PLATFORMS
            ]
        ],
        "weekday_ms": weekday,
        "month_ms": by_month,
        "hour_ms": by_hour,
        "daily_ms": [{"date": d, "ms": ms} for d, ms in sorted(per_day.items())],
    }


@protected_route(router.get, "", [Scope.ROMS_USER_READ], responses=errors(400))
def get_wrapped(
    request: Request,
    year: int = Query(default=0, description="Calendar year; 0 = this year."),
    month: int = Query(
        default=0, ge=0, le=12, description="1-12, or 0 for the whole year."
    ),
) -> dict[str, Any]:
    """Your playtime summary for a year or month, from your play sessions.
    Sessions on games hidden from you are left out."""
    if year == 0:
        year = datetime.now(timezone.utc).year
    if not 2000 <= year <= 2100:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid year")
    return _wrapped(request.user.id, year, month, get_rom_visibility_filter(request))
