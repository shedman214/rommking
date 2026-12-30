"""rommking: the Gamer profile, a summary of the caller's own gaming.

Built from what RomKing already stores, with no outside calls: play sessions
(hours, favourite console and game, top genres, recently played), the game
status the player set (beaten, 100%, playing, backlog, wishlist) and their
synced RetroAchievements progress (unlocks, beaten, mastered, rarest
unlocks). Games hidden from the caller are left out everywhere.
"""

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from config import FRONTEND_RESOURCES_PATH
from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from endpoints.ra_players import (
    RALeaderboardProfile,
    leaderboard_row,
    week_start,
)
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter
from handler.auth.rom_visibility import RomVisibilityFilter
from models.platform import Platform
from models.play_session import PlaySession
from models.rom import Rom, RomMetadata, RomUser, RomUserStatus
from utils.router import APIRouter

router = APIRouter(prefix="/profile", tags=["profile"])

TOP_GENRES = 5
RECENT_GAMES = 6
RAREST = 5


class ProfileGame(BaseModel):
    id: int
    name: str
    platform: str | None
    cover: str | None


class ProfileGameTime(BaseModel):
    rom: ProfileGame
    ms: int


class ProfileRecentGame(BaseModel):
    rom: ProfileGame
    last_played: datetime


class ProfileNameTime(BaseModel):
    name: str
    ms: int


class ProfilePlay(BaseModel):
    total_ms: int
    sessions: int
    games: int
    first_played: datetime | None
    favourite_game: ProfileGameTime | None
    favourite_platform: ProfileNameTime | None
    top_genres: list[ProfileNameTime]
    recent: list[ProfileRecentGame]


class ProfileLibrary(BaseModel):
    beaten: int
    completed_100: int
    playing: int
    backlog: int
    wishlist: int
    owned_physical: int


class ProfileRareUnlock(BaseModel):
    title: str
    badge_url: str | None
    date: str | None
    # Share of the game's players who have it, 0-100.
    percent: float
    rom: ProfileGame


class ProfileAchievements(BaseModel):
    unlocks: int
    hardcore: int
    games: int
    beaten: int
    mastered: int
    rarest: list[ProfileRareUnlock]
    ra: RALeaderboardProfile | None


class GamerProfileSchema(BaseModel):
    user_id: int
    username: str
    avatar_path: str
    member_since: datetime | None
    play: ProfilePlay
    library: ProfileLibrary
    achievements: ProfileAchievements | None


def _game(rom: Rom, platform: Platform | None) -> ProfileGame:
    return ProfileGame(
        id=rom.id,
        name=rom.name or rom.fs_name_no_ext,
        platform=(platform.custom_name or platform.name) if platform else None,
        cover=(
            f"{FRONTEND_RESOURCES_PATH}/{rom.path_cover_s}"
            if rom.path_cover_s
            else None
        ),
    )


def _play(
    session: Session, user_id: int, visibility: RomVisibilityFilter
) -> ProfilePlay:
    visible = (
        []
        if visibility.is_unrestricted
        else [or_(PlaySession.rom_id.is_(None), and_(*visibility.clauses()))]
    )
    per_rom = session.execute(
        select(
            PlaySession.rom_id,
            func.sum(PlaySession.duration_ms),
            func.count(PlaySession.id),
            func.max(PlaySession.start_time),
            func.min(PlaySession.start_time),
        )
        .outerjoin(Rom, Rom.id == PlaySession.rom_id)
        .where(PlaySession.user_id == user_id, PlaySession.duration_ms > 0, *visible)
        .group_by(PlaySession.rom_id)
    ).all()

    total = sum(int(ms or 0) for _, ms, _, _, _ in per_rom)
    sessions = sum(int(n or 0) for _, _, n, _, _ in per_rom)
    firsts = [first for *_, first in per_rom if first is not None]
    rom_ids = [rid for rid, *_ in per_rom if rid is not None]

    roms: dict[int, tuple[Rom, Platform | None]] = {}
    genres_of: dict[int, list[str]] = {}
    if rom_ids:
        for rom, platform in session.execute(
            select(Rom, Platform)
            .outerjoin(Platform, Platform.id == Rom.platform_id)
            .where(Rom.id.in_(rom_ids))
        ).all():
            roms[rom.id] = (rom, platform)
        for rid, genres in session.execute(
            select(RomMetadata.rom_id, RomMetadata.genres).where(
                RomMetadata.rom_id.in_(rom_ids)
            )
        ).all():
            genres_of[rid] = [g for g in genres or [] if isinstance(g, str) and g]

    per_platform: dict[str, int] = defaultdict(int)
    per_genre: dict[str, int] = defaultdict(int)
    best: ProfileGameTime | None = None
    recent: list[ProfileRecentGame] = []
    for rid, ms, _, last, _ in per_rom:
        if rid not in roms:
            continue
        rom, platform = roms[rid]
        game = _game(rom, platform)
        ms = int(ms or 0)
        if game.platform:
            per_platform[game.platform] += ms
        for genre in genres_of.get(rid, []):
            per_genre[genre] += ms
        if best is None or ms > best.ms:
            best = ProfileGameTime(rom=game, ms=ms)
        if last is not None:
            recent.append(ProfileRecentGame(rom=game, last_played=last))

    recent.sort(key=lambda g: g.last_played, reverse=True)
    top_platform = max(per_platform.items(), key=lambda x: x[1], default=None)
    return ProfilePlay(
        total_ms=total,
        sessions=sessions,
        games=len(roms),
        first_played=min(firsts) if firsts else None,
        favourite_game=best,
        favourite_platform=(
            ProfileNameTime(name=top_platform[0], ms=top_platform[1])
            if top_platform
            else None
        ),
        top_genres=[
            ProfileNameTime(name=n, ms=ms)
            for n, ms in sorted(per_genre.items(), key=lambda x: (-x[1], x[0]))[
                :TOP_GENRES
            ]
        ],
        recent=recent[:RECENT_GAMES],
    )


