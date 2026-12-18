"""Upload and remove the logos and backdrops shown on game and collection pages."""

import asyncio
import ipaddress
from typing import Literal
from urllib.parse import urlparse

import httpx
from fastapi import File, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import db_collection_handler, db_rom_handler
from handler.filesystem.assets_handler import validate_image_upload
from handler.media import page_art
from models.collection import VirtualCollection
from utils.router import APIRouter, RomIdPath

router = APIRouter(tags=["page art"])

IMAGE_FILE = File(description="An image file (PNG, JPEG, WebP or GIF).")
MAX_UPLOAD_BYTES = 30 * 1024 * 1024

ROM_LOGO = "custom.png"
COLLECTION_LOGO = "logo-custom.png"


async def _read_image(upload: UploadFile) -> bytes:
    validate_image_upload(upload, label="Image")
    data = await upload.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image is larger than 30 MB",
        )
    return data


def _rom_folder(request: Request, id: int) -> str:
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    return page_art.rom_folder(rom.platform_id, rom.id)


def _collection_folder(id: str) -> str:
    try:
        name, type_ = VirtualCollection.from_id(id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Collection not found") from exc
    if db_collection_handler.get_virtual_collection(id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Collection not found")
    return page_art.virtual_collection_folder(type_, name)


def _process(fn, *args) -> None:
    try:
        fn(*args)
    except (OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not read the image: {exc}",
        ) from exc


# ---------------- games ----------------


@protected_route(
    router.post,
    "/roms/{id}/page-art/backdrops",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_201_CREATED,
)
async def add_rom_backdrop(
    request: Request, id: RomIdPath, image: UploadFile = IMAGE_FILE
) -> dict[str, str]:
    """Add a backdrop to a game's page. Uploaded backdrops rotate with any fetched one."""
    folder = f"{_rom_folder(request, id)}/fanart"
    data = await _read_image(image)
    try:
        name = page_art.save_backdrop(folder, data)
    except (OSError, ValueError) as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not read the image: {exc}") from exc
    return {"file_name": name}


@protected_route(
    router.delete,
    "/roms/{id}/page-art/backdrops/{file_name}",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_rom_backdrop(request: Request, id: RomIdPath, file_name: str) -> None:
    """Remove an uploaded backdrop from a game's page."""
    if not page_art.delete_backdrop(f"{_rom_folder(request, id)}/fanart", file_name):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Backdrop not found")


@protected_route(
    router.put,
    "/roms/{id}/page-art/logo",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def set_rom_logo(
    request: Request, id: RomIdPath, image: UploadFile = IMAGE_FILE
) -> None:
    """Set a custom logo for a game's title. It replaces any fetched logo."""
    folder = f"{_rom_folder(request, id)}/logo"
    data = await _read_image(image)
    _process(page_art.save_logo, folder, ROM_LOGO, data)


@protected_route(
    router.delete,
    "/roms/{id}/page-art/logo",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_rom_logo(request: Request, id: RomIdPath) -> None:
    """Remove a game's custom logo; a fetched logo, if any, shows again."""
    if not page_art.delete_logo(f"{_rom_folder(request, id)}/logo", ROM_LOGO):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No custom logo")


AUDIO_FILE = File(description="An audio file (MP3, OGG, M4A, Opus, FLAC or WAV).")
MAX_THEME_BYTES = 40 * 1024 * 1024


@protected_route(
    router.put,
    "/roms/{id}/page-art/theme",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def set_rom_theme(
    request: Request, id: RomIdPath, audio: UploadFile = AUDIO_FILE
) -> None:
    """Set a game's theme music (like Plex's theme.mp3). It plays before any soundtrack track."""
    import os.path

    ext = os.path.splitext(audio.filename or "")[1].lower()
    if ext not in page_art.THEME_EXTS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Theme music must be MP3, OGG, M4A, Opus, FLAC or WAV",
        )
    data = await audio.read()
    if len(data) > MAX_THEME_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Theme music is larger than 40 MB")
    folder = f"{_rom_folder(request, id)}/theme"
    try:
        page_art.save_theme(folder, ext, data)
    except (OSError, ValueError) as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not save the theme: {exc}") from exc


@protected_route(
    router.delete,
    "/roms/{id}/page-art/theme",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_rom_theme(request: Request, id: RomIdPath) -> None:
    """Remove a game's uploaded theme music."""
    if not page_art.delete_theme(f"{_rom_folder(request, id)}/theme"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No theme music")


# ---------------- virtual collections ----------------


@protected_route(
    router.post,
    "/collections/virtual/{id}/page-art/backdrops",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_201_CREATED,
)
async def add_collection_backdrop(
    request: Request, id: str, image: UploadFile = IMAGE_FILE
) -> dict[str, str]:
    """Add a backdrop to an auto-generated collection's page."""
    folder = _collection_folder(id)
    data = await _read_image(image)
    try:
        name = page_art.save_backdrop(folder, data)
    except (OSError, ValueError) as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Could not read the image: {exc}") from exc
    return {"file_name": name}


@protected_route(
    router.delete,
    "/collections/virtual/{id}/page-art/backdrops/{file_name}",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_collection_backdrop(request: Request, id: str, file_name: str) -> None:
    """Remove an uploaded backdrop from a collection's page."""
    if not page_art.delete_backdrop(_collection_folder(id), file_name):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Backdrop not found")


@protected_route(
    router.put,
    "/collections/virtual/{id}/page-art/logo",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def set_collection_logo(
    request: Request, id: str, image: UploadFile = IMAGE_FILE
) -> None:
    """Set a custom logo for a collection's title."""
    folder = _collection_folder(id)
    data = await _read_image(image)
    _process(page_art.save_logo, folder, COLLECTION_LOGO, data)


@protected_route(
    router.delete,
    "/collections/virtual/{id}/page-art/logo",
    [Scope.ROMS_WRITE],
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_collection_logo(request: Request, id: str) -> None:
    """Remove a collection's custom logo."""
    if not page_art.delete_logo(_collection_folder(id), COLLECTION_LOGO):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No custom logo")


# ---------------- from a URL (rommking) ----------------


class ArtFromUrl(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    kind: Literal["logo", "backdrop"]


async def _download_image(url: str) -> bytes:
    """Fetch an image the user linked. Public http(s) only, 30 MB cap."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Use an http(s) image link")
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(parsed.hostname, None)
    except OSError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Couldn't find that website") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only public image links are allowed")
    try:
        async with httpx.AsyncClient(
            timeout=30,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0 (RomKing page art)"},
        ) as client:
            async with client.stream("GET", url.strip()) as r:
                if r.status_code != 200:
                    raise HTTPException(
                        status.HTTP_400_BAD_REQUEST, f"The link returned HTTP {r.status_code}"
                    )
                chunks: list[bytes] = []
                size = 0
                async for chunk in r.aiter_bytes():
                    size += len(chunk)
                    if size > MAX_UPLOAD_BYTES:
                        raise HTTPException(
                            status.HTTP_413_CONTENT_TOO_LARGE, "Image is larger than 30 MB"
                        )
                    chunks.append(chunk)
    except httpx.HTTPError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Couldn't download the image: {exc}") from exc
    return b"".join(chunks)


async def _save_from_url(logo_folder: str, logo_name: str, backdrop_folder: str, data: ArtFromUrl) -> dict[str, str]:
    raw = await _download_image(data.url)
    try:
        if data.kind == "logo":
            page_art.save_logo(logo_folder, logo_name, raw)
            return {"kind": "logo"}
        return {"kind": "backdrop", "file_name": page_art.save_backdrop(backdrop_folder, raw)}
    except (OSError, ValueError) as exc:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, f"That link isn't an image RomKing can read: {exc}"
        ) from exc


@protected_route(router.post, "/roms/{id}/page-art/from-url", [Scope.ROMS_WRITE])
async def add_rom_art_from_url(request: Request, id: RomIdPath, data: ArtFromUrl) -> dict[str, str]:
    """Set a game's logo, or add a background, from an image link."""
    folder = _rom_folder(request, id)
    return await _save_from_url(f"{folder}/logo", ROM_LOGO, f"{folder}/fanart", data)


@protected_route(router.post, "/collections/virtual/{id}/page-art/from-url", [Scope.ROMS_WRITE])
async def add_collection_art_from_url(request: Request, id: str, data: ArtFromUrl) -> dict[str, str]:
    """Set a collection's logo, or add a background, from an image link."""
    folder = _collection_folder(id)
    return await _save_from_url(folder, COLLECTION_LOGO, folder, data)
