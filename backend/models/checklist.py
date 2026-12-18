"""Checklists: curated lists of games to compare against the library."""

from __future__ import annotations

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from models.base import BaseModel


class Checklist(BaseModel):
    __tablename__ = "checklists"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(400))
    description: Mapped[str] = mapped_column(Text, default="")

    items: Mapped[list[ChecklistItem]] = relationship(
        back_populates="checklist",
        cascade="all, delete-orphan",
        order_by="ChecklistItem.position",
        lazy="selectin",
    )


class ChecklistItem(BaseModel):
    __tablename__ = "checklist_items"
    __table_args__ = (Index("idx_checklist_items_checklist", "checklist_id"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    checklist_id: Mapped[int] = mapped_column(
        ForeignKey("checklists.id", ondelete="CASCADE")
    )
    position: Mapped[int] = mapped_column(Integer, default=0)
    title: Mapped[str] = mapped_column(String(400))
    # As written in the list: a platform slug or name, or empty for "any".
    platform: Mapped[str] = mapped_column(String(100), default="")
    igdb_id: Mapped[int | None] = mapped_column(Integer, default=None)

    checklist: Mapped[Checklist] = relationship(back_populates="items")