def _library(
    session: Session, user_id: int, visibility: RomVisibilityFilter
) -> ProfileLibrary:
    visible = [] if visibility.is_unrestricted else visibility.clauses()
    rows = session.execute(
        select(
            RomUser.status,
            RomUser.now_playing,
            RomUser.backlogged,
            RomUser.wishlist,
            RomUser.owned_physical,
        )
        .join(Rom, Rom.id == RomUser.rom_id)
        .where(RomUser.user_id == user_id, *visible)
    ).all()
    return ProfileLibrary(
        beaten=sum(
            1
            for s, *_ in rows
            if s in (RomUserStatus.FINISHED, RomUserStatus.COMPLETED_100)
        ),
        completed_100=sum(1 for s, *_ in rows if s == RomUserStatus.COMPLETED_100),
        playing=sum(1 for r in rows if r[1]),
        backlog=sum(1 for r in rows if r[2]),
        wishlist=sum(1 for r in rows if r[3]),
        owned_physical=sum(1 for r in rows if r[4]),
    )


def _rarest(
    session: Session, user: Any, visibility: RomVisibilityFilter
) -> list[ProfileRareUnlock]:
    """The caller's rarest unlocks among library games they can see, by the
    share of each game's RetroAchievements players who have them."""
    results = [
        g
        for g in (user.ra_progression or {}).get("results") or []
        if isinstance(g, dict) and g.get("rom_ra_id") and g.get("earned_achievements")
    ]
    ra_ids = sorted({int(g["rom_ra_id"]) for g in results})
    if not ra_ids:
        return []
    allows = visibility.allows
    games: dict[int, tuple[Rom, Platform | None]] = {}
    for rom, platform in session.execute(
        select(Rom, Platform)
        .outerjoin(Platform, Platform.id == Rom.platform_id)
        .where(Rom.ra_id.in_(ra_ids))
        .order_by(Rom.id)
    ).all():
        if rom.ra_id is not None and rom.ra_id not in games and allows(rom):
            games[rom.ra_id] = (rom, platform)

    out: list[ProfileRareUnlock] = []
    for result in results:
        found = games.get(int(result["rom_ra_id"]))
        if found is None:
            continue
        rom, platform = found
        meta = rom.ra_metadata or {}
        players = meta.get("num_distinct_players") or 0
        if not players:
            continue
        awarded = {
            a.get("ra_id"): a.get("num_awarded") or 0
            for a in meta.get("achievements") or []
            if isinstance(a, dict)
        }
        for earned in result["earned_achievements"]:
            if not isinstance(earned, dict) or earned.get("ra_id") not in awarded:
                continue
            percent = min(100.0, awarded[earned["ra_id"]] / players * 100)
            out.append(
                ProfileRareUnlock(
                    title=str(earned.get("title") or ""),
                    badge_url=earned.get("badge_url"),
                    date=earned.get("date_hardcore") or earned.get("date"),
                    percent=round(percent, 1),
                    rom=_game(rom, platform),
                )
            )
    out.sort(key=lambda u: (u.percent, u.title))
    return out[:RAREST]


@begin_session
def _profile(
    user: Any, visibility: RomVisibilityFilter, session: Session = INJECTED_SESSION
) -> GamerProfileSchema:
    achievements = None
    if user.ra_username:
        now = datetime.now(timezone.utc)
        row = leaderboard_row(
            user, is_me=True, month=now.strftime("%Y-%m"), week=week_start(now)
        )
        achievements = ProfileAchievements(
            unlocks=row.unlocks_total,
            hardcore=row.unlocks_hardcore,
            games=row.games,
            beaten=row.beaten,
            mastered=row.mastered,
            rarest=_rarest(session, user, visibility),
            ra=row.ra,
        )
    return GamerProfileSchema(
        user_id=user.id,
        username=user.username,
        avatar_path=user.avatar_path or "",
        member_since=user.created_at,
        play=_play(session, user.id, visibility),
        library=_library(session, user.id, visibility),
        achievements=achievements,
    )


@protected_route(router.get, "", [Scope.ROMS_USER_READ])
def get_profile(request: Request) -> GamerProfileSchema:
    """Your Gamer profile: hours played, favourite console and game, top
    genres, recently played, beaten and 100% games, and your
    RetroAchievements highlights. Games hidden from you are left out."""
    return _profile(request.user, get_rom_visibility_filter(request))
