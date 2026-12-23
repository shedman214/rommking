"""rommking: share saves and states between users.

* Copy to mine: put a copy of another user's public save/state (the game
  page's Community section) into your own saves, so you can load it.
* Send to a user: put a copy of one of your own saves/states into another
  user's saves (e.g. a brother you cleared the game with).

A copy never overwrites anything: if the name is taken, it gets
" (from <user>)" and then a number. The original is untouched.
"""

import os
from typing import Any, Literal

from fastapi import HTTPException, Request, status
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import (
    db_rom_handler,
    db_save_handler,
    db_state_handler,
    db_user_handler,
)
from handler.filesystem import fs_asset_handler
from handler.scan_handler import scan_save, scan_state
from logger.logger import log
from models.assets import Save, State
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/rommking", tags=["rommking"])

Kind = Literal["saves", "states"]


class ShareTarget(BaseModel):
    id: int
    username: str


class CopyRequest(BaseModel):
    to_user_id: int | None = None


class CopyResult(BaseModel):
    kind: str
    id: int
    file_name: str
    user_id: int


@protected_route(router.get, "/share-targets", [Scope.ROMS_USER_READ])
def share_targets(request: Request) -> list[ShareTarget]:
    """Other enabled users on this server, to send a save or state to."""
    return sorted(
        (
            ShareTarget(id=u.id, username=u.username)
            for u in db_user_handler.get_users()
            if u.id != request.user.id and u.enabled
        ),
        key=lambda t: t.username.lower(),
    )


def _get_asset(kind: Kind, id: int) -> Save | State | None:
    from sqlalchemy import select

    from handler.database.base_handler import sync_session

    if kind == "states":
        return db_state_handler.get_state_by_id(id)
    with sync_session.begin() as session:
        save = session.scalar(select(Save).where(Save.id == id))
        if save is not None:
            session.expunge(save)
        return save


def _free_name(path_dir: str, file_name: str, sender: str) -> str:
    stem, dot, ext = file_name.rpartition(".")
    if not dot:
        stem, ext = file_name, ""
    candidates = [file_name, f"{stem} (from {sender}){dot}{ext}"]
    candidates += [f"{stem} (from {sender} {n}){dot}{ext}" for n in range(2, 50)]
    for name in candidates:
        if not os.path.exists(os.path.join(fs_asset_handler.base_path, path_dir, name)):
            return name
    raise HTTPException(status.HTTP_400_BAD_REQUEST, "Too many copies of this file")


@protected_route(
    router.post,
    "/{kind}/{id}/copy",
    [Scope.ROMS_USER_WRITE],
    responses=errors(400, 404),
)
async def copy_asset(
    request: Request, kind: Kind, id: int, data: CopyRequest | None = None
) -> CopyResult:
    """Copy a public save/state into your saves, or send one of yours to another user."""
    asset = _get_asset(kind, id)
    if asset is None or asset.rom_id is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    rom = visible_rom_or_404(
        request, db_rom_handler.get_rom(asset.rom_id), asset.rom_id
    )
    me = request.user
    to_user_id = data.to_user_id if data else None
    if to_user_id is None:
        # Copy to mine: someone else's shared (public) file.
        if asset.user_id != me.id and not asset.is_public:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
        target = me
    else:
        # Send: only your own file, to another enabled user.
        if asset.user_id != me.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
        target = db_user_handler.get_user(to_user_id)
        if target is None or not target.enabled or target.id == me.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose another user")
    owner = db_user_handler.get_user(asset.user_id)
    sender = owner.username if owner else "someone"
    try:
        data_bytes = await fs_asset_handler.read_file(asset.full_path)
    except (FileNotFoundError, OSError) as exc:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The file is missing on disk"
        ) from exc

    platform_fs_slug = rom.platform.fs_slug
    if kind == "saves":
        path = fs_asset_handler.build_saves_file_path(
            user=target,
            platform_fs_slug=platform_fs_slug,
            rom_id=rom.id,
            emulator=asset.emulator,
        )
    else:
        path = fs_asset_handler.build_states_file_path(
            user=target,
            platform_fs_slug=platform_fs_slug,
            rom_id=rom.id,
            emulator=asset.emulator,
        )
    name = _free_name(path, asset.file_name, sender)
    await fs_asset_handler.write_file(file=data_bytes, path=path, filename=name)

    labels: list[str] = [f"From {sender}"] if target.id != asset.user_id else []
    new: Any
    if kind == "saves":
        new = await scan_save(
            file_name=name,
            user=target,
            platform_fs_slug=platform_fs_slug,
            rom_id=rom.id,
            emulator=asset.emulator,
        )
        new.rom_id, new.user_id, new.emulator = rom.id, target.id, asset.emulator
        new.core = getattr(asset, "core", None)
        new.labels = labels
        new = db_save_handler.add_save(save=new)
    else:
        new = await scan_state(
            file_name=name,
            user=target,
            platform_fs_slug=platform_fs_slug,
            rom_id=rom.id,
            emulator=asset.emulator,
        )
        new.rom_id, new.user_id, new.emulator = rom.id, target.id, asset.emulator
        new.labels = labels
        new = db_state_handler.add_state(state=new)
    log.info(
        f"{me.username} copied {kind[:-1]} {asset.id} to {target.username} as {name}"
    )
    return CopyResult(kind=kind, id=new.id, file_name=name, user_id=target.id)
