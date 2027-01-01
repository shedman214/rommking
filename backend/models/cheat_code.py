from sqlalchemy import Boolean, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from models.base import BaseModel

CHEAT_TITLE_MAX_LENGTH = 120
CHEAT_CODE_MAX_LENGTH = 4096
CHEAT_CATEGORY_MAX_LENGTH = 80
CHEAT_VERSION_MAX_LENGTH = 120
CHEAT_CODES_PER_ROM = 200
CHEAT_DESCRIPTION_MAX_LENGTH = 500
CHEAT_BUTTONS_MAX_LENGTH = 120


class CheatCode(BaseModel):
    __tablename__ = "cheat_codes"
    __table_args__ = (
        Index("ix_cheat_codes_user_rom", "user_id", "rom_id"),
        Index("ix_cheat_codes_rom_id", "rom_id"),
        {"extend_existing": True},
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    rom_id: Mapped[int] = mapped_column(ForeignKey("roms.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(CHEAT_TITLE_MAX_LENGTH))
    code: Mapped[str] = mapped_column(Text())
    category: Mapped[str] = mapped_column(String(CHEAT_CATEGORY_MAX_LENGTH))
    version: Mapped[str] = mapped_column(String(CHEAT_VERSION_MAX_LENGTH))
    favorite: Mapped[bool] = mapped_column(Boolean(), default=False)
    # Shared with other users who can see the game (rommking).
    is_public: Mapped[bool] = mapped_column(Boolean(), default=False)
    # What the cheat does and the buttons that trigger it (rommking). Empty
    # means the Cheat Vault explains the code from its name.
    description: Mapped[str | None] = mapped_column(Text(), nullable=True, default="")
    buttons: Mapped[str] = mapped_column(String(CHEAT_BUTTONS_MAX_LENGTH), default="")
