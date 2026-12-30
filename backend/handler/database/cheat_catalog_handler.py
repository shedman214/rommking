import re
from collections.abc import Sequence
from typing import TypedDict

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.rom_visibility import RomVisibilityFilter
from models.cheat_catalog import CHEAT_CATALOG_LIMIT, CheatCatalogEntry
from models.rom import Rom, RomFile, RomFileCategory

from .base_handler import DBBaseHandler


class CheatImportValues(TypedDict):
    title: str
    code: str
    category: str
    format: str


class DBCheatCatalogHandler(DBBaseHandler):
    def _files(
        self, rom_id: int, visibility: RomVisibilityFilter, session: Session
    ) -> list[RomFile]:
        query = select(RomFile).where(
            RomFile.rom_id == rom_id, RomFile.category == RomFileCategory.GAME
        )
        return [
            file
            for file in session.scalars(
                visibility.restrict(query, RomFile.rom_id)
            ).all()
            if file.sha1_hash and re.fullmatch(r"[0-9a-fA-F]{40}", file.sha1_hash)
        ]

    @begin_session
    def list_entries(
        self,
        rom_id: int,
        platform_id: int,
        user_id: int,
        is_admin: bool,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> tuple[list[RomFile], Sequence[CheatCatalogEntry]]:
        files = self._files(rom_id, visibility, session)
        hashes = {file.sha1_hash.lower() for file in files if file.sha1_hash}
        query = select(CheatCatalogEntry).where(
            CheatCatalogEntry.rom_id == rom_id,
            CheatCatalogEntry.platform_id == platform_id,
            CheatCatalogEntry.file_sha1.in_(hashes),
        )
        if not is_admin:
            query = query.where(
                or_(
                    CheatCatalogEntry.status == "approved",
                    CheatCatalogEntry.submitted_by == user_id,
                )
            )
        query = visibility.restrict(query, CheatCatalogEntry.rom_id)
        return files, session.scalars(query.order_by(CheatCatalogEntry.id)).all()

    @begin_session
    def submit(
        self,
        rom_id: int,
        platform_id: int,
        user_id: int,
        file_id: int,
        file_sha1: str,
        title: str,
        code: str,
        category: str,
        format: str,
        source: str,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> CheatCatalogEntry | None:
        query = select(Rom.id).where(Rom.id == rom_id, Rom.platform_id == platform_id)
        if session.scalar(visibility.restrict(query, Rom.id).with_for_update()) is None:
            return None
        if not any(
            file.id == file_id
            and file.sha1_hash
            and file.sha1_hash.lower() == file_sha1
            for file in self._files(rom_id, visibility, session)
        ):
            return None
        count = session.scalar(
            select(func.count(CheatCatalogEntry.id)).where(
                CheatCatalogEntry.rom_id == rom_id
            )
        )
        if (count or 0) >= CHEAT_CATALOG_LIMIT:
            return None
        entry = CheatCatalogEntry(
            rom_id=rom_id,
            platform_id=platform_id,
            submitted_by=user_id,
            file_sha1=file_sha1,
            title=title,
            code=code,
            category=category,
            format=format,
            source=source,
            status="pending",
        )
        session.add(entry)
        session.flush()
        return entry

    @begin_session
    def import_batch(
        self,
        rom_id: int,
        platform_id: int,
        user_id: int,
        file_id: int,
        file_sha1: str,
        source: str,
        entries: list[CheatImportValues],
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> tuple[int, int] | None:
        query = select(Rom.id).where(Rom.id == rom_id, Rom.platform_id == platform_id)
        if session.scalar(visibility.restrict(query, Rom.id).with_for_update()) is None:
            return None
        if not any(
            file.id == file_id
            and file.sha1_hash
            and file.sha1_hash.lower() == file_sha1
            for file in self._files(rom_id, visibility, session)
        ):
            return None
        existing = session.scalars(
            select(CheatCatalogEntry).where(CheatCatalogEntry.rom_id == rom_id)
        ).all()
        seen = {
            (entry.format, entry.code)
            for entry in existing
            if entry.file_sha1 == file_sha1 and entry.platform_id == platform_id
        }
        new_entries: list[CheatCatalogEntry] = []
        for item in entries:
            key = (item["format"], item["code"])
            if key in seen:
                continue
            seen.add(key)
            new_entries.append(
                CheatCatalogEntry(
                    rom_id=rom_id,
                    platform_id=platform_id,
                    submitted_by=user_id,
                    file_sha1=file_sha1,
                    source=source,
                    status="pending",
                    **item,
                )
            )
        if len(existing) + len(new_entries) > CHEAT_CATALOG_LIMIT:
            return None
        session.add_all(new_entries)
        session.flush()
        return len(new_entries), len(entries) - len(new_entries)

    @begin_session
    def review(
        self,
        rom_id: int,
        platform_id: int,
        entry_id: int,
        status: str,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> CheatCatalogEntry | None:
        hashes = {
            file.sha1_hash.lower()
            for file in self._files(rom_id, visibility, session)
            if file.sha1_hash
        }
        query = select(CheatCatalogEntry).where(
            CheatCatalogEntry.rom_id == rom_id,
            CheatCatalogEntry.platform_id == platform_id,
            CheatCatalogEntry.id == entry_id,
            CheatCatalogEntry.file_sha1.in_(hashes),
        )
        entry = session.scalar(
            visibility.restrict(query, CheatCatalogEntry.rom_id).with_for_update()
        )
        if entry is None:
            return None
        entry.status = status
        session.flush()
        return entry


db_cheat_catalog_handler = DBCheatCatalogHandler()
