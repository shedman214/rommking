import asyncio
from typing import Annotated

from fastapi import HTTPException
from fastapi import Path as PathVar
from fastapi import Request, Response, status

from decorators.auth import protected_route
from endpoints.responses.cheat_code import (
    CheatCodePayload,
    CheatCodeSchema,
    CheatSharingPayload,
    CheatSharingSchema,
    SharedCheatCodeSchema,
)
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.database import db_rom_handler
from handler.database.cheat_codes_handler import db_cheat_codes_handler
from models.cheat_code import CHEAT_CODES_PER_ROM
from utils.router import APIRouter, RomIdPath

router = APIRouter(prefix="/roms", tags=["roms"])

NOT_FOUND = "Cheat code not found"
CodeId = Annotated[int, PathVar(ge=1, description="Cheat code ID.")]


async def _visible(request: Request, rom_id: int) -> None:
    rom = await asyncio.to_thread(db_rom_handler.get_rom_visibility, rom_id)
    visible_rom_or_404(request, rom, rom_id)


# Registered before the /{id}/ routes so "cheat-codes" is never read as an ID.
@protected_route(router.put, "/cheat-codes/sharing", [Scope.ROMS_USER_WRITE])
async def set_cheat_sharing(
    request: Request, payload: CheatSharingPayload
) -> CheatSharingSchema:
    """Share or unshare all of the caller's cheat codes, on every game."""
    updated = await asyncio.to_thread(
        db_cheat_codes_handler.set_all_sharing, request.user.id, payload.is_public
    )
    return CheatSharingSchema(updated=updated)


@protected_route(
    router.get,
    "/{id}/cheat-codes",
    [Scope.ROMS_READ],
    responses={404: {"description": "No visible ROM has this ID."}},
)
async def list_cheat_codes(
    request: Request, id: RomIdPath, response: Response
) -> list[CheatCodeSchema]:
    """List the caller's private cheat references for a game."""
    await _visible(request, id)
    response.headers["Cache-Control"] = "no-store"
    codes = await asyncio.to_thread(
        db_cheat_codes_handler.list_codes,
        request.user.id,
        id,
        get_rom_visibility_filter(request),
    )
    return [CheatCodeSchema.from_code(code) for code in codes]


@protected_route(
    router.get,
    "/{id}/cheat-codes/shared",
    [Scope.ROMS_READ],
    responses={404: {"description": "No visible ROM has this ID."}},
)
async def list_shared_cheat_codes(
    request: Request, id: RomIdPath, response: Response
) -> list[SharedCheatCodeSchema]:
    """List cheats other users chose to share for a game."""
    await _visible(request, id)
    response.headers["Cache-Control"] = "no-store"
    rows = await asyncio.to_thread(
        db_cheat_codes_handler.list_shared_codes,
        request.user.id,
        id,
        get_rom_visibility_filter(request),
    )
    return [SharedCheatCodeSchema.from_row(code, owner) for code, owner in rows]


@protected_route(
    router.post,
    "/{id}/cheat-codes",
    [Scope.ROMS_USER_WRITE],
    responses={
        404: {"description": "No visible ROM has this ID."},
        409: {"description": "The caller's code limit for the game has been reached."},
    },
)
async def create_cheat_code(
    request: Request, id: RomIdPath, payload: CheatCodePayload
) -> CheatCodeSchema:
    """Save a plain-text private cheat reference."""
    await _visible(request, id)
    code = await asyncio.to_thread(
        db_cheat_codes_handler.create_code,
        request.user.id,
        id,
        **payload.values(),
    )
    if code is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"At most {CHEAT_CODES_PER_ROM} cheat codes per game",
        )
    return CheatCodeSchema.from_code(code)


@protected_route(
    router.put,
    "/{id}/cheat-codes/{code_id}",
    [Scope.ROMS_USER_WRITE],
    responses={404: {"description": "No visible ROM or owned code matches."}},
)
async def update_cheat_code(
    request: Request, id: RomIdPath, code_id: CodeId, payload: CheatCodePayload
) -> CheatCodeSchema:
    """Replace a private cheat reference owned by the caller."""
    await _visible(request, id)
    code = await asyncio.to_thread(
        db_cheat_codes_handler.update_code,
        request.user.id,
        id,
        code_id,
        get_rom_visibility_filter(request),
        **payload.values(),
    )
    if code is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    return CheatCodeSchema.from_code(code)


@protected_route(
    router.delete,
    "/{id}/cheat-codes/{code_id}",
    [Scope.ROMS_USER_WRITE],
    responses={404: {"description": "No visible ROM or owned code matches."}},
)
async def delete_cheat_code(request: Request, id: RomIdPath, code_id: CodeId) -> None:
    """Remove only the caller's private cheat reference."""
    await _visible(request, id)
    removed = await asyncio.to_thread(
        db_cheat_codes_handler.delete_code,
        request.user.id,
        id,
        code_id,
        get_rom_visibility_filter(request),
    )
    if not removed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
