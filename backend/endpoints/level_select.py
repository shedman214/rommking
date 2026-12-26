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

import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import StrEnum
from typing import Any

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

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
MIN_TITLE_LENGTH = 3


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


# A sequel number at the end of a title, before any subtitle: "Gran Turismo 2",
# "Breath of Fire III: ...". Small numbers and II-IX only, so years ("FIFA 99"),
# versions ("Web Browser 2.0") and letters ("Mega Man X") don't count.
_NUMBERED_TITLE = re.compile(
    r"^(?P<base>.+?)\s+(?P<number>[2-9]|1[0-5]|II|III|IV|V|VI|VII|VIII|IX)"
    r"(?:\s*[:\-].*)?$"
)


def _title_series(name: str) -> tuple[str, bool]:
    """The title a numbered game continues, and whether it carries a number."""
    match = _NUMBERED_TITLE.match(name.strip())
    if match:
        return match.group("base").strip(), True
    return name.strip(), False


def _title_linked(a: str, b: str) -> bool:
    """Same title apart from a sequel number: "Jet Moto" and "Jet Moto 2"."""
    base_a, numbered_a = _title_series(a)
    base_b, numbered_b = _title_series(b)
    return base_a.lower() == base_b.lower() and (numbered_a or numbered_b)


_ROMAN = {"II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9}


def _sequel_number(name: str) -> int:
    """The game's place by title: 1 for the first, otherwise its number ("Jet Moto III" is 3)."""
    match = _NUMBERED_TITLE.match(name.strip())
    if not match:
        return 1
    number = match.group("number")
    return _ROMAN.get(number) or int(number)


def _like_prefix(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"{escaped}%"


# IGDB files budget re-release lines and TV brands as collections too; they
# group unrelated games, so they never count as a series.
NOT_A_SERIES = re.compile(
    r"^(superlite\b|simple\b|nickelodeon$|cartoon network$)", re.IGNORECASE
)


def _series_members(session: Session, series: list[str]) -> list[set[int]]:
    """Each of these series' library members, smallest series first.

    A game can sit in a broad series and a narrow one (Sonic the Hedgehog and
    Sonic Adventure); the narrow one is the one a player means by "the next
    game", so the caller takes the first that has another playable game.
    """
    names = [name for name in series if not NOT_A_SERIES.match(name)]
    if not names:
        return []
    by_series: dict[str, set[int]] = {name: set() for name in names}
    for member_id, collections in session.execute(
        select(RomFacets.rom_id, RomFacets.collections).where(
            json_array_contains_any(RomFacets.collections, names)
        )
    ).all():
        for name in collections or []:
            if name in by_series:
                by_series[name].add(member_id)
    return sorted((ids for ids in by_series.values() if ids), key=len)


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
    names: tuple[str, str] = ("", ""),
) -> Relation:
    if other_igdb is not None and other_igdb in this_links:
        return FORWARD[this_links[other_igdb]]
    if this_igdb is not None:
        field = _linked_ids(other_metadata).get(this_igdb)
        if field:
            return BACKWARD[field]
    if this_released and other_released and this_released != other_released:
        return Relation.PREQUEL if other_released < this_released else Relation.SEQUEL
    # No dates to go by: a sequel number in the title still gives the order.
    this_name, other_name = names
    if _title_linked(this_name, other_name):
        this_number, other_number = _sequel_number(this_name), _sequel_number(
            other_name
        )
        if this_number != other_number:
            return Relation.PREQUEL if other_number < this_number else Relation.SEQUEL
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
        series_sets = _series_members(session, series or [])
        member_ids = set().union(*series_sets) if series_sets else set()
        member_filters = []
        if member_ids:
            member_filters.append(Rom.id.in_(member_ids))
        if links:
            member_filters.append(Rom.igdb_id.in_(list(links)))
        # Numbered sequels by title, for games IGDB gave no series (or never
        # matched): a prefix range on the name index, checked exactly below.
        title_base, _ = _title_series(rom.name or "")
        # Original case: LIKE is case-sensitive on PostgreSQL. Very short
        # titles would match half the library, so they're left out.
        if len(title_base) >= MIN_TITLE_LENGTH:
            member_filters.append(Rom.name.like(_like_prefix(title_base), escape="\\"))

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
        # The smallest series with another playable game; the rest are dropped.
        closest = next(
            (ids for ids in series_sets if (ids - {rom.id}) & rows_by_id.keys()),
            set(),
        )
        member_ids = closest
        # The title prefix also catches "Gran Turismo Concept"; keep only the
        # games that are in the series some other way or title-linked.
        rows_by_id = {
            rid: row
            for rid, row in rows_by_id.items()
            if rid in member_ids
            or (row[2] is not None and row[2] in links)
            or _title_linked(rom.name or "", row[1] or "")
        }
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
        if this_released:
            position = sum(
                1 for c in games if c.released and c.released <= this_released
            )
        else:
            # No date for this game: it goes after the ones its title or IGDB
            # places before it (Silent Hill before an undated Silent Hill 2).
            befores = [
                i
                for i, c in enumerate(games)
                if _relation(
                    rom.igdb_id,
                    links,
                    None,
                    c.igdb_id,
                    None,
                    None,
                    (rom.name or "", c.name),
                )
                in (Relation.PREQUEL, Relation.ORIGINAL, Relation.BASE_GAME)
            ]
            position = befores[-1] + 1 if befores else len(games)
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
                    (rom.name or "", c.name),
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


# Copies of one game on several platforms (or IGDB's per-platform entries)
# share a name; Level Select shows the game once and Also on lists the rest.
@dataclass
class _Candidate:
    rom_id: int
    name: str
    igdb_id: int | None
    platform_id: int
    released: int | None
    here: bool


def _merge_same_name(games: list[_Candidate]) -> list[_Candidate]:
    kept: dict[str, int] = {}
    out: list[_Candidate] = []
    for game in games:
        key = game.name.lower()
        if key not in kept:
            kept[key] = len(out)
            out.append(game)
        elif game.here and not out[kept[key]].here:
            out[kept[key]] = game
    return out


def _year(released_ms: int | None) -> int | None:
    if not released_ms:
        return None
    return datetime.fromtimestamp(released_ms / 1000, tz=timezone.utc).year
