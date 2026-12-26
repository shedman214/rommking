"""rommking: keep a deleted game's user data and give it back when the game returns.

Deleting a ROM cascades its play history, ratings, notes, screenshots and
collection places away, and leaves its saves, states and play sessions with no
game. Before the delete, `remember_rom` writes all of that into a
`RomMemory`. When a later scan finds a file with the same SHA-1 (or the same
name and size, or the same folder name on the same platform), `restore_memories`
puts the rows back on the new ROM, so users keep their progress the way Plex
keeps what was watched.
"""

from __future__ import annotations

import enum
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from sqlalchemy import TIMESTAMP
from sqlalchemy import Enum as SAEnum
from sqlalchemy import delete, inspect, select, update
from sqlalchemy.orm import Session

from islands.snapshots.content.file_key import FileKey
from logger.logger import log
from models.assets import Save, Screenshot, State
from models.base import BaseModel, utc_now
from models.collection import CollectionRom
from models.permission import AgeException
from models.play_session import PlaySession
from models.rom import Rom, RomFile, RomNote, RomUser
from models.rom_memory import RomMemory

# Rows that cascade away with the ROM, copied column by column.
COPIED: tuple[type[BaseModel], ...] = (
    RomUser,
    RomNote,
    Screenshot,
    CollectionRom,
    AgeException,
)
# Rows that outlive the ROM with `rom_id` set to null.
DETACHED: tuple[type[BaseModel], ...] = (Save, State, PlaySession)

_BY_TABLE = {model.__tablename__: model for model in COPIED + DETACHED}


def _plain(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, enum.Enum):
        return value.value
    return value


def _columns(model: type[BaseModel]) -> list[Any]:
    return [c for c in inspect(model).columns if c.key not in ("id", "rom_id")]


def _dump(row: BaseModel) -> dict[str, Any]:
    return {c.key: _plain(getattr(row, c.key)) for c in _columns(type(row))}


def _load(model: type[BaseModel], values: dict[str, Any]) -> dict[str, Any]:
    loaded: dict[str, Any] = {}
    for column in _columns(model):
        if column.key not in values:
            continue
        value = values[column.key]
        if value is not None and isinstance(column.type, TIMESTAMP):
            value = datetime.fromisoformat(value)
        elif value is not None and isinstance(column.type, SAEnum):
            enum_class = column.type.enum_class
            if enum_class is not None:
                value = enum_class(value)
        loaded[column.key] = value
    return loaded


def remember_rom(session: Session, rom_id: int) -> RomMemory | None:
    """Write what users have for `rom_id` into a memory, before it is deleted."""
    rom = session.get(Rom, rom_id)
    if rom is None:
        return None
    files = session.scalars(select(RomFile).where(RomFile.rom_id == rom_id)).all()
    rows: dict[str, list[dict[str, Any]]] = {}
    for model in COPIED:
        found = session.scalars(
            select(model).where(model.rom_id == rom_id)  # type: ignore[attr-defined]
        ).all()
        if found:
            rows[model.__tablename__] = [_dump(row) for row in found]
    detached: dict[str, list[int]] = {}
    for model in DETACHED:
        ids = session.scalars(
            select(model.id).where(model.rom_id == rom_id)  # type: ignore[attr-defined]
        ).all()
        if ids:
            detached[model.__tablename__] = list(ids)
    if not rows and not detached:
        # Nobody played, rated or saved it: there is nothing to give back.
        return None
    memory = RomMemory(
        platform_id=rom.platform_id,
        deleted_rom_id=rom_id,
        fs_name=rom.fs_name,
        name=rom.name,
        sha1_hashes=sorted({f.sha1_hash for f in files if f.sha1_hash}),
        file_keys=[[f.file_name, f.file_size_bytes] for f in files],
        rows=rows,
        detached=detached,
        deleted_at=utc_now(),
    )
    session.add(memory)
    session.flush()
    log.info(
        f"Remembering {rom.fs_name}: "
        + ", ".join(
            [f"{len(v)} {k}" for k, v in rows.items()]
            + [f"{len(v)} {k}" for k, v in detached.items()]
        )
    )
    return memory


def _matches(memory: RomMemory, fs_name: str, keys: Sequence[FileKey]) -> bool:
    hashes = set(memory.sha1_hashes or [])
    if hashes and any(key.sha1 in hashes for key in keys if key.sha1):
        return True
    named = {(name, size) for name, size in memory.file_keys or []}
    if any((key.name, key.size) in named for key in keys):
        return True
    return memory.fs_name == fs_name


def _restore_rows(session: Session, memory: RomMemory, rom_id: int) -> int:
    restored = 0
    for table, saved in (memory.rows or {}).items():
        model = _BY_TABLE.get(table)
        if model is None:
            continue
        for values in saved:
            row = model(**_load(model, values), rom_id=rom_id)
            # A row the new game already has (or whose user or collection is
            # gone) is skipped rather than failing the whole scan.
            try:
                with session.begin_nested():
                    session.add(row)
                    session.flush()
                restored += 1
            except Exception:  # noqa: BLE001
                log.debug(f"Skipped restoring a {table} row onto ROM {rom_id}")
    for table, ids in (memory.detached or {}).items():
        model = _BY_TABLE.get(table)
        if model is None or not ids:
            continue
        result = session.execute(
            update(model)
            .where(model.id.in_(ids), model.rom_id.is_(None))  # type: ignore[attr-defined]
            .values(rom_id=rom_id)
            .execution_options(synchronize_session=False)
        )
        restored += result.rowcount or 0  # type: ignore[attr-defined]
    return restored


def restore_memories(
    session: Session,
    rom_id: int,
    platform_id: int,
    fs_name: str,
    keys: Sequence[FileKey],
) -> int:
    """Give `rom_id` what users had for the same game before it was deleted."""
    memories = session.scalars(
        select(RomMemory)
        .where(RomMemory.platform_id == platform_id)
        .order_by(RomMemory.deleted_at)
    ).all()
    restored = 0
    for memory in memories:
        if memory.deleted_rom_id == rom_id or not _matches(memory, fs_name, keys):
            continue
        restored += _restore_rows(session, memory, rom_id)
        session.execute(delete(RomMemory).where(RomMemory.id == memory.id))
        log.info(f"Restored {restored} remembered rows for {fs_name}")
    return restored
