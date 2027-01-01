from sqlalchemy import ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel


class GameGift(BaseModel):
    """A private recommendation, not a transfer of ownership or game files."""

    __tablename__ = "game_gifts"
    __table_args__ = (
        UniqueConstraint("sender_id", "recipient_id", "rom_id", name="uq_game_gift"),
        Index("ix_game_gifts_recipient_created", "recipient_id", "created_at"),
        Index("ix_game_gifts_sender_created", "sender_id", "created_at"),
        Index("ix_game_gifts_rom", "rom_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    rom_id: Mapped[int] = mapped_column(ForeignKey("roms.id", ondelete="CASCADE"))
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    recipient_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    message: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(16), default="pending")
