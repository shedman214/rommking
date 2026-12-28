"""rommking: give a game with no cover the screenshot a player just took.

Many ROMs never get art from any metadata source. Taking a screenshot in the
player fills that gap: the picture goes to the game's gallery, and when the
game has no cover at all it becomes the cover too. A game that already has a
cover is left alone, so a stray screenshot can't replace real art.
"""

from io import BytesIO
from typing import Annotated

from fastapi import File, HTTPException, Request, UploadFile, status
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import db_rom_handler
from handler.filesystem import fs_resource_handler
from handler.filesystem.assets_handler import validate_image_upload
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/roms", tags=["roms"])

# A player screenshot; the upload middleware leaves this route to its own limit.
MAX_SCREENSHOT_BYTES = 30 * 1024 * 1024


class CoverFromScreenshotSchema(BaseModel):
    set: bool


@protected_route(
    router.post,
    "/{id}/cover-if-missing",
    [Scope.ROMS_WRITE],
    responses=errors(400, 404, 413),
)
async def set_cover_if_missing(
    request: Request,
    id: int,
    # Optional in the schema so a hidden game answers 404 before the body is checked.
    image: Annotated[
        UploadFile | None, File(description="The screenshot to use.")
    ] = None,
) -> CoverFromScreenshotSchema:
    """Use the image as the game's cover, only when it has none."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    if image is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No screenshot was sent."
        )
    if rom.path_cover_l or rom.url_cover:
        return CoverFromScreenshotSchema(set=False)

    file_ext = validate_image_upload(image, label="Screenshot", allow_converted=True)
    data = await image.read(MAX_SCREENSHOT_BYTES + 1)
    if len(data) > MAX_SCREENSHOT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="The screenshot is larger than 30 MB.",
        )
    path_cover_l, path_cover_s = await fs_resource_handler.store_artwork(
        rom, BytesIO(data), file_ext
    )
    db_rom_handler.update_rom(
        rom.id,
        {
            "url_cover": "",
            "path_cover_l": path_cover_l,
            "path_cover_s": path_cover_s,
            # Locked like an uploaded cover, so a later scan can't drop it.
            "locked_fields": rom.locked_fields_with("url_cover"),
        },
    )
    return CoverFromScreenshotSchema(set=True)
