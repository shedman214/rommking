"""rommking: see other players' RetroAchievements progress on this server.

For a game, list every user whose synced RetroAchievements progress covers
the game's RA set: how many achievements they hold (softcore and hardcore),
their highest award (beaten / mastered), when they last unlocked one, and
which achievements they hold, so the game page can show "who has this".

Privacy: a user who turned off Settings › User interface › Share my
achievement progress (ui_settings.shareAchievements == False) is left out for
everyone but themselves.
"""

from typing import Any
from urllib.parse import quote

from fastapi import Request
from pydantic import BaseModel

from decorators.auth import protected_route
from endpoints.responses.community_challenges import (
    RACommunityChallenge,
    RACommunityChallenges,
    RACommunityContribution,
)
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.auth.ra_avatar import is_ra_avatar
from handler.community_challenges import ChallengeProgress, community_challenges
from handler.database import db_rom_handler, db_user_handler
from utils.rommking_responses import errors
from utils.router import APIRouter, RomIdPath

router = APIRouter(tags=["rommking"])


class RAPlayer(BaseModel):
    user_id: int
    username: str
    is_me: bool
    num_awarded: int
    num_awarded_hardcore: int
    max_possible: int | None
    highest_award_kind: str | None
    most_recent_awarded_date: str | None
    earned_ra_ids: list[int]


def _shares(user: Any) -> bool:
    settings = user.ui_settings or {}
    value = settings.get("shareAchievements") if isinstance(settings, dict) else None
    return value not in (False, "false", "0")


@protected_route(
    router.get,
    "/roms/{id}/achievements/players",
    [Scope.ROMS_READ],
    responses=errors(404),
)
def rom_ra_players(request: Request, id: RomIdPath) -> list[RAPlayer]:
    """Every player on this server with RetroAchievements progress in this game, most unlocks first."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    if not rom.ra_id:
        return []
    players: list[RAPlayer] = []
    for user in db_user_handler.get_users():
        is_me = user.id == request.user.id
        if not user.enabled or (not is_me and not _shares(user)):
            continue
        results = (user.ra_progression or {}).get("results") or []
        game = next((g for g in results if g.get("rom_ra_id") == rom.ra_id), None)
        if not game:
            continue
        earned = [
            int(a["ra_id"])
            for a in game.get("earned_achievements") or []
            if isinstance(a, dict) and a.get("ra_id") is not None
        ]
        players.append(
            RAPlayer(
                user_id=user.id,
                username=user.username,
                is_me=is_me,
                num_awarded=game.get("num_awarded") or len(earned),
                num_awarded_hardcore=game.get("num_awarded_hardcore") or 0,
                max_possible=game.get("max_possible"),
                highest_award_kind=game.get("highest_award_kind"),
                most_recent_awarded_date=game.get("most_recent_awarded_date"),
                earned_ra_ids=earned,
            )
        )
    players.sort(key=lambda p: (-(p.num_awarded or 0), p.username.lower()))
    return players


# ---------------- play history (rommking) ----------------
from endpoints.responses.play_session import PlaySessionSchema  # noqa: E402
from handler.database import db_play_session_handler  # noqa: E402


@protected_route(
    router.get, "/roms/{id}/play-history", [Scope.ROMS_USER_READ], responses=errors(404)
)
def rom_play_history(request: Request, id: RomIdPath) -> list[PlaySessionSchema]:
    """The caller's own play sessions for this game, newest first (all devices)."""
    visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    sessions = db_play_session_handler.get_sessions(
        user_id=request.user.id, rom_id=id, limit=500
    )
    out = [PlaySessionSchema.model_validate(s) for s in sessions]
    out.sort(key=lambda s: s.start_time, reverse=True)
    return out


class PlayTimeSchema(BaseModel):
    total_ms: int


@protected_route(
    router.get, "/play-time", [Scope.ROMS_USER_READ], responses=errors(404)
)
def play_time(request: Request, rom_id: int | None = None) -> PlayTimeSchema:
    """The caller's own total play time on all devices: for one game when
    `rom_id` is given, otherwise for every game."""
    if rom_id is not None:
        visible_rom_or_404(request, db_rom_handler.get_rom(rom_id), rom_id)
    return PlayTimeSchema(
        total_ms=db_play_session_handler.get_user_play_time(
            request.user.id, get_rom_visibility_filter(request), rom_id
        )
    )


# ---------------- live progress while playing (rommking) ----------------
from typing import Literal  # noqa: E402

from handler.metadata import meta_ra_handler  # noqa: E402
from logger.logger import log  # noqa: E402


class RAEarned(BaseModel):
    ra_id: int
    date: str | None
    hardcore: bool


