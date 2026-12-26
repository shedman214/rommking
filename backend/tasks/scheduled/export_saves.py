"""rommking: keep a readable, read-only copy of everyone's latest saves.

RomKing stores saves by user id, rom id and emulator, with a timestamp in each
file name, so they can't be pointed at by an emulator or synced by hand. This
task copies the newest save of each game to

    saves-export/<username>/<platform folder>/<rom file name>.<save extension>

which is the name RetroArch and most emulators look for. It is one-way: the
copies are overwritten from RomKing, and nothing written there is read back,
so editing them can never damage a stored save. Files whose game or save is
gone are removed, inside the export folder only.
"""

import os
import shutil
from pathlib import Path

from sqlalchemy import select

from config import ASSETS_BASE_PATH, SAVES_EXPORT_PATH
from handler.database.base_handler import sync_session
from logger.logger import log
from models.assets import Save
from models.platform import Platform
from models.rom import Rom
from models.user import User
from tasks.registry import EXPORT_SAVES_SPEC
from tasks.tasks import PeriodicTask

# Characters no common filesystem allows in a name.
_UNSAFE = str.maketrans({c: " " for c in '\\/:*?"<>|'})


def _safe(name: str) -> str:
    return name.translate(_UNSAFE).strip().rstrip(".") or "unnamed"


def export_targets() -> dict[Path, Path]:
    """Map each export file to the stored save it copies, newest per game."""
    query = (
        select(
            Save.file_path,
            Save.file_name,
            Save.file_extension,
            User.username,
            Platform.fs_slug,
            Rom.fs_name_no_ext,
        )
        .join(Rom, Rom.id == Save.rom_id)
        .join(Platform, Platform.id == Rom.platform_id)
        .join(User, User.id == Save.user_id)
        .order_by(Save.updated_at.desc(), Save.id.desc())
    )
    root = Path(SAVES_EXPORT_PATH)
    targets: dict[Path, Path] = {}
    with sync_session.begin() as session:
        for path, file_name, ext, user, fs_slug, stem in session.execute(query).all():
            extension = f".{ext}" if ext else ""
            dest = root / _safe(user) / _safe(fs_slug) / f"{_safe(stem)}{extension}"
            # Newest first, so the first save seen for a name wins.
            targets.setdefault(dest, Path(ASSETS_BASE_PATH) / path / file_name)
    return targets


def export_saves() -> tuple[int, int]:
    """Bring the export folder in line with the stored saves.

    Returns:
        How many files were copied and how many stale ones were removed.
    """
    root = Path(SAVES_EXPORT_PATH)
    targets = export_targets()
    copied = 0
    for dest, source in targets.items():
        if not source.is_file():
            continue
        src_stat = source.stat()
        if dest.is_file():
            dst_stat = dest.stat()
            if dst_stat.st_size == src_stat.st_size and int(dst_stat.st_mtime) == int(
                src_stat.st_mtime
            ):
                continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_name(f".{dest.name}.tmp")
        shutil.copy2(source, tmp)
        os.replace(tmp, dest)
        copied += 1

    removed = 0
    if root.is_dir():
        for path in sorted(root.rglob("*"), reverse=True):
            if path.is_file() and path not in targets:
                path.unlink()
                removed += 1
            elif path.is_dir() and not any(path.iterdir()):
                path.rmdir()
    return copied, removed


class ExportSavesTask(PeriodicTask):
    def __init__(self) -> None:
        super().__init__(EXPORT_SAVES_SPEC)

    async def run(self) -> None:
        if not self.spec.enabled:
            return
        copied, removed = export_saves()
        if copied or removed:
            log.info(f"Save export: {copied} copied, {removed} stale removed")


export_saves_task = ExportSavesTask()
