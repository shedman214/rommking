import asyncio
from typing import Annotated

from fastapi import HTTPException
from fastapi import Path as PathVar
from fastapi import Request, Response, status

from decorators.auth import protected_route
from endpoints.responses.cheat_code import (
    CheatCodePayload,
    CheatCodeSchema,
    CheatPagePayload,
    CheatPageSchema,
    CheatSharingPayload,
    CheatSharingSchema,
    LibretroCheatsSchema,
    SharedCheatCodeSchema,
)
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.cheat_sources import (
    CheatSourceBusy,
    CheatSourceError,
    fetch_cheat_page,
    libretro_file,
    libretro_listing,
    libretro_matches,
)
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
    router.post,
    "/cheat-codes/page",
    [Scope.ROMS_USER_WRITE],
    responses={
        422: {"description": "The link is not on a supported cheat site."},
        429: {"description": "The site asked for a pause; retry later."},
        502: {"description": "The cheat page could not be read."},
    },
)
async def read_cheat_page(
    request: Request, payload: CheatPagePayload, response: Response
) -> CheatPageSchema:
    """Read one page of a supported cheat site for the caller.

    The browser reads the cheats out of the returned page. Only sites whose
    robots.txt allows it are read, one page at a time, with RomM's own
    User-Agent and a pause between requests to the same site.
    """
    response.headers["Cache-Control"] = "no-store"
    try:
        url, html = await fetch_cheat_page(payload.url)
    except CheatSourceBusy as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.seconds)},
        ) from exc
    except CheatSourceError as exc:
        unsupported = "not supported" in str(exc)
        raise HTTPException(
            status_code=(
                status.HTTP_422_UNPROCESSABLE_CONTENT
                if unsupported
                else status.HTTP_502_BAD_GATEWAY
            ),
            detail=str(exc),
        ) from exc
    except Exception as exc:  # noqa: BLE001 - network errors are shown plainly
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The cheat page could not be read",
        ) from exc
    return CheatPageSchema(url=url, html=html)


@protected_route(
    router.get,
    "/{id}/cheat-codes/libretro",
    [Scope.ROMS_READ],
    responses={
        404: {"description": "No visible ROM has this ID."},
        502: {"description": "The libretro cheat database could not be read."},
    },
)
async def get_libretro_cheats(
    request: Request,
    id: RomIdPath,
    response: Response,
    name: str | None = None,
) -> LibretroCheatsSchema:
    """Find libretro's cheat files for this game's exact version.

    Lists the matching .cht files, the exact version first, and returns the
    content of `name` (or of the best match when `name` is left out).
    """
    await _visible(request, id)
    response.headers["Cache-Control"] = "no-store"
    rom = await asyncio.to_thread(db_rom_handler.get_rom, id)
    if rom is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=NOT_FOUND)
    from handler.metadata import meta_libretro_handler

    system = meta_libretro_handler.get_platform(rom.platform_slug)["libretro_slug"]
    if not system:
        return LibretroCheatsSchema(system=None, matches=[], name=None, content=None)
    try:
        listing = await libretro_listing(system)
        matches = libretro_matches(rom.fs_name, listing)
        chosen = name if name in listing else (matches[0] if matches else None)
        content = await libretro_file(system, chosen, listing) if chosen else None
    except CheatSourceError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)
        ) from exc
    except Exception as exc:  # noqa: BLE001 - network errors are shown plainly
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The libretro cheat database could not be read",
        ) from exc
    return LibretroCheatsSchema(
        system=system, matches=matches, name=chosen, content=content
    )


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