class RALiveProgress(BaseModel):
    available: bool
    # Why there is no live progress: no RetroAchievements account linked, the
    # game has no RetroAchievements set, or RetroAchievements did not answer.
    reason: Literal["no_account", "no_game", "unavailable"] | None = None
    num_achievements: int = 0
    num_awarded: int = 0
    num_awarded_hardcore: int = 0
    completion: str | None = None
    highest_award_kind: str | None = None
    earned: list[RAEarned] = []


@protected_route(
    router.get,
    "/roms/{id}/achievements/live",
    [Scope.ROMS_USER_READ],
    responses=errors(404),
)
async def rom_ra_live_progress(request: Request, id: RomIdPath) -> RALiveProgress:
    """The caller's RetroAchievements progress in this game, straight from RetroAchievements.

    The stored progress only syncs now and then; this is for the in-game panel,
    where an achievement unlocked a minute ago should already show.
    """
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    username = getattr(request.user, "ra_username", None)
    if not username:
        return RALiveProgress(available=False, reason="no_account")
    if not rom.ra_id:
        return RALiveProgress(available=False, reason="no_game")
    if not meta_ra_handler.is_enabled():
        return RALiveProgress(available=False, reason="unavailable")
    try:
        data = await meta_ra_handler.ra_service.get_user_game_progress(
            username, rom.ra_id
        )
    except Exception as exc:  # RetroAchievements down or rate limited
        log.warning(f"Live RetroAchievements progress failed for rom {id}: {exc}")
        data = None
    if not data:
        return RALiveProgress(available=False, reason="unavailable")
    earned: list[RAEarned] = []
    for achievement in (data.get("Achievements") or {}).values():
        date = achievement.get("DateEarnedHardcore") or achievement.get("DateEarned")
        if date:
            earned.append(
                RAEarned(
                    ra_id=int(achievement["ID"]),
                    date=date,
                    hardcore=bool(achievement.get("DateEarnedHardcore")),
                )
            )
    earned.sort(key=lambda e: e.date or "", reverse=True)
    return RALiveProgress(
        available=True,
        num_achievements=int(data.get("NumAchievements") or 0),
        num_awarded=int(data.get("NumAwardedToUser") or 0),
        num_awarded_hardcore=int(data.get("NumAwardedToUserHardcore") or 0),
        completion=data.get("UserCompletion"),
        highest_award_kind=data.get("HighestAwardKind"),
        earned=earned,
    )


# ---------------- leaderboard (rommking) ----------------
from datetime import date, datetime, timedelta, timezone  # noqa: E402

BEATEN_KINDS = frozenset({"beaten-softcore", "beaten-hardcore"})
MASTERED_KINDS = frozenset({"completed", "mastered"})


RECENT_UNLOCKS = 5


class RALeaderboardUnlock(BaseModel):
    title: str
    badge_url: str | None
    date: str
    hardcore: bool
    game_ra_id: int | None
    # The library game it was earned in, when RomKing has it.
    rom_id: int | None = None
    rom_name: str | None = None


class RALeaderboardRecentGame(BaseModel):
    ra_id: int
    title: str
    console: str | None
    icon_url: str | None
    last_played: str | None
    achievements_total: int
    achievements_earned: int
    achievements_earned_hardcore: int
    points_total: int
    points_earned: int
    # The library game, when RomKing has it.
    rom_id: int | None = None


class RALeaderboardProfile(BaseModel):
    """The player's public RetroAchievements profile, as of their last sync."""

    user: str
    profile_url: str
    # Their RetroAchievements picture, only when it differs from the RomKing one.
    user_pic_url: str | None
    member_since: str | None
    points_softcore: int
    points_hardcore: int
    true_points: int
    rich_presence: str | None
    rich_presence_date: str | None
    status: str | None
    motto: str | None
    recently_played: list[RALeaderboardRecentGame] = []
    rank: int | None = None
    total_ranked: int | None = None


def leaderboard_profile(user: Any) -> RALeaderboardProfile | None:
    """The stored RA profile summary of a player, if their sync has one."""
    stored = (user.ra_progression or {}).get("profile")
    if not isinstance(stored, dict) or not stored.get("user"):
        return None
    name = str(stored["user"])
    avatar = user.avatar_path or ""
    # A RomKing picture taken from RetroAchievements (or none, which means RA
    # had only its placeholder) is the same picture: shown once.
    own_pic = bool(avatar) and not is_ra_avatar(avatar)
    games = []
    for game in stored.get("recently_played") or []:
        if isinstance(game, dict) and game.get("ra_id"):
            try:
                games.append(RALeaderboardRecentGame.model_validate(game))
            except ValueError:
                continue
    return RALeaderboardProfile(
        user=name,
        profile_url=f"https://retroachievements.org/user/{quote(name, safe='')}",
        user_pic_url=stored.get("user_pic_url") if own_pic else None,
        member_since=stored.get("member_since"),
        points_softcore=int(stored.get("points_softcore") or 0),
        points_hardcore=int(stored.get("points_hardcore") or 0),
        true_points=int(stored.get("true_points") or 0),
        rich_presence=stored.get("rich_presence"),
        rich_presence_date=stored.get("rich_presence_date"),
        status=stored.get("status"),
        motto=stored.get("motto"),
        recently_played=games,
        rank=stored.get("rank"),
        total_ranked=stored.get("total_ranked"),
    )


