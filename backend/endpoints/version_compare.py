"""rommking: Game Version Comparison.

Every copy of one game in the library side by side: this ROM, its other
versions on the same platform (regions, revisions, translations: the
`sibling_roms` group) and the same game on other platforms (the "Also on"
match). Each row carries what helps pick one to play: regions and languages
from the file name, revision, size, RetroAchievements set and hash match,
verified dump, rating, how it plays here, and the caller's own main-version
flag and last play.

`suggested_id` names one version and `reasons` say why. It is a nudge built
only from these facts, never a hidden ranking, and it is left empty when
there is only one copy.
"""

from datetime import datetime
from typing import Any, Literal

from fastapi import Request
from pydantic import BaseModel
from sqlalchemy import select

from decorators.auth import protected_route
from endpoints.also_on import cross_platform_copies
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database.base_handler import sync_session
from handler.database.roms_handler import (
    EJS_SUPPORTED_PLATFORMS,
    PARCHMENT_SUPPORTED_PLATFORMS,
    RUFFLE_SUPPORTED_PLATFORMS,
    _streamable_platform_slugs,
)
from models.platform import Platform
from models.rom import Rom, RomUser, SiblingRom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/roms", tags=["roms"])

# A cap so a bad match can't flood the dialog.
MAX_VERSIONS = 40
# The `hasheous_metadata` flags that mean the file matches a known good dump
# (the gallery's Verified filter reads the same list).
VERIFIED_KEYS = (
    "tosec_match",
    "mame_arcade_match",
    "mame_mess_match",
    "nointro_match",
    "redump_match",
    "mame_redump_match",
    "whdload_match",
    "ra_match",
    "fbneo_match",
    "puredos_match",
)
ENGLISH_REGIONS = frozenset(
    {"usa", "world", "europe", "uk", "australia", "canada", "en"}
)

Relation = Literal["this", "version", "platform"]
PlayMode = Literal["browser", "stream"]
Reason = Literal[
    "playable",
    "verified",
    "ra_hash",
    "ra_set",
    "english",
    "newest_revision",
    "rating",
    "main",
]


class VersionRow(BaseModel):
    rom_id: int
    name: str
    file_name: str
    relation: Relation
    platform_id: int
    platform_name: str
    platform_slug: str
    regions: list[str]
    languages: list[str]
    revision: str | None
    version: str | None
    size_bytes: int
    rating: float | None
    """The 0-100 average across metadata providers."""
    ra_id: int | None
    ra_achievements: int | None
    ra_hash_match: bool
    verified: bool
    play: PlayMode | None
    """How the game runs here: in the browser, by streaming, or not at all."""
    is_main: bool
    last_played: datetime | None


class VersionCompareSchema(BaseModel):
    rom_id: int
    versions: list[VersionRow]
    suggested_id: int | None
    reasons: list[Reason]


def _play_mode(slug: str, streamable: set[str]) -> PlayMode | None:
    if (
        slug in EJS_SUPPORTED_PLATFORMS
        or slug in RUFFLE_SUPPORTED_PLATFORMS
        or slug in PARCHMENT_SUPPORTED_PLATFORMS
    ):
        return "browser"
    if slug in streamable:
        return "stream"
    return None


def _verified(rom: Rom) -> bool:
    hasheous: dict[str, Any] = rom.hasheous_metadata or {}
    if any(hasheous.get(key) is True for key in VERIFIED_KEYS):
        return True
    return bool((rom.ra_metadata or {}).get("hash_match") is True)


def _achievements(rom: Rom) -> int | None:
    if rom.ra_id is None:
        return None
    found = (rom.ra_metadata or {}).get("achievements")
    return len(found) if isinstance(found, list) else None


def _is_english(row: VersionRow) -> bool:
    if any(lang.lower() in ("english", "en") for lang in row.languages):
        return True
    return any(region.lower() in ENGLISH_REGIONS for region in row.regions)


def _revision_key(value: str | None) -> tuple[int, str]:
    """Order revisions: none first, then numbers, then letters (Rev A < Rev B)."""
    if not value:
        return (0, "")
    text = value.strip().lower().removeprefix("rev").strip()
    return (2, text.zfill(8)) if text.isdigit() else (1, text)


