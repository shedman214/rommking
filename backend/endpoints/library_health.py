"""rommking: Library health — what's missing or broken in the library, with fixes.

Counts and short lists of games with no metadata match, no cover, no
description, no page logo/background, and files missing from disk, plus a
"fetch art" fix that reuses the scan's SteamGridDB page-art fetcher.
"""

import asyncio
from collections.abc import Sequence
from typing import Any

from fastapi import Request
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from config import FRONTEND_RESOURCES_PATH
from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.constants import Scope
from handler.auth.dependencies import (
    assert_admin,
    get_permissions,
    get_rom_visibility_filter,
    visible_rom_or_404,
)
from handler.auth.rom_visibility import RomVisibilityFilter
from handler.database import db_rom_handler
from handler.media.sgdb_page_art import fetch_page_art, find_sgdb_id, has_page_art
from logger.logger import log
from models.platform import Platform
from models.rom import Rom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(tags=["library health"])

LIST_MAX = 60
_bulk_task: asyncio.Task[None] | None = None
_bulk_state: dict[str, Any] = {"running": False, "done": 0, "total": 0, "saved": 0}


def _row(rom: Rom, platform: Platform) -> dict[str, Any]:
    return {
        "id": rom.id,
        "name": rom.name or rom.fs_name_no_ext,
        "fs_name": rom.fs_name,
        "platform": platform.custom_name or platform.name,
        "cover": (
            f"{FRONTEND_RESOURCES_PATH}/{rom.path_cover_s}"
            if rom.path_cover_s
            else None
        ),
    }


def _bucket(rows: Sequence[Any]) -> dict[str, Any]:
    return {"count": len(rows), "items": [_row(r, p) for r, p in rows[:LIST_MAX]]}


@begin_session
def _health(
    visibility: RomVisibilityFilter, session: Session = INJECTED_SESSION
) -> dict[str, Any]:
    base = (
        select(Rom, Platform)
        .join(Platform, Platform.id == Rom.platform_id)
        .where(Rom.missing_from_fs.is_(False), *visibility.clauses())
        .order_by(Rom.name, Rom.id)
    )
    unmatched = session.execute(
        base.where(
            and_(
                Rom.igdb_id.is_(None),
                Rom.moby_id.is_(None),
                Rom.ss_id.is_(None),
                Rom.ra_id.is_(None),
                Rom.launchbox_id.is_(None),
                Rom.sgdb_id.is_(None),
            )
        )
    ).all()
    no_cover = session.execute(
        base.where(
            and_(
                or_(Rom.path_cover_s.is_(None), Rom.path_cover_s == ""),
                or_(Rom.url_cover.is_(None), Rom.url_cover == ""),
            )
        )
    ).all()
    no_summary = session.execute(
        base.where(or_(Rom.summary.is_(None), Rom.summary == ""))
    ).all()
    everything = session.execute(base).all()
    missing_metadata = {
        f"no_{field}": _bucket(
            [
                (rom, platform)
                for rom, platform in everything
                if not any(
                    isinstance(value, str) and value.strip()
                    for value in (getattr(rom.metadatum, field, None) or [])
                )
            ]
        )
        for field in (
            "genres",
            "age_ratings",
            "game_modes",
            "developers",
            "publishers",
            "franchises",
        )
    }
    no_art = [
        (r, p) for r, p in everything if not all(has_page_art(r.platform_id, r.id))
    ]
    # These are stored ROM-level metadata diagnostics, not live hash verification.
    ra_hash_unlinked = [
        (r, p)
        for r, p in everything
        if r.has_file_on_disk and r.ra_hash and not r.ra_id
    ]
    ra_link_no_hash = [
        (r, p)
        for r, p in everything
        if r.has_file_on_disk and r.ra_id and not r.ra_hash
    ]
    # A stored false or absent flag can also mean the previous check was unavailable.
    ra_hash_unconfirmed = [
        (r, p)
        for r, p in everything
        if r.has_file_on_disk
        and r.ra_id
        and r.ra_hash
        and (r.ra_metadata or {}).get("hash_match") is not True
    ]
    ra_hash_confirmed = sum(
        1
        for r, _ in everything
        if r.has_file_on_disk
        and r.ra_id
        and r.ra_hash
        and (r.ra_metadata or {}).get("hash_match") is True
    )
    missing_files = session.scalar(
        select(func.count())
        .select_from(Rom)
        .where(Rom.missing_from_fs.is_(True), *visibility.clauses())
    )
    return {
        "total": len(everything),
        "unmatched": _bucket(unmatched),
        "no_cover": _bucket(no_cover),
        "no_summary": _bucket(no_summary),
        "no_page_art": _bucket(no_art),
        **missing_metadata,
        "ra_hash_unlinked": _bucket(ra_hash_unlinked),
        "ra_link_no_hash": _bucket(ra_link_no_hash),
        "ra_hash_unconfirmed": _bucket(ra_hash_unconfirmed),
        "ra_hash_confirmed": ra_hash_confirmed,
        "missing_from_disk": missing_files or 0,
        "bulk": dict(_bulk_state),
    }


