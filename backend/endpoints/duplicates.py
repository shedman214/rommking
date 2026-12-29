"""Exact duplicate ROMs: find them, and fold a copy into the one being kept."""

from typing import Annotated

from fastapi import Body, HTTPException, Request, status
from pydantic import BaseModel

from decorators.auth import protected_route
from endpoints.responses import BulkOperationResponse
from endpoints.roms import delete_roms
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database import db_rom_handler
from handler.database.duplicates_handler import DBDuplicatesHandler
from logger.formatter import highlight as hl
from logger.logger import log
from utils.rommking_responses import errors
from utils.router import APIRouter, RomIdPath

router = APIRouter(tags=["duplicates"])
duplicates = DBDuplicatesHandler()


class ExactDuplicate(BaseModel):
    rom_id: int
    fs_name: str
    match: str
    """How the files match: `sha1`, `md5` or `crc+size`."""
    ra_id: int | None = None
    """The copy's RetroAchievements game, when it's linked."""


class MergeResult(BaseModel):
    moved: dict[str, int]
    """What was moved onto the kept copy, by kind."""
    deleted: BulkOperationResponse


@protected_route(
    router.get, "/roms/{id}/exact-duplicates", [Scope.ROMS_READ], responses=errors(404)
)
def get_exact_duplicates(request: Request, id: RomIdPath) -> list[ExactDuplicate]:
    """Other ROMs on the same platform whose file is byte-identical to this one."""
    visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    out = []
    for d in duplicates.exact_duplicates(id, get_rom_visibility_filter(request)):
        other = db_rom_handler.get_rom(d.rom_id)
        out.append(
            ExactDuplicate(
                rom_id=d.rom_id,
                fs_name=d.fs_name,
                match=d.match,
                ra_id=other.ra_id if other else None,
            )
        )
    return out


@protected_route(router.get, "/duplicates/exact", [Scope.ROMS_READ])
def get_duplicate_groups(request: Request) -> list[list[int]]:
    """Every set of byte-identical ROMs in the library, as lists of ROM ids."""
    return duplicates.duplicate_groups(get_rom_visibility_filter(request))


@protected_route(
    router.post,
    "/roms/{id}/merge-into/{target_id}",
    [Scope.ROMS_WRITE],
    responses={
        **errors(400, 404),
        status.HTTP_409_CONFLICT: {
            "description": "The two ROMs are not exact duplicates of each other."
        },
    },
)
async def merge_duplicate(
    request: Request,
    id: RomIdPath,
    target_id: int,
    delete_file: Annotated[
        bool,
        Body(
            embed=True,
            description="Also delete the duplicate's file from disk. Off by default: only the library entry goes.",
        ),
    ] = False,
) -> MergeResult:
    """Move a duplicate's saves, states, notes and play data onto `target_id`, then remove the duplicate.

    Only byte-identical copies on the same platform can be merged, so nothing
    a user made is ever attached to a different game.
    """
    # Look the game up first: a hidden game must answer 404 like a missing one.
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    if id == target_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "A ROM can't be merged into itself"
        )
    target = visible_rom_or_404(request, db_rom_handler.get_rom(target_id), target_id)
    if rom.platform_id != target.platform_id or target_id not in {
        d.rom_id
        for d in duplicates.exact_duplicates(id, get_rom_visibility_filter(request))
    }:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only exact duplicates (same platform and same file hash) can be merged",
        )

    moved = duplicates.move_user_data(id, target_id)
    # rommking: the files are byte-identical, so the duplicate's
    # RetroAchievements link is valid for the copy being kept. Carry it over
    # so achievements keep working whichever copy the user keeps.
    if rom.ra_id and not target.ra_id:
        db_rom_handler.update_rom(
            target_id, {"ra_id": rom.ra_id, "ra_metadata": rom.ra_metadata or {}}
        )
        log.info(
            f"Carried RetroAchievements id {rom.ra_id} over to {hl(target.fs_name)}"
        )
    log.info(f"Merged duplicate {hl(rom.fs_name)} into {hl(target.fs_name)}: {moved}")
    deleted = await delete_roms(
        request, roms=[id], delete_from_fs=[id] if delete_file else []
    )
    return MergeResult(moved=vars(moved), deleted=deleted)
