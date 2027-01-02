from datetime import date

from sqlalchemy import Date, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel


class GameUpdate(BaseModel):
    """One released version of a hack or mod, with what changed in it."""

    __tablename__ = "game_updates"
    __table_args__ = (Index("ix_game_updates_rom_released", "rom_id", "released_on"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    rom_id: Mapped[int] = mapped_column(ForeignKey("roms.id", ondelete="CASCADE"))
    version: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(120), default="")
    # One change per line; the frontend shows them as a list.
    notes: Mapped[str] = mapped_column(Text, default="")
    released_on: Mapped[date] = mapped_column(Date)
