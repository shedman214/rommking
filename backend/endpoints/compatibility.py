"""rommking: Compatibility Center, what a game needs and how its launches went."""

from datetime import datetime
from typing import Literal

from fastapi import Request
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import (
    assert_admin,
    get_rom_visibility_filter,
    visible_rom_or_404,
)
from handler.compatibility import (
    BIOS_REQUIRED_PLATFORMS,
    failing_games,
    firmware_count,
    launch_summary,
)
from handler.database import db_rom_handler
from utils.rommking_responses import errors
from utils.router import APIRouter, RomIdPath

router = APIRouter(tags=["compatibility"])


class LaunchSchema(BaseModel):
    ok: bool
    detail: str | None
    at: datetime
    failures_since_success: int


class CompatibilitySchema(BaseModel):
    achievements: Literal["supported", "linked", "none"]
    bios: Literal["ok", "missing", "not_needed"]
    last_launch: LaunchSchema | None


class FailingGameSchema(BaseModel):
    rom_id: int
    name: str
    platform_name: str
    failures: int
    detail: str | None
    at: datetime


@protected_route(
    router.get,
    "/roms/{id}/compatibility",
    [Scope.ROMS_READ],
    responses=errors(404),
)
def rom_compatibility(request: Request, id: RomIdPath) -> CompatibilitySchema:
    """What this game needs to play, and how its last streamed launch went."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    ra = rom.ra_metadata or {}
    if rom.ra_id and rom.ra_hash and ra.get("hash_match") is True:
        achievements: Literal["supported", "linked", "none"] = "supported"
    elif rom.ra_id:
        achievements = "linked"
    else:
        achievements = "none"
    if rom.platform_slug not in BIOS_REQUIRED_PLATFORMS:
        bios: Literal["ok", "missing", "not_needed"] = "not_needed"
    else:
        bios = "ok" if firmware_count(rom.platform_id) else "missing"
    summary = launch_summary(rom.id)
    return CompatibilitySchema(
        achievements=achievements,
        bios=bios,
        last_launch=(
            LaunchSchema(
                ok=summary.ok,
                detail=summary.detail,
                at=summary.at,
                failures_since_success=summary.failures_since_success,
            )
            if summary
            else None
        ),
    )


@protected_route(router.get, "/compatibility/launch-failures", [Scope.ROMS_WRITE])
def launch_failures(request: Request) -> list[FailingGameSchema]:
    """Games whose latest streamed launch in the last 30 days failed (admins)."""
    assert_admin(request)
    return [
        FailingGameSchema(**game.__dict__)
        for game in failing_games(get_rom_visibility_filter(request))
    ]
