from sqlalchemy import ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel
from models.cheat_code import CHEAT_CATEGORY_MAX_LENGTH, CHEAT_TITLE_MAX_LENGTH

CHEAT_CATALOG_LIMIT = 200


class CheatCatalogEntry(BaseModel):
    __tablename__ = "cheat_catalog_entries"
    __table_args__ = (
        Index("ix_cheat_catalog_rom_id", "rom_id"),
        {"extend_existing": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    rom_id: Mapped[int] = mapped_column(ForeignKey("roms.id", ondelete="CASCADE"))
    platform_id: Mapped[int] = mapped_column(
        ForeignKey("platforms.id", ondelete="CASCADE")
    )
    submitted_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    file_sha1: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(CHEAT_TITLE_MAX_LENGTH))
    code: Mapped[str] = mapped_column(Text())
    category: Mapped[str] = mapped_column(String(CHEAT_CATEGORY_MAX_LENGTH))
    format: Mapped[str] = mapped_column(String(32))
    source: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), default="pending")
