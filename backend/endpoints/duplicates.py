"""Exact duplicate ROMs: find them, and fold a copy into the one being kept."""

from typing import Annotated

from fastapi import Body, HTTPException, Request, status
from pydantic import BaseModel

from decorators.auth import protected_route
from endpoints.responses import BulkOperationResponse
from endpoints.roms import delete_roms
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import db_rom_handler
from handler.database.duplicates_handler import DBDuplicatesHandler
from logger.formatter import highlight as hl
from logger.logger import log
from utils.router import APIRouter, RomIdPath

router = APIRouter(tags=["duplicates"])
duplicates = DBDuplicatesHandler()


class ExactDuplicate(BaseModel):
    rom_id: int
    fs_name: str
    match: str
    """How the files match: `sha1`, `md5` or `crc+size`."""


class MergeResult(BaseModel):
    moved: dict[str, int]
    """What was moved onto the kept copy, by kind."""
    deleted: BulkOperationResponse


@protected_route(
    router.get, "/roms/{id}/exact-duplicates", [Scope.ROMS_READ]
)
def get_exact_duplicates(request: Request, id: RomIdPath) -> list[ExactDuplicate]:
    """Other ROMs on the same platform whose file is byte-identical to this one."""
    visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    return [
        ExactDuplicate(rom_id=d.rom_id, fs_name=d.fs_name, match=d.match)
        for d in duplicates.exact_duplicates(id)
    ]


@protected_route(router.get, "/duplicates/exact", [Scope.ROMS_READ])
def get_duplicate_groups(request: Request) -> list[list[int]]:
    """Every set of byte-identical ROMs in the library, as lists of ROM ids."""
    return duplicates.duplicate_groups()


@protected_route(
    router.post,
    "/roms/{id}/merge-into/{target_id}",
    [Scope.ROMS_WRITE],
    responses={
        status.HTTP_409_CONFLICT: {
            "description": "The two ROMs are not exact duplicates of each other."
        }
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
    if id == target_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A ROM can't be merged into itself")
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    target = visible_rom_or_404(request, db_rom_handler.get_rom(target_id), target_id)
    if rom.platform_id != target.platform_id or target_id not in {
        d.rom_id for d in duplicates.exact_duplicates(id)
    }:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only exact duplicates (same platform and same file hash) can be merged",
        )

    moved = duplicates.move_user_data(id, target_id)
    log.info(
        f"Merged duplicate {hl(rom.fs_name)} into {hl(target.fs_name)}: {moved}"
    )
    deleted = await delete_roms(
        request, roms=[id], delete_from_fs=[id] if delete_file else []
    )
    return MergeResult(moved=vars(moved), deleted=deleted)
