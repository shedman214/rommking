"""rommking: Achievement Hunt Planner: your next RetroAchievements hunt.

One read of what the caller has started (their synced RetroAchievements
progress, matched to library games they can see) and of the library games
with an achievement set they have not started yet. Goals are kept in the
caller's UI settings, so nothing here writes.
"""

import time
from typing import Any

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import false, func, select, true
from sqlalchemy.orm import Session

from config import FRONTEND_RESOURCES_PATH
from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from endpoints.ra_players import BEATEN_KINDS, MASTERED_KINDS
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter
from handler.auth.rom_visibility import RomVisibilityFilter
from models.platform import Platform
from models.rom import Rom, RomUser
from utils.router import APIRouter
from utils.sql_dialect import json_object_array_length

router = APIRouter(tags=["rommking"])

# The not-started list is for picking, not browsing the whole library.
NOT_STARTED_MAX = 400


class HuntGame(BaseModel):
    rom_id: int
    name: str
    platform: str
    platform_slug: str
    cover: str | None
    ra_id: int
    achievements: int
    earned: int
    earned_hardcore: int
    points_total: int | None
    points_earned: int | None
    points_earned_hardcore: int | None
    # "beaten-softcore", "beaten-hardcore", "completed" or "mastered".
    award: str | None
    last_unlock: str | None
    want_to_play: bool


class HuntPlanner(BaseModel):
    ra_username: str | None
    # Whether a RetroAchievements sync has stored any progress yet.
    synced: bool
    started: list[HuntGame]
    not_started: list[HuntGame]
    not_started_total: int
    mastered: int
    beaten: int


def _cover(rom: Rom) -> str | None:
    if not rom.path_cover_s:
        return None
    return f"{FRONTEND_RESOURCES_PATH}/{rom.path_cover_s}"


def _points(
    rom: Rom, earned_ids: set[int], hardcore_ids: set[int]
) -> tuple[int | None, int | None, int | None]:
    achievements = (rom.ra_metadata or {}).get("achievements")
    if not isinstance(achievements, list) or not achievements:
        return None, None, None
    total = earned = earned_hardcore = 0
    for achievement in achievements:
        if not isinstance(achievement, dict):
            continue
        points = achievement.get("points") or 0
        if not isinstance(points, int):
            continue
        total += points
        if achievement.get("ra_id") in earned_ids:
            earned += points
        if achievement.get("ra_id") in hardcore_ids:
            earned_hardcore += points
    return total, earned, earned_hardcore


def _earned_ids(game: dict[str, Any], hardcore: bool = False) -> set[int]:
    return {
        int(a["ra_id"])
        for a in game.get("earned_achievements") or []
        if isinstance(a, dict)
        and isinstance(a.get("ra_id"), int)
        and (not hardcore or a.get("date_hardcore"))
    }


def _last_unlock(game: dict[str, Any]) -> str | None:
    date = game.get("most_recent_awarded_date")
    if isinstance(date, str) and date:
        return date
    dates = [
        a.get("date_hardcore") or a.get("date")
        for a in game.get("earned_achievements") or []
        if isinstance(a, dict)
    ]
    found = [d for d in dates if isinstance(d, str) and d]
    return max(found) if found else None


# The key is (games with a set, their latest update); see _achievement_counts.
_count_cache: dict[str, Any] = {"key": None, "at": 0.0, "counts": {}}
# Timestamps are whole seconds on MariaDB, so recount now and then anyway.
COUNT_CACHE_SECONDS = 15 * 60


def _achievement_counts(session: Session) -> dict[int, int]:
    """Achievements per library game with a RetroAchievements set and a verified file.

    Counting inside ra_metadata reads every set (seconds on a big library), so
    the result is kept until a game with a set is added, removed or updated,
    or for COUNT_CACHE_SECONDS at most.
    """
    has_set = Rom.ra_id.is_not(None)
    key = tuple(
        session.execute(
            select(func.count(Rom.id), func.max(Rom.updated_at)).where(has_set)
        ).one()
    )
    now = time.monotonic()
    if key != _count_cache["key"] or now - _count_cache["at"] > COUNT_CACHE_SECONDS:
        count = json_object_array_length(Rom.ra_metadata, "achievements")
        # Only files RetroAchievements recognises: other dumps never unlock.
        # Filtering here keeps the JSON read inside the cached count.
        verified = func.coalesce(Rom.ra_metadata["hash_match"].as_boolean(), false())
        rows = session.execute(
            select(Rom.id, count).where(has_set, verified, count > 0)
        ).all()
        _count_cache["counts"] = {rom_id: int(n) for rom_id, n in rows}
        _count_cache["key"] = key
        _count_cache["at"] = now
    counts: dict[int, int] = _count_cache["counts"]
    return counts


