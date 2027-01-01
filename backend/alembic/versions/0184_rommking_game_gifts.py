"""RomKing: private game recommendations.

Revision ID: 0184_rommking_game_gifts
Revises: 0183_rommking_cheat_catalog
"""

import sqlalchemy as sa
from alembic import op

revision = "0184_rommking_game_gifts"
down_revision = "0183_rommking_cheat_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "game_gifts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "rom_id",
            sa.Integer(),
            sa.ForeignKey("roms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recipient_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("message", sa.String(500), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.UniqueConstraint("sender_id", "recipient_id", "rom_id", name="uq_game_gift"),
    )
    op.create_index(
        "ix_game_gifts_recipient_created", "game_gifts", ["recipient_id", "created_at"]
    )
    op.create_index(
        "ix_game_gifts_sender_created", "game_gifts", ["sender_id", "created_at"]
    )
    op.create_index("ix_game_gifts_rom", "game_gifts", ["rom_id"])


def downgrade() -> None:
    op.drop_table("game_gifts")