class RALeaderboardRow(BaseModel):
    user_id: int
    username: str
    avatar_path: str
    is_me: bool
    unlocks_week: int = 0
    unlocks_month: int
    unlocks_total: int
    unlocks_hardcore: int
    games: int
    beaten: int
    mastered: int
    last_unlock: str | None
    recent: list[RALeaderboardUnlock] = []
    ra: RALeaderboardProfile | None = None


def week_start(now: datetime) -> str:
    """This week's Monday as "YYYY-MM-DD" (weeks start on Monday, UTC)."""
    return (now - timedelta(days=now.weekday())).strftime("%Y-%m-%d")


def leaderboard_row(
    user: Any, *, is_me: bool, month: str, week: str | None = None
) -> RALeaderboardRow:
    """One player's totals from their synced progress.

    `month` is "YYYY-MM"; `week` is the Monday the week starts on, as
    "YYYY-MM-DD" (defaults to this week).
    """
    week = week or week_start(datetime.now(timezone.utc))
    week_end = (date.fromisoformat(week) + timedelta(days=7)).isoformat()
    results = (user.ra_progression or {}).get("results") or []
    week_count = month_count = total = hardcore = games = beaten = mastered = 0
    last: str | None = None
    unlocks: list[RALeaderboardUnlock] = []
    for game in results:
        if not isinstance(game, dict):
            continue
        earned = [
            a for a in game.get("earned_achievements") or [] if isinstance(a, dict)
        ]
        awarded = max(game.get("num_awarded") or 0, len(earned))
        if awarded:
            games += 1
        total += awarded
        hardcore += game.get("num_awarded_hardcore") or 0
        kind = game.get("highest_award_kind")
        if kind in MASTERED_KINDS:
            mastered += 1
        elif kind in BEATEN_KINDS:
            beaten += 1
        for achievement in earned:
            earned_date = achievement.get("date_hardcore")
            earned_date = earned_date or achievement.get("date")
            if isinstance(earned_date, str) and earned_date:
                if earned_date.startswith(month):
                    month_count += 1
                if week <= earned_date[:10] < week_end:
                    week_count += 1
                if last is None or earned_date > last:
                    last = earned_date
                unlocks.append(
                    RALeaderboardUnlock(
                        title=str(achievement.get("title") or ""),
                        badge_url=achievement.get("badge_url"),
                        date=earned_date,
                        hardcore=bool(achievement.get("date_hardcore")),
                        game_ra_id=game.get("rom_ra_id"),
                    )
                )
    unlocks.sort(key=lambda u: u.date, reverse=True)
    return RALeaderboardRow(
        user_id=user.id,
        username=user.username,
        avatar_path=user.avatar_path or "",
        is_me=is_me,
        unlocks_week=week_count,
        unlocks_month=month_count,
        unlocks_total=total,
        unlocks_hardcore=hardcore,
        games=games,
        beaten=beaten,
        mastered=mastered,
        last_unlock=last,
        recent=unlocks[:RECENT_UNLOCKS],
        ra=leaderboard_profile(user),
    )


@protected_route(
    router.get,
    "/achievements/leaderboard",
    [Scope.ROMS_READ],
)
def ra_leaderboard(request: Request) -> list[RALeaderboardRow]:
    """Every player on this server with a linked RetroAchievements account, most unlocks this month first.

    Built from each player's synced progress (no RetroAchievements calls).
    Players who turned off sharing their achievement progress are left out
    for everyone but themselves.
    """
    now = datetime.now(timezone.utc)
    month = now.strftime("%Y-%m")
    week = week_start(now)
    rows: list[RALeaderboardRow] = []
    for user in db_user_handler.get_users():
        is_me = user.id == request.user.id
        if not user.enabled or not user.ra_username:
            continue
        if not (is_me or _shares(user)):
            continue
        rows.append(leaderboard_row(user, is_me=is_me, month=month, week=week))
    _link_library_games(request, rows)
    rows.sort(key=lambda r: (-r.unlocks_month, -r.unlocks_total, r.username.lower()))
    return rows


