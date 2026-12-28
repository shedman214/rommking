"""rommking: a player's own achievement unlock sound.

Each player can upload one short sound that plays when they unlock a
RetroAchievements achievement while streaming. It sits next to their avatar
(users/<folder>/profile/achievement-sound.<ext>) and only its owner can read,
replace or remove it.
"""

from typing import Annotated, Final

from fastapi import File, HTTPException
from fastapi import Path as PathVar
from fastapi import Request, UploadFile, status
from fastapi.responses import FileResponse

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.database import db_user_handler
from handler.filesystem import fs_asset_handler
from handler.filesystem.assets_handler import MIME_SNIFF_BYTES, sniff_mime_type
from models.user import User
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/users", tags=["users"])

SOUND_FILE = File(None, description="A short audio file (MP3, OGG, M4A or WAV).")
MAX_SOUND_BYTES: Final = 1024 * 1024
SOUND_NAME: Final = "achievement-sound"

# What libmagic calls each accepted type -> the extension it is stored under.
EXT_BY_MIME: Final[dict[str, str]] = {
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/ogg": "ogg",
    "audio/x-m4a": "m4a",
    "audio/mp4": "m4a",
    "video/mp4": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/vnd.wave": "wav",
}
MIME_BY_EXT: Final[dict[str, str]] = {
    "mp3": "audio/mpeg",
    "ogg": "audio/ogg",
    "m4a": "audio/mp4",
    "wav": "audio/wav",
}

NOT_YOURS: Final = {403: {"description": "The user is not the caller."}}

UserIdPath = Annotated[int, PathVar(description="The ID of the user.", ge=1)]


def _own_user(request: Request, id: int) -> User:
    if id != request.user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    user = db_user_handler.get_user(id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
        )
    return user


def _folder(user: User) -> str:
    return fs_asset_handler.build_avatar_path(user=user)


def _existing(user: User) -> list[str]:
    """The stored sound files (normally one), as paths relative to the assets folder."""
    found = []
    for ext in MIME_BY_EXT:
        rel = f"{_folder(user)}/{SOUND_NAME}.{ext}"
        try:
            if fs_asset_handler.validate_path(rel).is_file():
                found.append(rel)
        except ValueError:
            continue
    return found


def sniff_sound(data: bytes) -> str:
    """The extension to store an upload under, or 400 when it is not a sound we play."""
    try:
        mime = sniff_mime_type(data[:MIME_SNIFF_BYTES])
    except Exception as exc:  # libmagic failure
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "Could not read the sound file"
        ) from exc
    ext = EXT_BY_MIME.get(mime)
    if ext is None and data[:3] == b"ID3":
        ext = "mp3"
    if ext is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The sound must be MP3, OGG, M4A or WAV"
        )
    return ext


@protected_route(
    router.get,
    "/{id}/achievement-sound",
    [Scope.ME_READ],
    responses={**errors(404), **NOT_YOURS},
)
def get_achievement_sound(request: Request, id: UserIdPath) -> FileResponse:
    """Your own uploaded achievement sound."""
    user = _own_user(request, id)
    files = _existing(user)
    if not files:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No achievement sound")
    path = fs_asset_handler.validate_path(files[0])
    ext = path.suffix.lstrip(".")
    return FileResponse(
        path=str(path),
        media_type=MIME_BY_EXT.get(ext, "application/octet-stream"),
        filename=path.name,
        content_disposition_type="inline",
        headers={"Cache-Control": "private, no-cache"},
    )


@protected_route(
    router.put,
    "/{id}/achievement-sound",
    [Scope.ME_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**errors(400, 404, 413), **NOT_YOURS},
)
async def set_achievement_sound(
    request: Request, id: UserIdPath, sound: UploadFile | None = SOUND_FILE
) -> None:
    """Upload your own achievement sound (at most 1 MB); it replaces the old one."""
    user = _own_user(request, id)
    if sound is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose a sound file")
    data = await sound.read(MAX_SOUND_BYTES + 1)
    if len(data) > MAX_SOUND_BYTES:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, "The sound is larger than 1 MB"
        )
    if not data:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The sound file is empty")
    ext = sniff_sound(data)
    for old in _existing(user):
        await fs_asset_handler.remove_file(old)
    await fs_asset_handler.write_file(
        file=data, path=_folder(user), filename=f"{SOUND_NAME}.{ext}"
    )


@protected_route(
    router.delete,
    "/{id}/achievement-sound",
    [Scope.ME_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**errors(404), **NOT_YOURS},
)
async def delete_achievement_sound(request: Request, id: UserIdPath) -> None:
    """Remove your own achievement sound."""
    user = _own_user(request, id)
    files = _existing(user)
    if not files:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No achievement sound")
    for old in files:
        await fs_asset_handler.remove_file(old)