def suggest(rows: list[VersionRow]) -> tuple[int | None, list[Reason]]:
    """The version to play first, with the facts that chose it.

    Score, in order of weight: it plays here, it is a verified dump, its
    RetroAchievements hash matches (or the game at least has a set), it is in
    English, it is the newest revision on its platform, then rating. The
    user's own main version wins any tie.
    """
    if len(rows) < 2:
        return None, []
    newest: dict[int, tuple[int, str]] = {}
    revisions: dict[int, set[tuple[int, str]]] = {}
    for row in rows:
        key = _revision_key(row.revision)
        revisions.setdefault(row.platform_id, set()).add(key)
        if key > newest.get(row.platform_id, (-1, "")):
            newest[row.platform_id] = key

    def facts(row: VersionRow) -> list[Reason]:
        found: list[Reason] = []
        if row.play:
            found.append("playable")
        if row.verified:
            found.append("verified")
        if row.ra_hash_match:
            found.append("ra_hash")
        elif row.ra_id is not None:
            found.append("ra_set")
        if _is_english(row):
            found.append("english")
        # Only worth saying when the platform's copies differ in revision.
        if (
            len(revisions[row.platform_id]) > 1
            and _revision_key(row.revision) == newest[row.platform_id]
        ):
            found.append("newest_revision")
        return found

    weights = {
        "playable": 40,
        "verified": 20,
        "ra_hash": 16,
        "ra_set": 8,
        "english": 12,
        "newest_revision": 4,
    }

    def score(row: VersionRow) -> tuple[float, bool, bool, int]:
        total = float(sum(weights.get(reason, 0) for reason in facts(row)))
        total += (row.rating or 0) / 25  # at most 4: breaks near ties only
        return (total, row.is_main, row.relation == "this", -row.rom_id)

    best = max(rows, key=score)
    reasons = facts(best)
    if best.rating is not None and best.rating >= 70:
        reasons.append("rating")
    if best.is_main:
        reasons.append("main")
    return best.rom_id, reasons


@protected_route(router.get, "/{id}/versions", [Scope.ROMS_READ], responses=errors(404))
def get_versions(request: Request, id: int) -> VersionCompareSchema:
    """This game's versions and other-platform copies, side by side."""
    with sync_session.begin() as session:
        rom = visible_rom_or_404(request, session.get(Rom, id), id)
        sibling_ids = list(
            session.scalars(
                select(Rom.id)
                .join(SiblingRom, SiblingRom.sibling_rom_id == Rom.id)
                .where(
                    SiblingRom.rom_id == rom.id,
                    Rom.missing_from_fs.is_(False),
                    *get_rom_visibility_filter(request).clauses(),
                )
                .order_by(Rom.id)
            ).all()
        )
        other_ids = [copy[0] for copy in cross_platform_copies(session, request, rom)]
        relation: dict[int, Relation] = {rom.id: "this"}
        for rid in sibling_ids:
            relation.setdefault(rid, "version")
        for rid in other_ids:
            relation.setdefault(rid, "platform")
        ids = list(relation)[:MAX_VERSIONS]

        roms = {
            r.id: r for r in session.scalars(select(Rom).where(Rom.id.in_(ids))).all()
        }
        platforms = {
            p.id: p
            for p in session.scalars(
                select(Platform).where(
                    Platform.id.in_({r.platform_id for r in roms.values()})
                )
            ).all()
        }
        user_rows: dict[int, RomUser] = {}
        if request.user.is_authenticated:
            user_rows = {
                ru.rom_id: ru
                for ru in session.scalars(
                    select(RomUser).where(
                        RomUser.user_id == request.user.id,
                        RomUser.rom_id.in_(ids),
                    )
                ).all()
            }
        streamable = set(_streamable_platform_slugs())

        rows: list[VersionRow] = []
        for rid in ids:
            r = roms.get(rid)
            if r is None:
                continue
            platform = platforms[r.platform_id]
            ru = user_rows.get(rid)
            rows.append(
                VersionRow(
                    rom_id=rid,
                    name=r.name or r.fs_name_no_tags,
                    file_name=r.fs_name,
                    relation=relation[rid],
                    platform_id=platform.id,
                    platform_name=platform.custom_name or platform.name,
                    platform_slug=platform.slug,
                    regions=list(r.regions or []),
                    languages=list(r.languages or []),
                    revision=r.revision or None,
                    version=r.version or None,
                    size_bytes=r.fs_size_bytes or 0,
                    rating=r.generated_average_rating,
                    ra_id=r.ra_id,
                    ra_achievements=_achievements(r),
                    ra_hash_match=(r.ra_metadata or {}).get("hash_match") is True,
                    verified=_verified(r),
                    play=_play_mode(platform.slug, streamable),
                    is_main=bool(ru and ru.is_main_sibling),
                    last_played=ru.last_played if ru else None,
                )
            )

        order = {"this": 0, "version": 1, "platform": 2}
        rows.sort(
            key=lambda row: (
                order[row.relation],
                row.platform_name.lower(),
                row.file_name.lower(),
            )
        )
        suggested_id, reasons = suggest(rows)
        return VersionCompareSchema(
            rom_id=rom.id,
            versions=rows,
            suggested_id=suggested_id,
            reasons=reasons,
        )