@protected_route(router.get, "/achievements/community-challenges", [Scope.ROMS_READ])
def ra_community_challenges(request: Request) -> RACommunityChallenges:
    """Current UTC community goals from enabled accounts that share progress."""
    users = (
        user
        for user in db_user_handler.get_users()
        if user.enabled and user.ra_username and _shares(user)
    )
    weekly, monthly, sharing_players = community_challenges(
        users, datetime.now(timezone.utc)
    )

    def response(progress: ChallengeProgress) -> RACommunityChallenge:
        return RACommunityChallenge(
            start=progress.start,
            end=progress.end,
            goal=progress.goal,
            earned=sum(count for _, count in progress.contributions),
            contributors=[
                RACommunityContribution(
                    user_id=user.id, username=user.username, unlocks=count
                )
                for user, count in progress.contributions
            ],
        )

    return RACommunityChallenges(
        sharing_players=sharing_players,
        weekly=response(weekly),
        monthly=response(monthly),
    )


def _link_library_games(request: Request, rows: list[RALeaderboardRow]) -> None:
    """Point each recent unlock at the library game it belongs to, if visible."""
    ra_ids = {u.game_ra_id for r in rows for u in r.recent if u.game_ra_id} | {
        g.ra_id for r in rows if r.ra for g in r.ra.recently_played
    }
    if not ra_ids:
        return
    ids = [row.id for row in db_rom_handler.get_roms_by_ra_ids(sorted(ra_ids))]
    visible = get_rom_visibility_filter(request)
    games: dict[int, tuple[int, str]] = {}
    for rom in sorted(db_rom_handler.get_roms_by_ids(ids), key=lambda r: r.id):
        if rom.ra_id is None or rom.ra_id in games or not visible.allows(rom):
            continue
        games[rom.ra_id] = (rom.id, rom.name or rom.fs_name_no_tags)
    for row in rows:
        for unlock in row.recent:
            if unlock.game_ra_id in games:
                unlock.rom_id, unlock.rom_name = games[unlock.game_ra_id]
        for game in row.ra.recently_played if row.ra else []:
            if game.ra_id in games:
                game.rom_id = games[game.ra_id][0]


# ---------------- RetroAchievements top 10 (rommking) ----------------
import asyncio  # noqa: E402
import time  # noqa: E402

from fastapi import HTTPException  # noqa: E402

from handler.metadata.ra_handler import ra_media_url  # noqa: E402

# RA's top 10 barely moves; one request per 6 hours serves every viewer.
RA_TOP_TTL_SECONDS = 6 * 60 * 60


class _TopCache:
    at: float = 0.0
    rows: "list[RATopUser] | None" = None


_ra_top_cache = _TopCache()
_ra_top_lock = asyncio.Lock()


class RATopUser(BaseModel):
    rank: int
    user: str
    profile_url: str
    user_pic_url: str | None
    points_hardcore: int
    true_points: int


def parse_top_ten(data: Any) -> list[RATopUser]:
    """RA answers with numbered keys: 1 = user, 2 = points, 3 = RetroPoints."""
    rows: list[RATopUser] = []
    for entry in data if isinstance(data, list) else []:
        if not isinstance(entry, dict) or not entry.get("1"):
            continue
        name = str(entry["1"])
        try:
            points, true_points = int(entry.get("2") or 0), int(entry.get("3") or 0)
        except TypeError, ValueError:
            continue
        rows.append(
            RATopUser(
                rank=len(rows) + 1,
                user=name,
                profile_url=f"https://retroachievements.org/user/{quote(name, safe='')}",
                user_pic_url=ra_media_url(f"/UserPic/{quote(name, safe='')}.png"),
                points_hardcore=points,
                true_points=true_points,
            )
        )
    return rows


@protected_route(
    router.get,
    "/achievements/leaderboard/retroachievements",
    [Scope.ROMS_READ],
    responses=errors(503),
)
async def ra_top_ten(request: Request) -> list[RATopUser]:
    """The ten RetroAchievements players with the most Hardcore points.

    Cached for six hours, so viewers never add RetroAchievements traffic.
    """
    if not meta_ra_handler.is_enabled():
        return []
    async with _ra_top_lock:
        cached = _ra_top_cache.rows
        if cached is not None and time.time() - _ra_top_cache.at < RA_TOP_TTL_SECONDS:
            return cached
        try:
            rows = parse_top_ten(await meta_ra_handler.ra_service.get_top_ten_users())
        except HTTPException:
            if cached is not None:
                return cached
            raise  # route-errors: raises 503
        _ra_top_cache.at, _ra_top_cache.rows = time.time(), rows
        return rows