@begin_session
def _plan(
    user_id: int,
    progress: dict[int, dict[str, Any]],
    visibility: RomVisibilityFilter,
    session: Session = INJECTED_SESSION,
) -> tuple[list[HuntGame], list[HuntGame], int]:
    backlogged = select(RomUser.backlogged).where(
        RomUser.rom_id == Rom.id, RomUser.user_id == user_id
    )
    base = (
        select(Rom, Platform, backlogged.scalar_subquery())
        .join(Platform, Platform.id == Rom.platform_id)
        .where(
            Rom.ra_id.is_not(None),
            Rom.missing_from_fs.is_(False),
            *visibility.clauses(),
        )
        .order_by(Rom.id)
    )

    started: dict[int, HuntGame] = {}
    if progress:
        rows = session.execute(base.where(Rom.ra_id.in_(sorted(progress)))).all()
        for rom, platform, want in rows:
            if rom.ra_id is None or rom.ra_id in started:
                continue
            game = progress[rom.ra_id]
            earned_ids = _earned_ids(game)
            hardcore_ids = _earned_ids(game, hardcore=True)
            points_total, points_earned, points_hardcore = _points(
                rom, earned_ids, hardcore_ids
            )
            started[rom.ra_id] = HuntGame(
                rom_id=rom.id,
                name=rom.name or rom.fs_name_no_ext,
                platform=platform.custom_name or platform.name,
                platform_slug=platform.slug,
                cover=_cover(rom),
                ra_id=rom.ra_id,
                achievements=game.get("max_possible") or 0,
                earned=max(game.get("num_awarded") or 0, len(earned_ids)),
                earned_hardcore=max(
                    game.get("num_awarded_hardcore") or 0, len(hardcore_ids)
                ),
                points_total=points_total,
                points_earned=points_earned,
                points_earned_hardcore=points_hardcore,
                award=game.get("highest_award_kind"),
                last_unlock=_last_unlock(game),
                want_to_play=bool(want),
            )

    counts = _achievement_counts(session)
    candidates = session.execute(
        select(
            Rom.id,
            Rom.name,
            Rom.fs_name_no_ext,
            Rom.path_cover_s,
            Rom.ra_id,
            Platform.custom_name,
            Platform.name,
            Platform.slug,
            backlogged.scalar_subquery(),
        )
        .join(Platform, Platform.id == Rom.platform_id)
        .where(
            Rom.ra_id.is_not(None),
            Rom.ra_id.not_in(sorted(progress)) if progress else true(),
            Rom.missing_from_fs.is_(False),
            *visibility.clauses(),
        )
        .order_by(Rom.id)
    ).all()
    seen: set[int] = set(started)
    not_started: list[HuntGame] = []
    for row in candidates:
        rom_id, name, fs_name, cover, ra_id, custom, pname, slug, want = row
        total = counts.get(rom_id, 0)
        if ra_id is None or ra_id in seen or total <= 0:
            continue
        seen.add(ra_id)
        not_started.append(
            HuntGame(
                rom_id=rom_id,
                name=name or fs_name,
                platform=custom or pname,
                platform_slug=slug,
                cover=f"{FRONTEND_RESOURCES_PATH}/{cover}" if cover else None,
                ra_id=ra_id,
                achievements=total,
                earned=0,
                earned_hardcore=0,
                points_total=None,
                points_earned=None,
                points_earned_hardcore=None,
                award=None,
                last_unlock=None,
                want_to_play=bool(want),
            )
        )
    # Want to play first, then the shortest sets: quick wins to start a hunt.
    not_started.sort(key=lambda g: (not g.want_to_play, g.achievements, g.name))
    return list(started.values()), not_started[:NOT_STARTED_MAX], len(not_started)


@protected_route(router.get, "/achievements/hunt-planner", [Scope.ROMS_USER_READ])
def hunt_planner(request: Request) -> HuntPlanner:
    """Your started RetroAchievements sets and the library sets you have not started."""
    user = request.user
    stored = user.ra_progression or {}
    results = stored.get("results") if isinstance(stored, dict) else None
    progress: dict[int, dict[str, Any]] = {}
    for game in results or []:
        if isinstance(game, dict) and isinstance(game.get("rom_ra_id"), int):
            progress[game["rom_ra_id"]] = game
    started, not_started, not_started_total = _plan(
        user.id, progress, get_rom_visibility_filter(request)
    )
    return HuntPlanner(
        ra_username=user.ra_username or None,
        synced=results is not None,
        started=started,
        not_started=not_started,
        not_started_total=not_started_total,
        mastered=sum(1 for g in started if g.award in MASTERED_KINDS),
        beaten=sum(1 for g in started if g.award in BEATEN_KINDS),
    )
