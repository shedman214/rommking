"""rommking: "Wrapped" — a user's playtime summary for a year or a month.

Built only from the caller's own play_sessions (no telemetry): total time,
sessions, days played, longest session, top games, top platforms and the
weekday / month spread. Times are bucketed in UTC.
"""

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from config import FRONTEND_RESOURCES_PATH
from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.constants import Scope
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


@begin_session
def _wrapped(
    user_id: int, year: int, month: int, session: Session = INJECTED_SESSION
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

    rows = session.execute(
        select(PlaySession, Rom, Platform)
        .outerjoin(Rom, Rom.id == PlaySession.rom_id)
        .outerjoin(Platform, Platform.id == Rom.platform_id)
        .where(
            PlaySession.user_id == user_id,
            PlaySession.start_time >= start,
            PlaySession.start_time < end,
        )
    ).all()

    years = sorted(
        {
            s.year
            for s in session.scalars(
                select(PlaySession.start_time).where(PlaySession.user_id == user_id)
            ).all()
            if s is not None
        },
        reverse=True,
    )

    total = 0
    days: set[str] = set()
    per_rom: dict[int, dict[str, Any]] = {}
    per_platform: dict[str, int] = defaultdict(int)
    weekday = [0] * 7
    by_month = [0] * 12
    longest: tuple[int, Rom | None, str | None] = (0, None, None)

    for ps, rom, platform in rows:
        ms = int(ps.duration_ms or 0)
        if ms <= 0:
            continue
        total += ms
        st = ps.start_time
        days.add(st.date().isoformat())
        weekday[st.weekday()] += ms
        by_month[st.month - 1] += ms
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
        "sessions": sum(1 for ps, _, _ in rows if (ps.duration_ms or 0) > 0),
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
    }


@protected_route(router.get, "", [Scope.ROMS_USER_READ], responses=errors(400))
def get_wrapped(
    request: Request,
    year: int = Query(default=0, description="Calendar year; 0 = this year."),
    month: int = Query(
        default=0, ge=0, le=12, description="1-12, or 0 for the whole year."
    ),
) -> dict[str, Any]:
    """Your playtime summary for a year or month, from your play sessions."""
    if year == 0:
        year = datetime.now(timezone.utc).year
    if not 2000 <= year <= 2100:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid year")
    return _wrapped(request.user.id, year, month)
