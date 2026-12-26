from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import TIMESTAMP, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel
from utils.database import CustomJSON


class RomMemory(BaseModel):
    """rommking: what users had for a deleted game, kept so that adding the same
    file back later restores it, the way Plex remembers what was watched."""

    __tablename__ = "rommking_rom_memories"
    __table_args__ = ({"extend_existing": True},)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    platform_id: Mapped[int] = mapped_column(
        ForeignKey("platforms.id", ondelete="CASCADE"), index=True
    )
    deleted_rom_id: Mapped[int] = mapped_column()
    fs_name: Mapped[str] = mapped_column(String(450))
    name: Mapped[str | None] = mapped_column(String(400), default=None)
    # The SHA-1 of every file the game had, and each file's name and size.
    sha1_hashes: Mapped[list[str]] = mapped_column(CustomJSON(), default=list)
    file_keys: Mapped[list[list[Any]]] = mapped_column(CustomJSON(), default=list)
    # Rows that cascade away with the game, column by column, keyed by table.
    rows: Mapped[dict[str, list[dict[str, Any]]]] = mapped_column(
        CustomJSON(), default=dict
    )
    # Rows that outlive the game unattached, to point back at it on restore.
    detached: Mapped[dict[str, list[int]]] = mapped_column(CustomJSON(), default=dict)
    deleted_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True))
