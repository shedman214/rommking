"""rommking: use a linked RetroAchievements profile picture as the avatar.

Only for an account without a picture of its own: an uploaded avatar, or one
from the sign-in provider, is never replaced. RetroAchievements answers every
name, even an unknown one, with the same placeholder, which is skipped.
"""

import asyncio
import os
from urllib.parse import quote

import httpx2
import magic

from handler.database import db_user_handler
from handler.filesystem import fs_asset_handler
from handler.filesystem.assets_handler import sniff_mime_type
from logger.logger import log
from models.user import User
from utils.context import create_httpx_async_client
from utils.media_types import IMAGE_EXT_BY_MIME_TYPE

RA_AVATAR_STEM = "ra-avatar"
RA_USER_PIC_URL = "https://media.retroachievements.org/UserPic/{name}.png"
# What RetroAchievements serves for an account with no picture of its own.
RA_PLACEHOLDER_NAME = "_User"
MAX_RA_AVATAR_BYTES = 2 * 1024 * 1024
RA_AVATAR_TIMEOUT_SECONDS = 10


def is_ra_avatar(avatar_path: str) -> bool:
    return os.path.basename(avatar_path).startswith(f"{RA_AVATAR_STEM}.")


async def _fetch(client: httpx2.AsyncClient, name: str) -> bytes | None:
    res = await client.get(
        RA_USER_PIC_URL.format(name=quote(name, safe="")),
        follow_redirects=True,
        timeout=RA_AVATAR_TIMEOUT_SECONDS,
    )
    res.raise_for_status()
    if len(res.content) > MAX_RA_AVATAR_BYTES:
        return None
    return res.content


async def _remove_quietly(path: str) -> None:
    try:
        await fs_asset_handler.remove_file(path)
    except OSError:
        log.debug(f"Could not remove the unused RetroAchievements avatar {path}")


async def discard_ra_avatar(avatar_path: str) -> None:
    """Delete a RetroAchievements avatar's file once another avatar replaced it."""
    if avatar_path and is_ra_avatar(avatar_path):
        await _remove_quietly(avatar_path)


async def sync_ra_avatar(user: User) -> None:
    """Store the linked RetroAchievements picture as the avatar when the user
    has none (or has an earlier RetroAchievements one); never raises."""
    name = user.ra_username
    if not name:
        return
    if user.avatar_path and not is_ra_avatar(user.avatar_path):
        return

    try:
        async with (
            asyncio.timeout(RA_AVATAR_TIMEOUT_SECONDS * 2),
            create_httpx_async_client() as client,
        ):
            content = await _fetch(client, name)
            placeholder = await _fetch(client, RA_PLACEHOLDER_NAME)
    except TimeoutError:
        log.warning(f"Timed out fetching the RetroAchievements picture of {name}")
        return
    except (httpx2.HTTPError, httpx2.InvalidURL) as exc:
        log.warning(f"Could not fetch the RetroAchievements picture of {name}: {exc}")
        return
    if not content or content == placeholder:
        return

    try:
        extension = IMAGE_EXT_BY_MIME_TYPE.get(sniff_mime_type(content))
    except magic.MagicException as exc:
        log.warning(f"Could not detect the RetroAchievements picture's type: {exc}")
        return
    if not extension:
        return

    avatar_dir = fs_asset_handler.build_avatar_path(user=user)
    file_name = f"{RA_AVATAR_STEM}.{extension}"
    file_location = f"{avatar_dir}/{file_name}"
    try:
        await fs_asset_handler.write_file(
            file=content, path=avatar_dir, filename=file_name
        )
    except OSError as exc:
        log.warning(f"Could not store the RetroAchievements picture: {exc}")
        return

    previous_path = user.avatar_path or ""
    # The user may have uploaded an avatar while the picture was downloading.
    if not db_user_handler.replace_avatar_path(user.id, previous_path, file_location):
        current = db_user_handler.get_user(user.id)
        if current is None or current.avatar_path != file_location:
            await _remove_quietly(file_location)
        return
    if previous_path and previous_path != file_location:
        await _remove_quietly(previous_path)
