"""rommking: "Level Select" — the other games of this game's series.

IGDB groups a series (Bloody Roar, Bloody Roar 2, Bloody Roar: Primal Fury)
into a collection. This lists the library's games in the same collection,
oldest first, with this game in its place, so a player can jump to any entry
and see how it relates: a prequel or sequel by release order, or the closer
link IGDB records (a remake, remaster, port, enhanced version, expansion or
DLC, and the original or base game the other way round). Games this one
links to that way are listed even when they sit outside the collection.
Release order is not story order: a "prequel" here came out earlier. Each game
appears once, preferring the copy on the current platform, and other copies
of this same game are left out (Also on covers those).
"""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import StrEnum
from typing import Any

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


class Relation(StrEnum):
    THIS_GAME = "this_game"
    PREQUEL = "prequel"
    SEQUEL = "sequel"
    SERIES = "series"
    REMAKE = "remake"
    REMASTER = "remaster"
    PORT = "port"
    ENHANCED = "enhanced"
    EXPANSION = "expansion"
    DLC = "dlc"
    ORIGINAL = "original"
    BASE_GAME = "base_game"


# IGDB lists on a game, and what a game found in one is to that game.
FORWARD: dict[str, Relation] = {
    "remakes": Relation.REMAKE,
    "remasters": Relation.REMASTER,
    "ports": Relation.PORT,
    "expanded_games": Relation.ENHANCED,
    "expansions": Relation.EXPANSION,
    "dlcs": Relation.DLC,
}
# Seen from the other side: the game those lists hang off.
BACKWARD: dict[str, Relation] = {
    "remakes": Relation.ORIGINAL,
    "remasters": Relation.ORIGINAL,
    "ports": Relation.ORIGINAL,
    "expanded_games": Relation.ORIGINAL,
    "expansions": Relation.BASE_GAME,
    "dlcs": Relation.BASE_GAME,
}


class LevelSelectSchema(BaseModel):
    rom_id: int
    name: str
    platform_name: str
    release_year: int | None
    relation: Relation
    """How this game relates to the one being viewed."""


def _game_key(name: str, igdb_id: int | None) -> str:
    return f"igdb:{igdb_id}" if igdb_id is not None else f"name:{name.lower()}"


def _linked_ids(metadata: Mapping[str, Any] | None) -> dict[int, str]:
    """IGDB ids in a game's relation lists, each with the list it came from."""
    out: dict[int, str] = {}
    for field in FORWARD:
        for item in (metadata or {}).get(field) or []:
            if isinstance(item, Mapping) and isinstance(item.get("id"), int):
                out.setdefault(item["id"], field)
    return out


def _relation(
    this_igdb: int | None,
    this_links: dict[int, str],
    this_released: int | None,
    other_igdb: int | None,
    other_metadata: Mapping[str, Any] | None,
    other_released: int | None,
) -> Relation:
    if other_igdb is not None and other_igdb in this_links:
        return FORWARD[this_links[other_igdb]]
    if this_igdb is not None:
        field = _linked_ids(other_metadata).get(this_igdb)
        if field:
            return BACKWARD[field]
    if this_released and other_released and this_released != other_released:
        return Relation.PREQUEL if other_released < this_released else Relation.SEQUEL
    return Relation.SERIES


