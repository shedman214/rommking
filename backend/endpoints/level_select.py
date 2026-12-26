"""rommking: "Level Select" — the other games of this game's series.

IGDB groups a series (Bloody Roar, Bloody Roar 2, Bloody Roar: Primal Fury)
into a collection. This lists the library's other games in the same
collection, oldest first, so a player can jump to any entry: a sequel, a
prequel or a spin-off. Each game appears once, preferring the copy on the
current platform, and copies of this same game are left out (Also on covers
those).
"""

from datetime import datetime, timezone

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import select

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database.base_handler import sync_session
from models.platform import Platform
from models.rom import Rom, RomFacets
from utils.rommking_responses import errors
from utils.router import APIRouter
from utils.sql_dialect import json_array_contains_any

router = APIRouter(prefix="/roms", tags=["roms"])

# A long-running series can hold dozens of games; enough to browse, not flood.
MAX_GAMES = 24


class LevelSelectSchema(BaseModel):
    rom_id: int
    name: str
    platform_name: str
    release_year: int | None


def _game_key(name: str, igdb_id: int | None) -> str:
    return f"igdb:{igdb_id}" if igdb_id is not None else f"name:{name.lower()}"


@protected_route(
    router.get, "/{id}/level-select", [Scope.ROMS_READ], responses=errors(404)
)
def get_level_select(request: Request, id: int) -> list[LevelSelectSchema]:
    """The library's other games in this game's series, oldest first."""
    with sync_session.begin() as session:
        rom = visible_rom_or_404(request, session.get(Rom, id), id)
        series = session.scalar(
            select(RomFacets.collections).where(RomFacets.rom_id == rom.id)
        )
        if not series:
            return []

        query = (
            select(
                Rom.id,
                Rom.name,
                Rom.igdb_id,
                Rom.platform_id,
                Rom.generated_first_release_date,
            )
            # No join to platforms: it makes MariaDB scan every rom instead.
            .where(
                # A subquery, for the same reason.
                Rom.id.in_(
                    select(RomFacets.rom_id).where(
                        json_array_contains_any(RomFacets.collections, list(series))
                    )
                ),
                Rom.id != rom.id,
                Rom.missing_from_fs.is_(False),
                *get_rom_visibility_filter(request).clauses(),
            )
        )

        rows = session.execute(query).all()
        platform_names = {
            pid: custom or pname
            for pid, custom, pname in session.execute(
                select(Platform.id, Platform.custom_name, Platform.name).where(
                    Platform.id.in_({row[3] for row in rows})
                )
            ).all()
        }

        this_game = _game_key(rom.name or "", rom.igdb_id)
        picked: dict[str, tuple[bool, LevelSelectSchema, int]] = {}
        for rid, name, igdb_id, pid, released in rows:
            key = _game_key(name or "", igdb_id)
            if key == this_game or (name and name == rom.name):
                continue
            here = pid == rom.platform_id
            entry = LevelSelectSchema(
                rom_id=rid,
                name=name or "",
                platform_name=platform_names.get(pid, ""),
                release_year=_year(released),
            )
            current = picked.get(key)
            # The copy on this platform wins, then the lowest id.
            if current is None or (here and not current[0]):
                picked[key] = (here, entry, released or 0)

    ordered = sorted(
        picked.values(),
        key=lambda p: (p[2] == 0, p[2], p[1].name.lower()),
    )
    return [entry for _, entry, _ in ordered][:MAX_GAMES]


def _year(released_ms: int | None) -> int | None:
    if not released_ms:
        return None
    return datetime.fromtimestamp(released_ms / 1000, tz=timezone.utc).year
