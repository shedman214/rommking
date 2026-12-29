from __future__ import annotations

from datetime import datetime

from sqlalchemy import TIMESTAMP, Boolean, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel


class LaunchEvent(BaseModel):
    """rommking: one streamed launch of a game, and whether it started."""

    __tablename__ = "rommking_launch_events"
    __table_args__ = (
        Index("ix_rommking_launch_events_rom_time", "rom_id", "created_at"),
        Index("ix_rommking_launch_events_ok_time", "ok", "created_at"),
        Index("ix_rommking_launch_events_user_id", "user_id"),
        {"extend_existing": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    rom_id: Mapped[int] = mapped_column(ForeignKey("roms.id", ondelete="CASCADE"))
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), default=None
    )
    platform_slug: Mapped[str] = mapped_column(String(100))
    ok: Mapped[bool] = mapped_column(Boolean())
    detail: Mapped[str | None] = mapped_column(String(500), default=None)