@protected_route(
    router.get, "/{id}/level-select", [Scope.ROMS_READ], responses=errors(404)
)
def get_level_select(request: Request, id: int) -> list[LevelSelectSchema]:
    """This game's series in the library, oldest first, with this game in place.

    Empty when the library holds no other game of the series.
    """
    with sync_session.begin() as session:
        rom = visible_rom_or_404(request, session.get(Rom, id), id)
        series = session.scalar(
            select(RomFacets.collections).where(RomFacets.rom_id == rom.id)
        )
        links = _linked_ids(rom.igdb_metadata)
        # The series ids come from the narrow facets table first, then the roms
        # are read by primary key: MariaDB answers a subquery or an OR here by
        # walking the wide roms table, which takes seconds.
        member_ids: set[int] = set()
        if series:
            member_ids.update(
                session.scalars(
                    select(RomFacets.rom_id).where(
                        json_array_contains_any(RomFacets.collections, list(series))
                    )
                ).all()
            )
        member_filters = []
        if member_ids:
            member_filters.append(Rom.id.in_(member_ids))
        if links:
            member_filters.append(Rom.igdb_id.in_(list(links)))
        if not member_filters:
            return []

        rows_by_id: dict[int, Any] = {}
        for member_filter in member_filters:
            query = select(
                Rom.id,
                Rom.name,
                Rom.igdb_id,
                Rom.platform_id,
                Rom.generated_first_release_date,
            ).where(
                member_filter,
                Rom.id != rom.id,
                Rom.missing_from_fs.is_(False),
                *get_rom_visibility_filter(request).clauses(),
            )
            for row in session.execute(query).all():
                rows_by_id[row[0]] = row
        rows = list(rows_by_id.values())
        platform_ids = {row[3] for row in rows} | {rom.platform_id}
        platform_names = {
            pid: custom or pname
            for pid, custom, pname in session.execute(
                select(Platform.id, Platform.custom_name, Platform.name).where(
                    Platform.id.in_(platform_ids)
                )
            ).all()
        }

        this_game = _game_key(rom.name or "", rom.igdb_id)
        this_released = rom.generated_first_release_date
        # One candidate per game: the copy on this platform wins, then the first.
        picked: dict[str, _Candidate] = {}
        for rid, name, igdb_id, pid, released in rows:
            key = _game_key(name or "", igdb_id)
            if key == this_game or (name and name == rom.name):
                continue
            candidate = _Candidate(
                rid, name or "", igdb_id, pid, released, pid == rom.platform_id
            )
            current = picked.get(key)
            if current is None or (candidate.here and not current.here):
                picked[key] = candidate
        games = _merge_same_name(
            sorted(picked.values(), key=lambda c: (not c.released, c.released or 0))
        )
        if not games:
            return []

        # A long series shows the games nearest this one, with it in its place.
        position = (
            sum(1 for c in games if c.released and c.released <= this_released)
            if this_released
            else len(games)
        )
        start = max(0, min(position - MAX_GAMES // 2, len(games) - MAX_GAMES))
        shown = games[start : start + MAX_GAMES]
        position -= start

        # Only the shown games' relation lists are read: the blobs are large.
        metadata: dict[int, Any] = {}
        if rom.igdb_id is not None:
            metadata = dict(
                session.execute(
                    select(Rom.id, Rom.igdb_metadata).where(
                        Rom.id.in_([c.rom_id for c in shown if c.igdb_id])
                    )
                ).all()
            )

        entries = [
            LevelSelectSchema(
                rom_id=c.rom_id,
                name=c.name,
                platform_name=platform_names.get(c.platform_id, ""),
                release_year=_year(c.released),
                relation=_relation(
                    rom.igdb_id,
                    links,
                    this_released,
                    c.igdb_id,
                    metadata.get(c.rom_id),
                    c.released,
                ),
            )
            for c in shown
        ]
        this_entry = LevelSelectSchema(
            rom_id=rom.id,
            name=rom.name or "",
            platform_name=platform_names.get(rom.platform_id, ""),
            release_year=_year(this_released),
            relation=Relation.THIS_GAME,
        )
    return [*entries[:position], this_entry, *entries[position:]]


# IGDB sometimes holds one game twice (a per-platform entry); the same name
# released this close together is treated as one game.
SAME_GAME_GAP_MS = 3 * 365 * 24 * 60 * 60 * 1000


@dataclass
class _Candidate:
    rom_id: int
    name: str
    igdb_id: int | None
    platform_id: int
    released: int | None
    here: bool


def _merge_same_name(games: list[_Candidate]) -> list[_Candidate]:
    kept: list[_Candidate] = []
    for game in games:
        twin = next(
            (
                k
                for k in kept
                if k.name.lower() == game.name.lower()
                and (
                    not k.released
                    or not game.released
                    or abs(k.released - game.released) <= SAME_GAME_GAP_MS
                )
            ),
            None,
        )
        if twin is None:
            kept.append(game)
        elif game.here and not twin.here:
            kept[kept.index(twin)] = game
    return kept


def _year(released_ms: int | None) -> int | None:
    if not released_ms:
        return None
    return datetime.fromtimestamp(released_ms / 1000, tz=timezone.utc).year
