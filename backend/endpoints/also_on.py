"""rommking: "Also on" — the same game in the library on other platforms.

IGDB and MobyGames give one id per game across every platform it came out
on, so a shared id means the same game. ScreenScraper, RetroAchievements and
the rest give each platform's release its own id, so they can't match across
platforms. IGDB also lists some ports as their own game, so a ROM with the
exact same name counts too, unless the two came out more than a few years
apart (a remake, or another game of that name).
"""

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database.base_handler import sync_session
from models.platform import Platform
from models.rom import Rom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/roms", tags=["roms"])

# Most platforms anyone keeps one game on; a cap so a bad match can't flood the page.
MAX_PLATFORMS = 24
# Same-name ROMs released further apart than this are different games.
MAX_NAME_MATCH_GAP_MS = 3 * 366 * 24 * 3600 * 1000


class AlsoOnSchema(BaseModel):
    rom_id: int
    name: str
    platform_id: int
    platform_slug: str
    platform_fs_slug: str
    platform_name: str


def cross_platform_copies(
    session: Session, request: Request, rom: Rom
) -> list[tuple[int, str, int, str, str, str]]:
    """Every visible copy of `rom` on another platform, ordered by platform.

    Rows are (rom id, name, platform id, slug, fs slug, platform name).
    """
    matches = []
    if rom.igdb_id is not None:
        matches.append(Rom.igdb_id == rom.igdb_id)
    if rom.moby_id is not None:
        matches.append(Rom.moby_id == rom.moby_id)
    if rom.name:
        matches.append(Rom.name == rom.name)
    if not matches:
        return []

    query = (
        select(
            Rom.id,
            Rom.name,
            Rom.igdb_id,
            Rom.moby_id,
            Rom.generated_first_release_date,
            Platform.id,
            Platform.slug,
            Platform.fs_slug,
            Platform.custom_name,
            Platform.name,
        )
        .join(Platform, Platform.id == Rom.platform_id)
        .where(
            Rom.platform_id != rom.platform_id,
            Rom.missing_from_fs.is_(False),
            or_(*matches),
            *get_rom_visibility_filter(request).clauses(),
        )
        .order_by(Platform.name, Rom.id)
    )

    copies = []
    released = rom.generated_first_release_date
    for row in session.execute(query).all():
        rom_id, name, igdb_id, moby_id, date, pid, slug, fs_slug, custom, pname = row
        id_match = (igdb_id is not None and igdb_id == rom.igdb_id) or (
            moby_id is not None and moby_id == rom.moby_id
        )
        if (
            not id_match
            and released is not None
            and date is not None
            and abs(date - released) > MAX_NAME_MATCH_GAP_MS
        ):
            continue
        copies.append((rom_id, name or "", pid, slug, fs_slug, custom or pname))
    return copies


@protected_route(router.get, "/{id}/also-on", [Scope.ROMS_READ], responses=errors(404))
def get_also_on(request: Request, id: int) -> list[AlsoOnSchema]:
    """One copy of this game per other platform in the library."""
    with sync_session.begin() as session:
        rom = visible_rom_or_404(request, session.get(Rom, id), id)
        seen: dict[int, AlsoOnSchema] = {}
        for rom_id, name, pid, slug, fs_slug, pname in cross_platform_copies(
            session, request, rom
        ):
            if pid in seen:
                continue
            seen[pid] = AlsoOnSchema(
                rom_id=rom_id,
                name=name,
                platform_id=pid,
                platform_slug=slug,
                platform_fs_slug=fs_slug,
                platform_name=pname,
            )
            if len(seen) >= MAX_PLATFORMS:
                break
        return sorted(seen.values(), key=lambda a: a.platform_name.lower())
