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

from fastapi import Request
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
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
        if not is_me and not _shares(user):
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
