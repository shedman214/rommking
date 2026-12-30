import asyncio
from typing import Annotated

from fastapi import HTTPException
from fastapi import Path as PathVar
from fastapi import Request, Response, status

from decorators.auth import protected_route
from endpoints.responses.cheat_catalog import (
    CheatCatalogEntrySchema,
    CheatCatalogFileSchema,
    CheatCatalogImportPayload,
    CheatCatalogImportResult,
    CheatCatalogPayload,
    CheatCatalogReview,
    CheatCatalogSchema,
)
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database import db_rom_handler
from handler.database.cheat_catalog_handler import (
    CheatImportValues,
    db_cheat_catalog_handler,
)
from models.cheat_catalog import CheatCatalogEntry
from models.rom import RomVisibility
from models.user import Role
from utils.router import APIRouter, RomIdPath

router = APIRouter(prefix="/roms", tags=["roms"])
EntryId = Annotated[int, PathVar(ge=1)]


async def _visible(request: Request, rom_id: int) -> RomVisibility:
    rom = await asyncio.to_thread(db_rom_handler.get_rom_visibility, rom_id)
    return visible_rom_or_404(request, rom, rom_id)


def _schema(entry: CheatCatalogEntry) -> CheatCatalogEntrySchema:
    return CheatCatalogEntrySchema(
        id=entry.id,
        file_sha1=entry.file_sha1,
        title=entry.title,
        code=entry.code,
        category=entry.category,
        format=entry.format,
        source=entry.source,
        status=entry.status,
    )


@protected_route(
    router.get,
    "/{id}/cheat-catalog",
    [Scope.ROMS_READ],
    responses={404: {"description": "No visible ROM has this ID."}},
)
async def list_cheat_catalog(
    request: Request, id: RomIdPath, response: Response
) -> CheatCatalogSchema:
    """List matching approved references and permitted review records."""
    rom = await _visible(request, id)
    response.headers["Cache-Control"] = "no-store"
    files, entries = await asyncio.to_thread(
        db_cheat_catalog_handler.list_entries,
        id,
        rom.platform_id,
        request.user.id,
        request.user.role == Role.ADMIN,
        get_rom_visibility_filter(request),
    )
    return CheatCatalogSchema(
        files=[
            CheatCatalogFileSchema(
                id=file.id,
                file_name=file.file_name,
                file_sha1=file.sha1_hash.lower(),
            )
            for file in files
            if file.sha1_hash
        ],
        entries=[_schema(entry) for entry in entries],
    )


@protected_route(
    router.post,
    "/{id}/cheat-catalog",
    [Scope.ROMS_USER_WRITE],
    responses={
        404: {"description": "No visible ROM has this ID."},
        409: {"description": "No matching hashed game file, or the catalog is full."},
    },
)
async def submit_cheat_catalog(
    request: Request, id: RomIdPath, payload: CheatCatalogPayload
) -> CheatCatalogEntrySchema:
    """Submit an attributed, exact-file reference for administrator review."""
    rom = await _visible(request, id)
    entry = await asyncio.to_thread(
        db_cheat_catalog_handler.submit,
        id,
        rom.platform_id,
        request.user.id,
        payload.file_id,
        payload.file_sha1,
        payload.title,
        payload.code,
        payload.category,
        payload.format,
        payload.source,
        get_rom_visibility_filter(request),
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No matching hashed game file or catalog capacity reached",
        )
    return _schema(entry)


@protected_route(
    router.put,
    "/{id}/cheat-catalog/{entry_id}/review",
    [Scope.ROMS_USER_WRITE],
    responses={404: {"description": "No visible ROM or catalog entry matches."}},
)
async def review_cheat_catalog(
    request: Request, id: RomIdPath, entry_id: EntryId, payload: CheatCatalogReview
) -> CheatCatalogEntrySchema:
    """Approve or revoke a shared reference as an administrator only."""
    rom = await _visible(request, id)
    if request.user.role != Role.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin only")
    entry = await asyncio.to_thread(
        db_cheat_catalog_handler.review,
        id,
        rom.platform_id,
        entry_id,
        payload.status,
        get_rom_visibility_filter(request),
    )
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Catalog entry not found"
        )
    return _schema(entry)


@protected_route(
    router.post,
    "/{id}/cheat-catalog/import",
    [Scope.ROMS_USER_WRITE],
    responses={
        404: {"description": "No visible ROM has this ID."},
        409: {"description": "No matching hashed game file, or the catalog is full."},
    },
)
async def import_cheat_catalog(
    request: Request, id: RomIdPath, payload: CheatCatalogImportPayload
) -> CheatCatalogImportResult:
    """Queue attributed, licensed references for review without applying them."""
    rom = await _visible(request, id)
    if request.user.role != Role.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin only")
    result = await asyncio.to_thread(
        db_cheat_catalog_handler.import_batch,
        id,
        rom.platform_id,
        request.user.id,
        payload.file_id,
        payload.file_sha1,
        f"{payload.license}: {payload.source}",
        [
            CheatImportValues(
                title=item.title,
                code=item.code,
                category=item.category,
                format=item.format,
            )
            for item in payload.entries
        ],
        get_rom_visibility_filter(request),
    )
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No matching hashed game file or catalog capacity reached",
        )
    return CheatCatalogImportResult(imported=result[0], skipped=result[1])