@protected_route(router.get, "/library-health", [Scope.ROMS_WRITE])
def library_health(request: Request) -> dict[str, Any]:
    """What's missing in the library: unmatched games, covers, descriptions, page art, files."""
    health = _health(get_rom_visibility_filter(request))
    if not get_permissions(request).is_admin:
        health["bulk"] = {"running": False, "done": 0, "total": 0, "saved": 0}
    return health


async def _fix_art(rom: Rom) -> dict[str, bool]:
    sgdb_id = rom.sgdb_id
    if not sgdb_id:
        sgdb_id = await find_sgdb_id(rom.name)
        if sgdb_id:
            db_rom_handler.update_rom(rom.id, {"sgdb_id": sgdb_id})
    saved = await fetch_page_art(rom.platform_id, rom.id, sgdb_id)
    return {**saved, "matched": bool(sgdb_id)}


@protected_route(
    router.post, "/roms/{id}/fetch-page-art", [Scope.ROMS_WRITE], responses=errors(404)
)
async def fetch_rom_page_art(request: Request, id: int) -> dict[str, bool]:
    """Fetch a game's missing logo and background from SteamGridDB now."""
    # Hidden games answer like missing ones (visible_rom_or_404).
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    return await _fix_art(rom)


async def _bulk(ids: list[int]) -> None:
    _bulk_state.update(running=True, done=0, total=len(ids), saved=0)
    try:
        for rid in ids:
            rom = db_rom_handler.get_rom(rid)
            if rom is not None:
                res = await _fix_art(rom)
                if res["logo"] or res["background"]:
                    _bulk_state["saved"] += 1
            _bulk_state["done"] += 1
            await asyncio.sleep(0.3)
    except Exception as exc:
        log.warning(f"Library health art fetch stopped: {exc}")
    finally:
        _bulk_state["running"] = False


@protected_route(router.post, "/library-health/fetch-page-art", [Scope.ROMS_WRITE])
async def fetch_all_page_art(request: Request) -> dict[str, Any]:
    """Fetch missing logos/backgrounds for every game that lacks them (in the background)."""
    assert_admin(request)
    global _bulk_task
    if _bulk_state["running"]:
        return dict(_bulk_state)
    ids = _all_missing_art_ids()
    _bulk_state.update(running=True, done=0, total=len(ids), saved=0)
    _bulk_task = asyncio.create_task(_bulk(ids))
    await asyncio.sleep(0)
    return dict(_bulk_state)


@begin_session
def _all_missing_art_ids(session: Session = INJECTED_SESSION) -> list[int]:
    rows = session.execute(
        select(Rom.id, Rom.platform_id).where(Rom.missing_from_fs.is_(False))
    ).all()
    return [rid for rid, pid in rows if not all(has_page_art(pid, rid))]
